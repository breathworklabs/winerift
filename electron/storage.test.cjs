const fs = require('node:fs/promises');
const test = require('node:test');
const assert = require('node:assert/strict');
const { registerStorage } = require('./storage.cjs');
const { randomUUID } = require('node:crypto');

async function setup(t) {
  const base = await fs.mkdtemp('/tmp/wgm-storage-');
  t.after(() => fs.rm(base, { force: true, recursive: true }));
  const priv = base + '/private';
  const stage = await fs.mkdtemp(base + '/.wgm-mods-');
  const prefix = priv + '/prefix';
  const update = priv + '/.dxvk-update-1';
  const session = randomUUID();
  const save = base + '/save';
  const games = [
    { id: 'one', name: 'One', winePrefix: prefix, wizardManaged: true, firejail: { privateDir: priv } },
  ];
  for (const dir of [prefix, stage + '/writes', update, priv + '/.dxvk-backup', save])
    await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  await fs.writeFile(
    update + '/manifest.json',
    JSON.stringify({ version: 1, files: { 'user.reg': 'a'.repeat(64) } })
  );
  const ipc = {},
    trashed = [],
    forgot = [];
  const options = { stopped: true, confirm: async () => ({ response: 0 }) };
  registerStorage({
    ipcMain: { handle: (key, fn) => (ipc[key] = fn) },
    readLibrary: async () => ({ games }),
    saves: {
      read: async () => ({ gameName: 'One', gameId: 'one' }),
      history: async () => [{ id: 's1', gameName: 'One', gameId: 'one' }],
      location: () => save,
    },
    modStore: {
      location: () => base + '/mods',
      listSessions: async () => [{ id: session, stage, bytes: 100 }],
      forgetSession: (g, id) => forgot.push([g, id]),
    },
    shell: { trashItem: async (file) => trashed.push(file) },
    gate: { write: (fn) => fn },
    serializeLibrary: (fn) => fn(),
    dialog: { showMessageBox: (args) => options.confirm(args) },
    verifyGameStopped: () => options.stopped,
    uiText: (s) => s,
  });
  return {
    stage,
    update,
    save,
    games,
    options,
    session,
    trashed,
    forgot,
    list: ipc['storage:list'],
    trash: (id) => ipc['storage:trash']({}, id),
  };
}
test('storage allows only selected backups and completed mod sessions, after confirmation', async (t) => {
  const { list, trash, stage, save, session, options, trashed, forgot } = await setup(t);
  const rows = await list();
  assert.deepEqual(
    rows
      .filter((r) => r.removable)
      .map((r) => r.kind)
      .sort(),
    ['dxvk', 'save', 'session']
  );
  assert.ok(rows.every((r) => !r.file && Number.isFinite(r.bytes) && r.bytes >= 0));
  for (const r of rows.filter((r) => !r.removable)) await assert.rejects(trash(r.id));
  const id = rows.find((r) => r.kind === 'save').id;
  await assert.rejects(trash(save));
  options.stopped = false;
  await assert.rejects(trash(id));
  options.stopped = true;
  options.confirm = async () => ({ response: 1 });
  assert.equal(await trash(id), false);
  assert.deepEqual(trashed, []);
  options.confirm = async () => ({ response: 0 });
  await trash(id);
  await trash(rows.find((r) => r.kind === 'session').id);
  assert.deepEqual(trashed, [save, stage]);
  assert.deepEqual(forgot, [['one', session]]);
});
test('refuses changed directories, game paths, unrecognized DXVK backups and unexpected mod contents', async (t) => {
  const { list, trash, stage, save, update, games, options, trashed } = await setup(t);
  const id = (await list()).find((r) => r.kind === 'save').id;
  options.confirm = async () => {
    await fs.rename(save, save + '.old');
    await fs.symlink(save + '.old', save);
    return { response: 0 };
  };
  await assert.rejects(trash(id));
  assert.deepEqual(trashed, []);
  games.push({ id: 'two', name: 'Two', executable: stage + '/writes/game.exe' });
  await fs.writeFile(update + '/manifest.json', '{}');
  assert.ok((await list()).every((r) => !r.removable));
  games.pop();
  await fs.writeFile(stage + '/other', 'preserve');
  assert.ok((await list()).every((r) => !r.removable));
});

