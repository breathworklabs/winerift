const test = require('node:test');
const assert = require('node:assert/strict');
const { setImmediate: tick } = require('node:timers/promises');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { depotOutput, downloadDepot } = require('./steam-depot.cjs');
const { manifestBytes, rollingRate, depotProgress } = require('./steam-depot-progress.cjs');

const gid = '18345012345678901234';
async function folder(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wr-depot-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(root, '.DepotDownloader'));
  return root;
}

function manifest(id, bytes) {
  function varint(n) {
    const a = [];
    let value = BigInt(n);
    while (value > 127n) {
      a.push(Number(value & 127n) | 128);
      value >>= 7n;
    }
    return [...a, Number(value)];
  }
  const data = Buffer.from([8, ...varint(id), 16, ...varint(gid), 40, ...varint(bytes), 48, 88]);
  const head = Buffer.alloc(20);
  head.writeUInt32LE(0x71f617d0);
  head.writeUInt32LE(4, 4);
  head.writeUInt32LE(0x1f4812be, 12);
  head.writeUInt32LE(data.length, 16);
  return Buffer.concat([head, data]);
}

test('depot size is the uncompressed size for this exact manifest and no symlink is followed', async (t) => {
  const root = await folder(t);
  const file = path.join(root, '.DepotDownloader', '73_' + gid + '.manifest');
  const read = () => manifestBytes(root, 73, gid);
  await fs.writeFile(file, manifest(73, 123456789012));
  assert.equal(await read(), 123456789012);
  await fs.writeFile(file, manifest(74, 42));
  assert.equal(await read(), undefined);
  const malformed = manifest(73, 500);
  malformed.writeUInt32LE(0xffffffff, 16);
  await fs.writeFile(file, malformed);
  assert.equal(await read(), undefined);
  await fs.writeFile(file, Buffer.alloc(3));
  assert.equal(await read(), undefined);
  await fs.rename(file, file + '.extra');
  await fs.symlink(file + '.extra', file);
  assert.equal(await read(), undefined);
  assert.equal(await manifestBytes(root, 73, '../elsewhere'), undefined);
});

function setup(sizes) {
  const list = [];
  let time = 0,
    bytes = 2000;
  const meter = depotProgress({
    report: (event) => list.push(event),
    now: () => time,
    readWrites: async () => bytes,
    readSize: async (_, id) => sizes[id],
  });
  const parser = depotOutput(meter.update, meter.manifest);
  const send = async (text) => {
    parser.push(text + '\n');
    await tick();
  };
  const measure = async (written, ms = 500) => {
    time += ms;
    bytes += written;
    await meter.sample();
  };
  return { last: () => list.at(-1), send, measure, close: meter.close };
}
const depots = 'Processing depot 31\nManifest ' + gid + ' (date)\nProcessing depot 32\nManifest 77 (date)';

test('progress is weighted by depot size, monotone across files, including a resumed install', async () => {
  const { send, last, measure, close } = setup({ 31: 3000, 32: 1000 });
  await send(depots);
  await send('Downloading depot 31');
  await send('50.00% /not-for-renderer');
  assert.equal(last().received, 1500);
  assert.equal(last().total, 4000);
  assert.equal(last().percent, 37.5);
  assert.equal(last().part, 1);
  assert.equal(last().count, 2);
  await send('49.21% late event');
  await measure(0, 1500);
  assert.equal(last().speed, undefined);
  assert.equal(last().percent, 37.5);
  await send('Depot 31 - Downloaded 0 bytes (0 bytes uncompressed)');
  assert.equal(last().percent, 75);
  await send('Downloading depot 32');
  assert.equal(last().percent, 75);
  assert.equal(last().part, 2);
  await send('25,20% a file');
  assert.equal(last().percent, 81.3);
  await send('100.00% another file');
  assert.equal(last().percent, 100);
  close();
  await send('Downloading depot 33');
  assert.equal(last().part, 2);
});

test('large files advance without new CLI lines, estimates expire when stalled and cannot signal completion', async () => {
  const { send, last, measure } = setup({ 31: 10000 });
  await send('Processing depot 31\nManifest 92 (date)\nDownloading depot 31');
  await measure(500);
  assert.equal(last().speed, undefined);
  await measure(500);
  assert.equal(last().percent, 10);
  assert.equal(last().speed, 1000);
  assert.equal(last().eta, 9);
  await measure(0, 3000);
  assert.equal(last().speed, undefined);
  assert.equal(last().eta, undefined);
  await measure(11000);
  assert.equal(last().percent, 99);
  await send('100.00% finished');
  assert.equal(last().percent, 100);
  assert.equal(last().eta, undefined);
});

test('unavailable sizes retain the active depot and honest local percent only', async () => {
  const { send, last } = setup({ 31: 1000 });
  await send(depots);
  await send('Downloading depot 32');
  assert.equal(last().percent, undefined);
  await send('12.34% /home/private/path');
  assert.equal(last().percent, 12.34);
  assert.equal(last().part, 2);
  assert.equal(last().total, undefined);
  assert.ok(!JSON.stringify(last()).includes('private'));
});

test('speed does not spike during bursts of progress events and clears after inactivity', () => {
  const rate = rollingRate();
  assert.equal(rate(100, 0), undefined);
  assert.equal(rate(1100, 1000), 1000);
  assert.equal(rate(1500, 1001), 1000);
  assert.equal(rate(1100, 3500), undefined);
  assert.equal(rate(2, 3501), undefined);
  assert.equal(rate(9999999, 20000), undefined);
});

test('the one-shot helper reports tool and multi-depot progress separately and never forwards raw output', async (t) => {
  const target = await folder(t);
  for (const [id, n] of [
    [31, 200],
    [32, 800],
  ])
    await fs.writeFile(path.join(target, '.DepotDownloader', id + '_' + gid + '.manifest'), manifest(id, n));
  const helper = path.join(target, 'fake');
  const lines = depots.replace('Manifest 77', 'Manifest ' + gid);
  await fs.writeFile(
    helper,
    '#!' +
      process.execPath +
      '\nconsole.log(' +
      JSON.stringify(lines) +
      ');\n' +
      "setTimeout(()=>console.log('Downloading depot 31\\n100.00% hidden\\nDownloading depot 32\\n25.00% hidden\\nTotal downloaded: 811 bytes (1000 bytes uncompressed) from 2 depots'),150);",
    { mode: 0o700 }
  );
  const events = [];
  await downloadDepot({
    directory: target,
    target,
    id: 1008,
    platform: 'linux',
    signal: new AbortController().signal,
    report: (s) => events.push(s),
    provision: async (_, signal, request, report) => {
      report(2097152, 8388608);
      return helper;
    },
  });
  assert.ok(events.some((s) => s.phase === 'tool' && s.percent === 25 && s.total === 8388608));
  const last = events.at(-1);
  assert.equal(last.phase, 'downloading');
  assert.equal(last.received, 400);
  assert.equal(last.total, 1000);
  assert.equal(last.percent, 40);
  assert.ok(!JSON.stringify(events).includes('hidden'));
});
