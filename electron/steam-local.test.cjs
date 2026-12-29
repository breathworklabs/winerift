const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { readVdf, scanSteam, localArt } = require('./steam-local.cjs');
const { registerSteam, combine } = require('./steam-ipc.cjs');
function data(id, name, flags = 4, folder = name) {
  return (
    '"AppState" { "appid" "' +
    id +
    '" "Name" "' +
    name +
    '" "installdir" "' +
    folder +
    '" "StateFlags" "' +
    flags +
    '" "LastPlayed" "100" "SizeOnDisk" "987" "InstalledDepots" { "1" { "size" "111" } } }'
  );
}
async function fixture(t) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'rift-steam-'));
  t.after(() => fs.rm(home, { force: true, recursive: true }));
  const client = path.join(home, '.local/share/Steam'),
    second = path.join(home, 'Disk 2/Steam Library');
  for (const root of [client, second])
    await fs.mkdir(path.join(root, 'steamapps/common'), { recursive: true });
  await fs.mkdir(path.join(home, '.steam'));
  await fs.symlink(client, path.join(home, '.steam/steam'));
  await fs.writeFile(
    path.join(client, 'steamapps/libraryfolders.vdf'),
    '"libraryfolders" { "0" { "path" "' +
      client +
      '" } "1" { "path" "' +
      second +
      '" "apps" { "10" "234" } } }'
  );
  const add = async (id, name, flags, dir = client, folder = name) => {
    if (folder === name) await fs.mkdir(path.join(dir, 'steamapps/common', name), { recursive: true });
    await fs.writeFile(path.join(dir, 'steamapps/appmanifest_' + id + '.acf'), data(id, name, flags, folder));
  };
  return { home, client, second, add };
}
test('text VDF sections and escapes, malformed input, no object prototype keys', () => {
  const obj = readVdf('// first\n"AppState" { "name" "a\\"b" "__proto__" { "a" "1" } }');
  assert.equal(obj.appstate.name, 'a"b');
  assert.equal(Object.getPrototypeOf(obj.appstate), null);
  for (const raw of ['"a"', '"a" {', '"a" "b" }', '""{{}}', '{{', '"a" {'.repeat(40)])
    assert.throws(() => readVdf(raw));
});
test('Steam schedule, download, pause, missing disk and stale transfer fields follow the manifest', async (t) => {
  const { home, client, add } = await fixture(t);
  await add(51, 'Update', 4);
  const file = path.join(client, 'steamapps/appmanifest_51.acf');
  const read = async (flags, received, total = '4000', when = '2000000000') => {
    const fields =
      '"ScheduledAutoUpdate" "' +
      when +
      '" "BytesToDownload" "' +
      total +
      '" "BytesDownloaded" "' +
      received +
      '"';
    await fs.writeFile(
      file,
      data(51, 'Update', flags).replace('"InstalledDepots"', fields + ' "InstalledDepots"')
    );
    return (await scanSteam(home)).games.find((g) => g.appId === 51);
  };
  const queued = await read(6, 0);
  assert.equal(queued.transfer.scheduled, 2000000000000);
  assert.equal(queued.transfer.total, 4000);
  assert.equal(queued.transfer.received, undefined);
  assert.equal((await read(6, 4000)).transfer.total, undefined);
  const active = await read(262, 1000);
  assert.equal(active.transfer.scheduled, undefined);
  assert.equal(active.transfer.received, 1000);
  assert.equal(active.transfer.total, 4000);
  assert.equal(active.transfer.paused, false);
  const paused = await read(518, 2000);
  assert.equal(paused.transfer.paused, true);
  assert.equal(paused.transfer.received, 2000);
  assert.equal((await read(262, 5000)).transfer.received, undefined);
  assert.equal((await read(262, 'unknown')).transfer.received, undefined);
  assert.equal((await read(262, 0, '0')).transfer.total, undefined);
  assert.equal((await read(6, 0, '9007199254740992', '4294967296')).transfer.scheduled, undefined);
  assert.equal((await read(4, 4000)).transfer, undefined);
  await fs.writeFile(file, '"AppState" {');
  const failed = (await scanSteam(home, [active])).games.find((g) => g.appId === 51);
  assert.equal(failed.state, 'unavailable');
  assert.equal(failed.transfer, undefined);
});
test('multiple folders, Linux aliases, status flags, tools, missing disk, invalid manifest, reinstall', async (t) => {
  const { home, add, second, client } = await fixture(t);
  await add(10, 'Game', 6, second);
  await add(11, 'Game', 4);
  await add(12, 'Proton 12.0', 4);
  await add(228980, 'Tools', 4);
  await add(993090, 'Lossless Scaling', 4);
  await add(13, 'Paused', 514);
  await add(14, 'Updating', 1030);
  await add(15, 'Broken', 4, client, '../unsafe');
  await add(16, 'Playing', 4 + 8192);
  await add(17, 'Missing', 4, client, 'Absent');
  await fs.writeFile(path.join(client, 'steamapps/appmanifest_18.acf'), data(19, 'Other'));
  await fs.mkdir(path.join(client, 'steamapps/compatdata/11/pfx/drive_c'), { recursive: true });
  const first = await scanSteam(home);
  assert.deepEqual(first.clients, [client]);
  assert.deepEqual(first.failed.sort(), [15, 18]);
  assert.deepEqual(
    first.games.map((g) => [g.appId, g.state]),
    [
      [10, 'update'],
      [11, 'installed'],
      [13, 'installing'],
      [14, 'updating'],
      [16, 'installed'],
      [17, 'unavailable'],
    ]
  );
  assert.equal(first.games[1].runtime, 'proton');
  assert.equal(first.games[4].playing, true);
  assert.equal(first.games[0].bytes, 987);
  assert.equal(first.games[0].lastPlayed, 100000);
  await fs.rename(second, second + '-unmounted');
  const next = await scanSteam(home, first.games);
  assert.deepEqual(next.offline, [second]);
  assert.equal(next.games[0].state, 'unavailable');
  assert.equal(next.games[0].name, 'Game');
  assert.equal(next.games[0].install, undefined);
  await fs.rename(second + '-unmounted', second);
  await fs.rm(path.join(second, 'steamapps/appmanifest_10.acf'));
  assert.equal(
    (await scanSteam(home, next.games)).games.some((g) => g.appId === 10),
    false
  );
  await add(10, 'Game', 4);
  assert.equal((await scanSteam(home)).games[0].state, 'installed');
});
test('old, nested, and unsafe local artwork', async (t) => {
  const { client } = await fixture(t);
  const root = path.join(client, 'appcache/librarycache');
  const dir = path.join(root, '10', 'b'.repeat(40));
  await fs.mkdir(dir, { recursive: true });
  const bytes = Buffer.from([255, 216, 255, 217]);
  await fs.writeFile(path.join(dir, 'library_capsule.jpg'), bytes);
  await fs.writeFile(path.join(root, '10_header.jpg'), bytes);
  await fs.symlink(path.join(root, '10_header.jpg'), path.join(dir, 'library_hero.jpg'));
  for (const kind of ['portrait', 'header'])
    assert.match(await localArt([client], 10, kind), /^data:image\/jpeg/);
  for (const kind of ['hero', 'constructor', '../hero'])
    assert.equal(await localArt([client], 10, kind), null);
  assert.equal(await localArt([client], '../', 'header'), null);
});
test('Steam remembers completed installs after restart without confusing estimates with live usage', async (t) => {
  const { home, client, add } = await fixture(t);
  const { integrations } = require('./integrations.cjs');
  const policy = integrations(home, () => assert.fail('unexpected network access'));
  policy.save({ cache: true, metadata: false, news: false, images: false, hltb: false });
  const handlers = {};
  const deps = {
    app: { getPath: () => home },
    policy,
    ipcMain: { handle: (key, fn) => (handlers[key] = fn) },
    account: {
      initialize: async () => {},
      snapshot: () => ({
        account: {},
        owned: [41, 42, 43].map((appId) => ({ appId, name: 'Game ' + appId })),
      }),
      update: async () => ({}),
    },
  };
  const list = async () => (await handlers['steam-library:list']({})).games;
  await add(41, 'Installed', 4);
  await add(42, 'Partial', 514);
  registerSteam(deps);
  const first = await list();
  assert.equal(first[0].bytes, 987);
  assert.equal(first[0].previousInstall, undefined);
  for (const id of [41, 42]) await fs.unlink(path.join(client, 'steamapps/appmanifest_' + id + '.acf'));
  const restarted = registerSteam(deps);
  const [last, partial, unknown] = await list();
  assert.equal(last.state, 'available');
  assert.equal(last.previousInstall.bytes, 987);
  assert.ok(last.previousInstall.checked <= Date.now());
  assert.equal(last.bytes, undefined);
  assert.equal(last.transfer, undefined);
  assert.equal(partial.previousInstall, undefined);
  assert.equal(unknown.previousInstall, undefined);
  await policy.clear();
  await restarted.clear();
  assert.equal((await list())[0].previousInstall, undefined);
});
test('Steam size history respects opt-out, per-game age and cache clearing while loading', async () => {
  const { createSteamSizeHistory } = require('./steam-usage.cjs');
  const policy = {};
  const history = createSteamSizeHistory(policy);
  const games = [{ appId: 41, bytes: 987, state: 'installed' }];
  await history.observe(games);
  assert.equal(history.previous(41), undefined);
  const now = Date.now();
  const saved = [
    { appId: 1, bytes: 10, checked: now - 7 * 86400000 },
    { appId: 2, bytes: 20, checked: now + 60000 },
    { appId: 3, bytes: 30, checked: now },
    { appId: 4, bytes: 'bad', checked: now },
  ];
  const writes = [];
  policy.gameCache = { generation: 0, get: async () => saved, put: async (_, rows) => writes.push(rows) };
  const pending = history.observe(games);
  policy.gameCache.generation++;
  await pending;
  assert.equal(writes.length, 0);
  assert.equal(history.previous(3), undefined);
  await history.observe(games);
  await history.observe(games);
  assert.equal(writes.length, 1);
  assert.deepEqual(
    writes[0].map((row) => row.appId),
    [3, 41]
  );
  assert.equal(history.previous(3).bytes, 30);
  policy.gameCache = undefined;
  assert.equal(history.previous(3), undefined);
});
test('desktop bridge allows only known app IDs, real local states, confirmed uninstall and fixed actions', async (t) => {
  const { home, client, add } = await fixture(t);
  await add(41, 'Installed', 4);
  const app = new EventEmitter(),
    handlers = {},
    opened = [];
  app.getPath = () => home;
  let answer = 1,
    handler = true;
  const remote = [
    { appId: 41, name: 'Match', lastPlayed: 500000, playtimeSeconds: 200 },
    { appId: 42, name: 'Other' },
  ];
  const deps = {
    app,
    ipcMain: {
      handle: (key, f) => {
        handlers[key.split(':')[1]] = async (...args) => f(null, ...args);
      },
    },
    shell: {
      openExternal: (url) => opened.push(url),
      openPath: (p) => {
        opened.push(p);
        return '';
      },
    },
    resolveHandler: () => handler,
    playClient: async (_id, uri, open) => {
      await open(uri);
      return 'client';
    },
    sessionOptions: { find: async () => null, timeout: 1, interval: 5 },
    uiText: (_, en) => en,
    dialog: { showMessageBox: async () => ({ response: answer }) },
    account: {
      initialize: async () => {},
      snapshot: () => ({ account: {}, owned: remote }),
      cancel: () => {},
    },
  };
  registerSteam(deps);
  const first = await handlers.list();
  assert.equal(await handlers.list(first.revision), null);
  assert.equal(first.games.length, 2);
  assert.equal(first.games[0].state, 'installed');
  assert.equal(first.games[0].playtimeSeconds, 200);
  assert.equal(first.games[0].lastPlayed, 500000);
  assert.equal(first.games[0].install, undefined);
  for (const args of [
    [42, 'play'],
    [42, 'uninstall'],
    [41, 'install'],
    [41, 'update'],
    [42, 'update'],
    [null, 'update'],
    [null, 'play'],
    [null, 'details'],
    [0, 'downloads'],
    [41, ['update']],
    [41, '__proto__'],
    [41, 'other'],
    [999, 'play'],
    ['41', 'play'],
    ['42/anything', 'details'],
  ])
    await assert.rejects(handlers.action(...args));
  assert.equal(await handlers.action(41, 'uninstall'), false);
  assert.equal(opened.length, 0);
  answer = 0;
  for (const args of [
    [41, 'play'],
    [42, 'install'],
    [41, 'details'],
    [41, 'downloads'],
    [41, 'uninstall'],
    [41, 'folder'],
  ]) {
    if (args[1] === 'uninstall') await new Promise((resolve) => setTimeout(resolve, 150));
    await handlers.action(...args);
  }
  assert.deepEqual(opened, [
    'steam://rungameid/41',
    'steam://install/42',
    'steam://nav/games/details/41',
    'steam://open/downloads',
    'steam://uninstall/41',
    path.join(client, 'steamapps/common/Installed'),
  ]);
  handler = false;
  await assert.rejects(handlers.action(41, 'play'), /Steam client/);
  await assert.rejects(handlers.action(null, 'downloads'), /Steam client/);
  handler = true;
  await add(42, 'Other', 4);
  await assert.rejects(handlers.action(42, 'install'));
  assert.equal((await handlers.list(first.revision)).games[1].state, 'installed');
  const start = opened.length;
  await add(42, 'Other', 6);
  await handlers.action(42, 'update');
  await handlers.action(null, 'downloads');
  await add(42, 'Other', 262);
  await assert.rejects(handlers.action(42, 'update'), /Game state changed/);
  await add(42, 'Other', 8192 + 6);
  await assert.rejects(handlers.action(42, 'update'), /Game state changed/);
  await add(42, 'Other', 4);
  await assert.rejects(handlers.action(42, 'update'), /Game state changed/);
  assert.deepEqual(opened.slice(start), ['steam://nav/games/details/42', 'steam://open/downloads']);
  assert.equal((await fs.stat(path.join(client, 'steamapps/common/Installed'))).isDirectory(), true);
  assert.deepEqual(combine([], []), []);
});

