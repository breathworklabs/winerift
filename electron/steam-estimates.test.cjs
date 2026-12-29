const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { readProducts, appInfo, bucket } = require('./steam-appinfo.cjs');
const { baseSizes, steamEstimates } = require('./steam-estimates.cjs');
const { integrations } = require('./integrations.cjs');
const { registerSteam } = require('./steam-ipc.cjs');

const id = 105600;
const games = [{ appId: id, name: 'Fixture' }];
const parts = (size, download, config = {}) => ({
  config,
  manifests: { public: { size, download } },
});
const fixture = {
  appid: id,
  common: { oslist: 'windows,macos,linux' },
  depots: {
    11: parts(900, 420, { oslist: 'windows' }),
    12: parts(800, 410, { oslist: 'linux' }),
    13: parts(600, 333, { oslist: 'macos' }),
    14: parts(100, 70),
  },
};
const expected = {
  windows: { disk: 1000, download: 490 },
  linux: { disk: 900, download: 480 },
};
const temporary = async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'wr-appinfo-'));
  t.after(() => fs.rm(dir, { force: true, recursive: true }));
  return dir;
};

test('estimates count shared game files once, filter platform, architecture and language, leave optional content out', () => {
  const info = {
    ...fixture,
    depots: {
      ...fixture.depots,
      15: parts('22', '14', {
        oslist: 'linux,windows',
        osarch: '64',
        language: 'english',
      }),
      16: parts(700, 500, { osarch: 32 }),
      17: parts(700, 500, { language: 'polish' }),
      18: parts(700, 500, { lowviolence: 1 }),
      19: { ...parts(700, 500), dlcappid: 2 },
      20: { ...parts(700, 500), depotfromapp: 228980 },
      21: { manifests: { beta: { size: 300 } } },
      branches: parts(5000, 2000),
    },
  };
  assert.deepEqual(baseSizes(info), {
    windows: { disk: 1022, download: 504 },
    linux: { disk: 922, download: 494 },
  });
  assert.deepEqual(baseSizes({ common: { oslist: 'windows' }, depots: fixture.depots }), {
    windows: expected.windows,
  });
  assert.equal(baseSizes({ common: { oslist: 'macos' }, depots: fixture.depots }), undefined);
  assert.equal(
    baseSizes({
      depots: { 1: parts(Number.MAX_SAFE_INTEGER, 20), 2: parts(1000, 100) },
    }),
    undefined
  );
  assert.equal(baseSizes({ depots: { 1: parts('-100', 50) } }), undefined);
  for (const invalid of [null, true, {}, ['100'], '1e4', '', 0.5]) {
    assert.equal(baseSizes({ depots: { 1: parts(1000, 400), 2: parts(invalid, 12) } }), undefined);
    assert.equal(baseSizes({ depots: { 1: parts(1000, invalid) } }).windows.download, undefined);
  }
  assert.equal(baseSizes({ depots: { 1: parts(1000, '') } }).windows.download, undefined);
  assert.equal(
    baseSizes({ depots: { 1: parts(1000, 800), 2: parts(1000, undefined) } }).windows.download,
    undefined
  );
});

function u32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n);
  return b;
}
function appFile(v, info) {
  const keys = [];
  function encode(obj) {
    const chunks = [];
    for (const [k, val] of Object.entries(obj)) {
      if (!keys.includes(k)) keys.push(k);
      const type = typeof val === 'object' ? 0 : typeof val === 'number' ? 2 : 1;
      chunks.push(
        Buffer.from([type]),
        u32(keys.indexOf(k)),
        type === 0 ? encode(val) : type === 2 ? u32(val) : Buffer.from(val + '\0')
      );
    }
    return Buffer.concat([...chunks, Buffer.from([8])]);
  }
  const record = encode({ appinfo: info });
  const names = Buffer.from(keys.join('\0') + '\0');
  if (v === 42) {
    const data = Buffer.concat([Buffer.alloc(20), record]);
    const index = Buffer.concat([u32(id), u32(0), u32(data.length), u32(64), Buffer.alloc(64)]);
    const header = [
      0x0756442a,
      1,
      0xd7,
      256,
      1,
      index.length,
      keys.length,
      names.length,
      data.length,
      0,
      0,
    ].map(u32);
    return Buffer.concat([...header, index, names, data]);
  }
  const rows = Buffer.concat([u32(id), u32(60 + record.length), Buffer.alloc(60), record, u32(0)]);
  return Buffer.concat([
    u32(0x07564429),
    u32(1),
    u32(16 + rows.length),
    u32(0),
    rows,
    u32(keys.length),
    names,
  ]);
}

