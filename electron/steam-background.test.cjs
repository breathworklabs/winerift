const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { execFileSync } = require('node:child_process');
const os = require('node:os');
const path = require('node:path');
const { steamBackground, probeClient, nativeCommand } = require('./steam-background.cjs');
const root = '/client';
const ready = { root, ready: true };
const uiText = (_, en) => en;

test('running Steam is reused without any command, even if the scheme handler is different', async () => {
  const unexpected = () => {
    throw Error('Unexpected command');
  };
  const steam = steamBackground({ probe: async () => ready, command: unexpected, run: unexpected, uiText });
  assert.equal(await steam.ensure(), root);
  assert.equal(await nativeCommand('com.valvesoftware.Steam.desktop'), undefined);
});

test('a cold start sends -silent once and waits for IPC, including a bootstrap restart', async () => {
  const calls = [];
  const states = [undefined, { root, ready: false }, ready, undefined, ready, ready];
  const steam = steamBackground({
    command: async () => '/usr/bin/steam',
    run: async (...args) => calls.push(args),
    probe: async () => states.shift(),
    delay: async () => {},
    attempts: 5,
    uiText,
  });
  assert.deepEqual(await Promise.all([steam.ensure(), steam.ensure()]), [root, root]);
  assert.deepEqual(calls, [['/usr/bin/steam', ['-silent']]]);
  assert.equal(states.length, 0);
});

test('no second client is launched on timeout, failed waits can be retried', async () => {
  let active;
  const steam = steamBackground({
    probe: async () => active,
    command: async () => undefined,
    run: async () => assert.fail(),
    uiText,
    attempts: 2,
    delay: async () => {},
  });
  await assert.rejects(steam.ensure(), /Start the native Steam/);
  active = { root, ready: false };
  await assert.rejects(steam.ensure(), /Steam is not ready/);
  active = ready;
  assert.equal(await steam.ensure(), root);
});

test('Steam readiness requires a matching process and open FIFO, stale and invalid pid markers are ignored', async (t) => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'wr-steam-probe-'));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  const proc = path.join(home, 'proc'),
    folder = path.join(home, '.steam'),
    pid = path.join(folder, 'steam.pid'),
    pipe = path.join(folder, 'steam.pipe');
  const dir = path.join(proc, '142');
  const client = path.join(home, 'Steam');
  const check = () => probeClient(home, proc);
  await fs.mkdir(client);
  await fs.mkdir(folder);
  await fs.symlink(client, path.join(folder, 'root'));
  await fs.writeFile(pid, '142\n');
  assert.equal(await check(), undefined);
  await fs.mkdir(path.join(dir, 'fd'), { recursive: true });
  await fs.symlink('/tmp/unrelated/steam', path.join(dir, 'exe'));
  assert.equal(await check(), undefined);
  await fs.unlink(path.join(dir, 'exe'));
  await fs.symlink(path.join(client, 'steamrt64/steam'), path.join(dir, 'exe'));
  await fs.writeFile(pipe, 'not a fifo');
  assert.equal((await check()).ready, false);
  await fs.unlink(pipe);
  execFileSync('/usr/bin/mkfifo', [pipe]);
  assert.equal((await check()).ready, false);
  await fs.symlink(pipe, path.join(dir, 'fd/6'));
  assert.deepEqual(await check(), { root: client, ready: true });
  await fs.writeFile(pid, '../142');
  assert.equal(await check(), undefined);
});