test('a single local Steam profile provides installed playtime only, without leaking user data', async (t) => {
  const { home, client, add } = await fixture(t);
  await add(41, 'Installed');
  await add(42, 'Second');
  await add(43, 'New');
  await add(44, 'Downloading', 514);
  const users = path.join(client, 'userdata');
  const config = path.join(users, '100', 'config', 'localconfig.vdf');
  await fs.mkdir(path.dirname(config), { recursive: true });
  await fs.writeFile(
    config,
    '"UserLocalConfigStore" { "notGameData" "private" "Software" { "Valve" { "Steam" { "apps" { "41" { "Playtime" "55" "LaunchOptions" "private" } "42" { "Playtime" "0" } "43" { "Playtime" "3a" } "44" { "Playtime" "23" } "45" { "Playtime" "13" } } } } } }'
  );
  const first = await scanSteam(home);
  const games = combine(first.games, []);
  assert.deepEqual(
    games.map((g) => g.playtimeSeconds),
    [3300, 0, undefined, undefined]
  );
  assert.doesNotMatch(JSON.stringify(games), /private|localPlaytimeSeconds|LaunchOptions/);
  assert.equal(
    combine(first.games, [{ appId: 41, name: 'Online', playtimeSeconds: 60 }])[0].playtimeSeconds,
    60
  );
  assert.equal(combine(first.games, [], true)[0].playtimeSeconds, undefined);
  await fs.mkdir(path.join(users, '200'));
  assert.equal(combine((await scanSteam(home, first.games)).games, [])[0].playtimeSeconds, undefined);
  await fs.rmdir(path.join(users, '200'));
  await fs.rename(config, config + '.copy');
  await fs.symlink(config + '.copy', config);
  assert.equal(combine((await scanSteam(home)).games, [])[0].playtimeSeconds, undefined);
  await fs.unlink(config);
  await fs.writeFile(config, '"unclosed" {');
  assert.equal((await scanSteam(home)).games.length, 4);
});