test('v41 and v42 only expose requested product fields for matching AppIDs, never accept incomplete metadata', () => {
  assert.equal(bucket(id), 'd7');
  for (const v of [41, 42]) {
    const info = {
      ...fixture,
      common: { ...fixture.common, name: 'not forwarded' },
      extra: 'private',
    };
    const file = appFile(v, info);
    const results = [];
    const collect = (n, i) => results.push([n, baseSizes(i), i.extra, i.common.name]);
    appInfo(file, new Set([id]), collect);
    appInfo(file, new Set([1]), collect);
    appInfo(appFile(v, { ...info, appid: 12 }), new Set([id]), collect);
    for (const limit of [0, 14, 41, 45, 127, file.length - 1])
      appInfo(file.subarray(0, limit), new Set([id]), collect);
    const damaged = Buffer.from(file);
    damaged.writeUInt32LE(0xffffffff, v === 42 ? 24 : 8);
    appInfo(damaged, new Set([id]), collect);
    assert.deepEqual(results, [[id, expected, undefined, undefined]]);
  }
});

test('local Steam discovery works offline, skips linked product files, coalesces reads and increments the catalog revision once', async (t) => {
  const dir = await temporary(t);
  const base = path.join(dir, 'appcache'),
    shards = path.join(base, 'appinfo');
  await fs.mkdir(shards, { recursive: true });
  const shard = path.join(shards, 'appinfo_d7.vdf');
  const other = path.join(dir, 'test-fixture');
  await fs.writeFile(other, appFile(42, fixture));
  await fs.symlink(other, shard);
  let reads = 0;
  const read = async (...args) => {
    reads++;
    return readProducts(...args);
  };
  const estimates = steamEstimates(undefined, read);
  assert.equal(await estimates.observe([dir], games), false);
  assert.equal(estimates.get(id), undefined);
  await fs.unlink(shard);
  await fs.rename(other, shard);
  estimates.clear();
  const scan = () => estimates.observe([dir], games);
  assert.deepEqual(await Promise.all([scan(), scan(), scan()]), [true, false, false]);
  assert.equal(await scan(), false);
  assert.equal(reads, 2);
  assert.deepEqual(estimates.get(id), expected);
  await fs.unlink(shard);
  await fs.writeFile(path.join(base, 'appinfo.vdf'), appFile(41, fixture));
  estimates.clear();
  assert.equal(await scan(), true);
  assert.deepEqual(estimates.get(id), expected);
});