async function gameUsageFixture(t) {
  const base = await fs.mkdtemp('/tmp/wgm-game-usage-');
  t.after(() => fs.rm(base, { force: true, recursive: true }));
  const home = base + '/home',
    data = home + '/data',
    root = base + '/game',
    prefix = root + '/prefix';
  const game = {
    id: 'demo',
    name: 'Demo',
    wizardManaged: true,
    firejail: { privateDir: root },
    installDir: root,
    winePrefix: prefix,
    executable: root + '/game.exe',
  };
  const games = [game];
  for (const dir of [prefix, data, home + '/.local/bin']) await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(game.executable, Buffer.alloc(8192, 1));
  await fs.writeFile(prefix + '/user.reg', Buffer.alloc(16384, 1));
  const history = [];
  const services = {
    app: { getPath: (key) => (key === 'home' ? home : data) },
    readLibrary: async () => ({ games }),
    modStore: { location: () => data + '/mods', listSessions: async () => [] },
    saves: {
      location: (id) => data + '/' + id,
      history: async (id) => {
        assert.equal(id, 'demo');
        return history;
      },
    },
    gate: { write: (fn) => fn },
  };
  function start() {
    const ipc = {};
    registerStorage({ ...services, ipcMain: { handle: (key, fn) => (ipc[key] = fn) } });
    return (refresh = false, id = game.id) => ipc['storage:game']({}, id, refresh);
  }
  return { data, home, root, prefix, game, games, history, start, services };
}
test('game disk usage survives restarts, refreshes explicitly and preserves the last successful measurement offline', async (t) => {
  const { start, game, root, data } = await gameUsageFixture(t);
  const first = await start()();
  assert.deepEqual(first.rows.map((r) => r.kind).sort(), ['installation', 'prefix']);
  assert.equal((await fs.readdir(data + '/disk-usage')).length, 1);
  await fs.writeFile(root + '/more', Buffer.alloc(32768, 1));
  game.name = 'Renamed';
  assert.deepEqual(await start()(), first);
  const second = await start()(true);
  assert.ok(
    second.rows.find((r) => r.kind === 'installation').bytes >
      first.rows.find((r) => r.kind === 'installation').bytes
  );
  await fs.rename(root, root + '.offline');
  await assert.rejects(start()(true), { code: 'ENOENT' });
  assert.deepEqual(await start()(), second);
  await assert.rejects(start()(false, 'missing'));
});
test('nested game files, DXVK backups, hardlinks, mod sessions and saves count once', async (t) => {
  const { game, start, data, root, prefix, history, services } = await gameUsageFixture(t);
  game.executable = prefix + '/game.exe';
  await fs.rename(root + '/game.exe', game.executable);
  await fs.link(game.executable, root + '/alias');
  const stage = await fs.mkdtemp(root + '/.wgm-mods-');
  for (const dir of [stage, root + '/.dxvk-backup', data + '/mods', data + '/save1']) {
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(dir + '/asset', Buffer.alloc(4096, 1));
  }
  history.push({ id: 'save1', gameId: 'demo' }, { id: 'other', gameId: 'someone-else' });
  services.modStore.listSessions = async () => [{ stage, id: randomUUID(), bytes: 4096 }];
  const result = await start()();
  assert.deepEqual(result.rows.map((r) => r.kind).sort(), ['bundle', 'dxvk', 'mods', 'save', 'session']);
  const expected = Number.parseInt(
    require('node:child_process')
      .execFileSync('/usr/bin/du', ['-scx', '-B1', root, data + '/mods', data + '/save1'], {
        encoding: 'utf8',
      })
      .trim()
      .split('\n')
      .at(-1),
    10
  );
  assert.equal(
    result.rows.reduce((sum, r) => sum + r.bytes, 0),
    expected
  );
});
test('a changed path invalidates the cache, rejects broad folders and recovers from a damaged cache', async (t) => {
  const { game, root, data, start, home } = await gameUsageFixture(t);
  await start()();
  const file = data + '/disk-usage/' + (await fs.readdir(data + '/disk-usage'))[0];
  await fs.writeFile(file, 'bad-json');
  assert.ok((await start()()).rows.length);
  game.installDir = home;
  await assert.rejects(start()(), /katalogu gry/);
  game.installDir = undefined;
  game.protonCompatDataPath = root + '/compat';
  await fs.mkdir(game.protonCompatDataPath);
  game.executable = game.protonCompatDataPath + '/game.exe';
  assert.deepEqual(
    (await start()()).rows.map((r) => r.kind),
    ['bundle']
  );
});
test('legacy games use static game_home hints without executing scripts', async (t) => {
  const { game, home, root, start } = await gameUsageFixture(t);
  const file = home + '/.local/bin/play';
  await fs.writeFile(file, 'game_home="' + root + '"\ntouch "' + home + '/ran"\n', { mode: 0o700 });
  for (const key of Object.keys(game)) if (key !== 'id' && key !== 'name') delete game[key];
  game.launchScript = file;
  const result = await start()();
  assert.deepEqual(
    result.rows.map((r) => r.kind),
    ['bundle']
  );
  await assert.rejects(fs.access(home + '/ran'));
});

test('trash warns about unmerged mod progress with cancellation as default', async (t) => {
  const { list, stage, trash, options, trashed } = await setup(t);
  await fs.writeFile(stage + '/writes/slot.sav', 'progress');
  options.confirm = async (dialog) => {
    assert.match(dialog.message, /postęp/);
    assert.equal(dialog.defaultId, 1);
    return { response: 1 };
  };
  assert.equal(await trash((await list()).find((r) => r.kind === 'session').id), false);
  assert.deepEqual(trashed, []);
});
test('summary never measures missing games and keeps dirty cached values until explicit refresh', async (t) => {
  const { services, start, games, game, root } = await gameUsageFixture(t);
  const ipc = {};
  registerStorage({ ...services, ipcMain: { handle: (key, fn) => (ipc[key] = fn) } });
  games.push({ id: 'unknown', name: 'Other', installDir: root + '-not-mounted' });
  const summary = ipc['storage:summary'];
  assert.deepEqual(
    (await summary()).map((row) => row.bytes),
    [null, null]
  );
  const initial = await start()();
  const [first] = await summary();
  assert.equal(
    first.bytes,
    initial.rows.reduce((n, row) => n + row.bytes, 0)
  );
  assert.equal(
    first.bytes,
    first.volumes.reduce((n, v) => n + v.bytes, 0)
  );
  assert.ok(first.volumes[0].mount.startsWith('/'));
  await require('./game-usage.cjs').markUsageDirty(services.app, game.id);
  await fs.writeFile(root + '/new', Buffer.alloc(65536, 1));
  assert.equal((await summary())[0].dirty, true);
  assert.equal((await start()()).measuredAt, initial.measuredAt);
  assert.equal((await start()(true)).dirty, false);
  assert.ok((await summary())[0].bytes > first.bytes);
});