test('Steam disk usage reads the selected library, excludes other apps and skips unsafe optional paths', async (t) => {
  const { home, add, client, second } = await fixture(t);
  await add(41, 'Test');
  await add(42, 'Second copy', 6, second);
  await add(43, 'Still installing', 514, second);
  const root = path.join(second, 'steamapps');
  const manifest = path.join(root, 'appmanifest_42.acf');
  await fs.writeFile(
    manifest,
    data(42, 'Second copy', 6).replace('"SizeOnDisk"', '"buildid" "7654321" "LastUpdated" "102" "SizeOnDisk"')
  );
  const install = path.join(root, 'common/Second copy');
  async function write(dir, bytes) {
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'file'), Buffer.alloc(bytes, 7));
  }
  await write(install, 16 * 1024);
  await write(path.join(root, 'compatdata/42'), 32 * 1024);
  await write(path.join(root, 'shadercache/42'), 64 * 1024);
  await write(path.join(root, 'workshop/content/42'), 128 * 1024);
  await write(path.join(root, 'workshop/content/41'), 1024 * 1024);
  await write(path.join(client, 'steamapps/shadercache/42'), 1024 * 1024);
  const handlers = {};
  registerSteam({
    app: { getPath: () => home },
    ipcMain: {
      handle: (key, fn) => {
        handlers[key.split(':')[1]] = (...args) => fn(null, ...args);
      },
    },
    uiText: (_, en) => en,
    account: {
      initialize: async () => {},
      snapshot: () => ({ account: {}, owned: [{ appId: 44, name: 'Online' }] }),
    },
  });
  await assert.rejects(handlers.usage(42, false));
  const listing = await handlers.list();
  const game = listing.games.find((g) => g.appId === 42);
  assert.equal(game.buildId, 7654321);
  assert.equal(game.lastUpdated, 102000);
  for (const args of [
    [0, false],
    [42, 'path'],
    ['42', true],
    [42, { path: install }],
    [99, true],
  ])
    await assert.rejects(handlers.usage(...args));
  assert.equal(await handlers.usage(43, false), null);
  assert.equal(await handlers.usage(44, true), null);
  assert.equal(await handlers.usage(42, 'cached'), null);
  const [first, shared] = await Promise.all([handlers.usage(42, false), handlers.usage(42, false)]);
  assert.equal(first, shared);
  assert.deepEqual(first.rows.map((row) => row.kind).sort(), [
    'compatdata',
    'installation',
    'shadercache',
    'workshop',
  ]);
  assert.equal(first.dirty, false);
  assert.equal(first.partial, false);
  assert.equal(
    first.rows.every((row) => row.bytes > 0 && row.bytes < 512 * 1024),
    true
  );
  assert.equal(await handlers.usage(42, 'cached'), first);
  await write(install, 256 * 1024);
  assert.equal(await handlers.usage(42, false), first);
  const refresh = await handlers.usage(42, true);
  const size = (data) => data.rows.find((row) => row.kind === 'installation').bytes;
  assert.ok(size(refresh) > size(first));
  await fs.writeFile(manifest, data(42, 'Second copy', 1030));
  await handlers.list();
  assert.equal(await handlers.usage(42, 'cached'), null);
  assert.equal((await handlers.usage(42, false)).dirty, true);
  const shaders = path.join(root, 'shadercache/42');
  await fs.rename(shaders, shaders + '.copy');
  await fs.symlink(home, shaders);
  const partial = await handlers.usage(42, true);
  assert.equal(partial.partial, true);
  assert.equal(
    partial.rows.some((row) => row.kind === 'shadercache'),
    false
  );
  await fs.rename(install, install + '.copy');
  await fs.symlink(home, install);
  await assert.rejects(handlers.usage(42, true), /Could not measure Steam game files/);
  assert.equal(await handlers.usage(42, 'cached'), null);
  await fs.unlink(install);
  assert.equal(await handlers.usage(42, true), null);
  assert.equal((await handlers.usage(41, false)).rows.length, 1);
  await fs.rename(client, client + '-gone');
  assert.equal(await handlers.usage(41, true), null);
});