test('optional SteamCMD lookup transmits only the selected owned AppID, shares results with the UI and survives restart with cache enabled', async (t) => {
  const dir = await temporary(t);
  const requests = [];
  const request = async (url, init) => {
    requests.push({
      url,
      headers: init.headers,
      credentials: init.credentials,
      redirect: init.redirect,
    });
    return Response.json({
      data: { [id]: { ...fixture, ignored: 'sensitive-placeholder' } },
    });
  };
  const policy = integrations(dir, request, 0);
  const handlers = new Map();
  const manager = registerSteam({
    app: { getPath: () => dir },
    policy,
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    scan: async () => ({ games: [], clients: [], offline: [], failed: [] }),
    account: {
      initialize: async () => {},
      cancel() {},
      snapshot: () => ({ account: { id: 'profile' }, owned: games }),
    },
  });
  t.after(manager.cancel);
  const invoke = (name, ...args) => handlers.get('steam-library:' + name)({}, ...args);
  const catalog = await invoke('list');
  assert.equal(catalog.games[0].installSizes, undefined);
  assert.equal(await invoke('estimate', id), false);
  policy.save({ ...policy.get(), metadata: true, cache: true });
  assert.equal(await invoke('estimate', id + 1), false);
  assert.equal(await invoke('estimate', String(id)), false);
  assert.deepEqual(requests, []);
  assert.equal(await invoke('estimate', id), true);
  assert.equal(await invoke('estimate', id), true);
  const after = await invoke('list', catalog.revision);
  assert.deepEqual(after.games[0].installSizes, expected);
  assert.equal(await invoke('list', after.revision), null);
  assert.equal(JSON.stringify(after).includes('sensitive-placeholder'), false);
  const again = steamEstimates(integrations(dir, request, 0));
  await again.observe([], games);
  assert.deepEqual(again.get(id), expected);
  assert.equal(await again.lookup(id), true);
  assert.deepEqual(requests, [
    {
      url: 'https://api.steamcmd.net/v1/info/' + id,
      credentials: 'omit',
      redirect: 'error',
      headers: undefined,
    },
  ]);
  await policy.clearLookups();
  const empty = steamEstimates(policy);
  await empty.observe([], games);
  assert.equal(empty.get(id), undefined);
});

test('public estimates fill missing data, expire after a week and never replace a newer local build', async (t) => {
  const dir = await temporary(t);
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  let requests = 0;
  const policy = integrations(
    dir,
    async () => {
      requests++;
      return Response.json({ data: { [id]: fixture } });
    },
    0
  );
  policy.save({ ...policy.get(), metadata: true, cache: true });
  const local = {
    common: fixture.common,
    depots: {
      1: parts(1000, undefined, { oslist: 'windows' }),
      2: parts(980, undefined, { oslist: 'linux' }),
    },
  };
  const estimates = steamEstimates(policy, async (_, ids, accept) => accept(ids[0], local));
  await estimates.observe([], games);
  const partial = { windows: { disk: 1000, download: undefined }, linux: { disk: 980, download: undefined } };
  assert.deepEqual(estimates.get(id), partial);
  assert.equal(await estimates.lookup(id), true);
  assert.deepEqual(estimates.get(id), { ...partial, windows: expected.windows });
  now += 7 * 86400000;
  assert.equal(await estimates.observe([], games), true);
  assert.deepEqual(estimates.get(id), partial);
  const offline = steamEstimates(policy);
  await offline.observe([], games);
  assert.equal(offline.get(id), undefined);
  assert.equal(requests, 1);
});

test('invalid, failed or oversized public responses leave the local estimate intact', async (t) => {
  const dir = await temporary(t);
  const responses = [
    new Response('', { status: 500 }),
    new Response('{'),
    Response.json({ data: { [id]: { ...fixture, appid: 2 } } }),
    new Response('x'.repeat(4 * 1024 * 1024 + 1)),
  ];
  const policy = integrations(dir, async () => responses.shift(), 0);
  policy.save({ ...policy.get(), metadata: true });
  const estimates = steamEstimates(policy, async (_, ids, accept) => accept(ids[0], fixture));
  await estimates.observe([], games);
  const count = responses.length;
  for (let i = 0; i < count; i++) {
    assert.equal(await estimates.lookup(id), false);
    assert.deepEqual(estimates.get(id), expected);
  }
  assert.equal(responses.length, 0);
});

test('clearing metadata during a lookup prevents a stale response from refilling the cache', async (t) => {
  const dir = await temporary(t);
  const { promise, resolve } = Promise.withResolvers();
  const policy = integrations(dir, () => promise, 0);
  policy.save({ ...policy.get(), metadata: true, cache: true });
  const estimates = steamEstimates(policy);
  await estimates.observe([], games);
  const result = estimates.lookup(id);
  estimates.clear();
  resolve(Response.json({ data: { [id]: fixture } }));
  assert.equal(await result, false);
  assert.equal(estimates.get(id), undefined);
  const next = steamEstimates(policy);
  await next.observe([], games);
  assert.equal(next.get(id), undefined);
});
