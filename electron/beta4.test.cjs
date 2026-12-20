const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { promisify } = require('node:util');
const exec = promisify(require('node:child_process').execFile);
const { guarded, visiblePath } = require('./private-home.cjs');
const {
  updateSchedule,
  checkUpdates,
  compare,
  space,
  unavailable,
  saveShortcut,
} = require('./desktop-tools.cjs');
const history = require('./library-history.cjs');
const { registerLibrary } = require('./library.cjs');
async function fixture(t) {
  const dir = await fs.mkdtemp('/tmp/wgm-beta4-');
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}
test('private HOME verification checks the child mount before starting the command', async (t) => {
  const dir = await fixture(t);
  const marker = dir + '/ran';
  const args = await guarded(['--private=' + dir, '/usr/bin/touch', marker], dir, dir);
  const run = (home) => exec(args[1], args.slice(2), { env: { HOME: home } });
  await assert.rejects(run('/tmp'), { code: 71 });
  await assert.rejects(fs.access(marker));
  await run(dir);
  await fs.access(marker);
  assert.equal(visiblePath(dir + '/G/file', dir, '/tmp'), '/tmp/G/file');
  assert.throws(() => visiblePath('/tmp/other', dir, '/tmp'));
  await assert.rejects(guarded(['--private=/', '/usr/bin/true'], '/'));
});
test(
  'real Firejail exposes the private directory to a harmless child',
  { skip: !process.env.TEST_FIREJAIL },
  async (t) => {
    const dir = await fixture(t);
    const args = await guarded(
      ['--noprofile', '--net=none', '--private=' + dir, '/usr/bin/printf', 'private-ok'],
      dir
    );
    const { stdout } = await exec('/usr/bin/firejail', args, { timeout: 10000 });
    assert.match(stdout, /private-ok/);
  }
);
test('old script, Wine and Proton records keep paths, preferences and sessions across a library edit and rollback', async (t) => {
  const dir = await fixture(t);
  const lib = registerLibrary({ app: { getPath: () => dir }, ipcMain: { handle() {} } });
  const games = [
    { id: 'a', name: 'Old', launchScript: '/tmp/scripts/game', playtimeSeconds: 60 },
    {
      id: 'b',
      name: 'Wine',
      winePrefix: '/media/prefix',
      favorite: true,
      playtimeSeconds: 10,
      playSessions: [{ startedAt: 1234, seconds: 10 }],
    },
    {
      id: 'c',
      name: 'Proton',
      runtimeKind: 'proton',
      protonCompatDataPath: '/media/compat',
      playtimeSeconds: 0,
      firejail: { enabled: true, privateDir: '/media/private' },
    },
  ];
  const file = lib.DATA_FILE();
  await fs.writeFile(file, JSON.stringify({ version: 1, games }));
  const data = await lib.readLibrary();
  data.games[0].name = 'Updated';
  await lib.writeLibraryUnlocked(data, data.revision);
  const current = await lib.readLibrary();
  assert.deepEqual(current.games, [{ ...games[0], name: 'Updated' }, ...games.slice(1)]);
  const [last] = await history.history(file);
  const previous = await history.snapshot(file, last.id);
  assert.deepEqual(previous.games, games);
  assert.deepEqual(history.compare(current, previous), {
    added: [],
    removed: [],
    changed: ['Updated → Old'],
  });
  await assert.rejects(lib.writeLibraryUnlocked({ games: [games[0], games[0]] }, current.revision));
  assert.deepEqual(await lib.readLibrary(), current);
});
test('manual update selects the highest packaged release and never follows an untrusted tag', async () => {
  const item = (tag_name) => ({ tag_name, assets: [{ name: 'test.deb' }] });
  const result = await checkUpdates(async (url) => {
    assert.equal(url, 'https://api.github.com/repos/breathworklabs/winerift/releases?per_page=30');
    return {
      ok: true,
      json: async () => [
        item('v2.0.0-beta.10'),
        item('v2.0.0-beta.9'),
        item('v4.0.0/../'),
        { ...item('v4.0.0'), draft: true },
        { tag_name: 'v3.0.0', assets: [] },
      ],
    };
  });
  assert.equal(result.latest, 'v2.0.0-beta.10');
  assert.ok(compare('v1.0.0', 'v1.0.0-beta.100') > 0);
  await assert.rejects(
    checkUpdates(async () => ({ ok: false, status: 403 })),
    /403/
  );
});
test('shortcut creation uses an opaque game id and preserves changed launchers', async (t) => {
  const dir = await fixture(t);
  const app = {
    getPath: (key) => (key === 'home' ? dir : dir + '/Desktop'),
    getAppPath: () => dir + '/app %f',
  };
  const game = { id: 'weird --flag', name: 'Game\nExec=changed' };
  const file = await saveShortcut(app, game, 'desktop');
  const body = await fs.readFile(file, 'utf8');
  assert.equal(body.match(/^Exec=/gm).length, 1);
  assert.match(body, /%%f" --winerift-game=[a-f0-9]{64}/);
  assert.ok(!body.includes(game.id));
  await fs.writeFile(file, 'customized');
  await assert.rejects(saveShortcut(app, game, 'desktop'));
  assert.equal(await fs.readFile(file, 'utf8'), 'customized');
});
test('offline game indicator clears after a drive returns', async (t) => {
  const dir = await fixture(t);
  const game = { id: 'a', winePrefix: dir + '/new', executable: dir + '/game.exe' };
  await fs.writeFile(game.executable, '');
  assert.deepEqual(await unavailable([game]), [{ id: 'a', file: game.winePrefix }]);
  assert.ok((await space(game.winePrefix)) > 0);
  await fs.mkdir(game.winePrefix);
  assert.deepEqual(await unavailable([game]), []);
});
test('HOME cleanup requires an exact wizard prefix and its ready marker', async (t) => {
  const home = await fixture(t);
  const priv = home + '/Games/Wine/One',
    prefix = priv + '/prefix';
  await fs.mkdir(prefix, { recursive: true });
  const game = {
    id: 'one',
    wizardManaged: true,
    winePrefix: prefix,
    installDir: priv,
    firejail: { enabled: true, privateDir: priv },
  };
  const validate = () =>
    require('./safety.cjs').validateTrashTargets({
      game,
      games: [game],
      winePrefix: true,
      installDir: true,
      home,
      userData: home + '/manager',
    });
  await assert.rejects(validate());
  await fs.writeFile(
    prefix + '/.wizard-prefix-state.json',
    JSON.stringify({ version: 1, status: 'ready', runtime: 'wine' })
  );
  assert.deepEqual(await validate(), [priv]);
  game.installDir = home + '/Games';
  await assert.rejects(validate());
});
test('discovery disambiguates identical Proton builds on separate disks and deduplicates aliases', async (t) => {
  const dir = await fixture(t);
  const home = dir + '/home',
    toolsRoot = dir + '/opt';
  const steam = home + '/.local/share/Steam/steamapps';
  await fs.mkdir(steam, { recursive: true });
  await fs.writeFile(
    steam + '/libraryfolders.vdf',
    [1, 2, 3].map((i) => '"path" "' + dir + '/' + i + '"').join('\n')
  );
  for (const i of [1, 2, 3]) {
    const parent = dir + '/' + i + '/steamapps/common/Proton Test';
    await fs.mkdir(parent, { recursive: true });
    if (i === 3) await fs.symlink(dir + '/1/steamapps/common/Proton Test/proton', parent + '/proton');
    else await fs.writeFile(parent + '/proton', 'dummy', { mode: 0o700 });
  }
  const items = await require('./wizard-runtime.cjs').discoverRuntimes({
    home,
    gameRoot: dir + '/games',
    toolsRoot,
  });
  const copies = items.filter((i) => i.path.startsWith(dir + '/'));
  assert.equal(copies.length, 2);
  for (const item of copies) assert.ok(item.label.includes(item.path));
});

test('startup updates are throttled across restarts, opt-out persists and manual checks still work', async (t) => {
  const dir = await fixture(t);
  let calls = 0,
    clock = 1800000000000;
  const day = 24 * 60 * 60 * 1000;
  async function start() {
    const updates = updateSchedule(
      dir,
      async () => ({ call: ++calls }),
      () => clock
    );
    await updates.init();
    return updates;
  }
  const first = await start();
  assert.equal(first.automatic, true);
  assert.equal((await first.run(true)).call, 1);
  assert.equal(await first.run(true), null);
  clock += day - 1;
  assert.equal(await (await start()).run(true), null);
  clock += 1;
  const next = await start();
  assert.equal((await next.run(true)).call, 2);
  await next.setAutomatic(false);
  clock += day;
  const disabled = await start();
  assert.equal(disabled.automatic, false);
  assert.equal(await disabled.run(true), null);
  assert.equal((await disabled.run()).call, 3);
  await disabled.setAutomatic(true);
  assert.equal(await (await start()).run(true), null);
  clock += day;
  assert.equal((await (await start()).run(true)).call, 4);
});
test('automatic failures are silent, count toward the daily limit and allow an explicit retry', async (t) => {
  const dir = await fixture(t);
  let calls = 0;
  const startup = async () => {
    const updates = updateSchedule(dir, async () => {
      calls++;
      throw Error('offline');
    });
    await updates.init();
    assert.equal(await updates.run(true), null);
    return updates;
  };
  await startup();
  const afterRestart = await startup();
  assert.equal(calls, 1);
  await assert.rejects(afterRestart.run(), /offline/);
  assert.equal(calls, 2);
});
test('overlapping startup and button checks share the same GitHub request', async (t) => {
  const dir = await fixture(t);
  let calls = 0;
  const updates = updateSchedule(dir, async () => ({ call: ++calls }));
  await updates.init();
  const results = await Promise.all([updates.run(true), updates.run()]);
  assert.deepEqual(results, [{ call: 1 }, { call: 1 }]);
  assert.equal(calls, 1);
});

test('window bounds survive monitor changes and ignore invalid settings', () => {
  const { fitWindow } = require('./window-state.cjs');
  const main = { x: 0, y: 25, width: 1200, height: 800 },
    left = { ...main, x: -1200 };
  const bounds = { x: -1150, y: 55, width: 800, height: 600 };
  assert.deepEqual(fitWindow(bounds, [left, main], main).bounds, bounds);
  assert.deepEqual(fitWindow({ ...bounds, maximized: true }, [main], main), {
    bounds: { x: 200, y: 125, width: 800, height: 600 },
    maximized: true,
  });
  assert.deepEqual(fitWindow({ width: 'wrong' }, [main], main).bounds, main);
});
test('renamed games and moved launchers update intact shortcuts only', async (t) => {
  const dir = await fixture(t);
  let source = dir + '/one';
  const app = { getPath: (k) => (k === 'home' ? dir : dir + '/Desktop'), getAppPath: () => source };
  const game = { id: 'id', name: 'old' };
  const file = await saveShortcut(app, game, 'desktop');
  source = dir + '/two';
  game.name = 'new';
  await saveShortcut(app, game, 'desktop');
  const body = await fs.readFile(file, 'utf8');
  assert.match(body, /Name=new/);
  assert.ok(body.includes(source));
  await fs.writeFile(file, body.replace('Name=new', 'Name=custom'));
  await assert.rejects(saveShortcut(app, game, 'desktop', async () => true));
  assert.match(await fs.readFile(file, 'utf8'), /Name=custom/);
});
test('legacy private game homes report offline drives and resolve folders without executing scripts', async (t) => {
  const home = await fixture(t),
    root = home + '/drive',
    bin = home + '/.local/bin';
  await fs.mkdir(bin, { recursive: true });
  const game = { id: 'a', launchScript: bin + '/start' };
  await fs.writeFile(
    game.launchScript,
    'game_home="' + root + '"\nfirejail --private="$game_home"\ntouch ' + home + '/forbidden\n'
  );
  assert.deepEqual(await unavailable([game], home), [{ id: 'a', file: root }]);
  await fs.mkdir(root + '/prefix', { recursive: true });
  assert.deepEqual(await unavailable([game], home), []);
  const { gameFolders } = require('./desktop-tools.cjs');
  assert.deepEqual(await gameFolders(game, 'prefixDir', { getPath: () => home }), [root + '/prefix']);
  await assert.rejects(gameFolders(game, '/tmp', { getPath: () => home }));
  await assert.rejects(fs.stat(home + '/forbidden'));
});
test('pending playtime blocks even removal of only the library entry', async () => {
  const ipc = {};
  require('./save-ipc.cjs').registerSaves({
    ipcMain: { handle: (key, fn) => (ipc[key] = fn) },
    uiText: (s) => s,
    gate: { write: (fn) => fn },
    serializeLibrary: (fn) => fn(),
    pendingPlaytime: () => true,
  });
  for (const deleteInstall of [false, true])
    await assert.rejects(ipc['game:delete']({}, { id: 'one', deleteInstall }), /czasu gry/);
});
