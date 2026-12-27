const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const pe = require('../scripts/pe-fixture.cjs');
const { registerSteam } = require('./steam-ipc.cjs');
const { registerReshadeIpc } = require('./reshade-ipc.cjs');
const { shareStore } = require('./stream-shares.cjs');
const { createCatalog } = require('./stream-catalog.cjs');
const { gameExe, backgroundClient } = require('./steam-launch.cjs');
const { graphicsGate } = require('./graphics.cjs');

async function fixture(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'rift-steam-tools-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const client = path.join(dir, '.local/share/Steam'),
    apps = path.join(client, 'steamapps');
  const root = path.join(apps, 'common', 'Sample'),
    exe = path.join(root, 'Demo Game.exe');
  const proton = path.join(dir, 'tool/Proton Test/proton');
  const shaders = path.join(dir, 'shader-pack'),
    dll = path.join(dir, 'ReShade64.dll'),
    presetLibrary = path.join(dir, 'presets');
  const write = async (file, bytes) => {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, bytes);
  };
  const manifest = (flags) =>
    write(
      path.join(apps, 'appmanifest_101.acf'),
      '"AppState" { "appid" "101" "name" "Sample Game" "installdir" "Sample" "StateFlags" "' +
        flags +
        '" "UserConfig" { "platform_override_source" "windows" } }'
    );
  await manifest(4);
  await write(exe, pe());
  await write(dll, pe(true));
  await write(path.join(shaders, 'Shaders/ReShade.fxh'), '');
  await write(path.join(shaders, 'Shaders/SweetFX/CAS.fx'), 'sample');
  await write(path.join(shaders, 'Textures/demo'), '');
  await write(path.join(presetLibrary, 'Test.ini'), 'Techniques=Custom\n');
  const handlers = new Map();
  const ipcMain = { handle: (name, fn) => handlers.set(name, fn) };
  const invoke = (key, ...args) => handlers.get(key)({}, ...args);
  const options = (action, data) => invoke('steam-library:launch', 101, action, data);
  const effects = (action) => invoke('steam-library:effects', 101, action);
  const action = (key) => invoke('steam-library:action', 101, key);
  const list = async () => (await invoke('steam-library:list')).games[0];
  const calls = [],
    children = [],
    clients = [],
    native = { picked: exe, confirm: false, stopped: true };
  const gate = graphicsGate();
  let now = 12000,
    timer,
    proc = null;
  const steam = registerSteam({
    app: { getPath: () => dir },
    ipcMain,
    uiText: (_, en) => en,
    dialog: {
      showOpenDialog: async ({ defaultPath }) => {
        assert.equal(defaultPath, root);
        return native.picked ? { filePaths: [native.picked] } : { canceled: true };
      },
      showMessageBox: async () => ({ response: native.confirm ? 0 : 1 }),
    },
    resolveHandler: () => true,
    playClient: async (id, uri) => {
      clients.push(uri);
      return 'client';
    },
    shell: { openExternal: async (uri) => clients.push(uri) },
    account: {
      initialize: async () => {},
      cancel() {},
      snapshot: () => ({
        owned: [{ appId: 101, name: 'Sample Game', playtimeSeconds: 4200 }],
        account: { id: 'test' },
      }),
    },
    guardLaunch: (work) => gate.launch(work)(),
    sessionOptions: {
      find: async () => proc,
      schedule: (fn) => {
        timer = fn;
        return {};
      },
      now: () => now,
    },
    launchOptions: {
      run: async (...args) => {
        calls.push(args);
      },
      discover: async () => [
        { kind: 'wine', label: 'Wine', path: '/usr/bin/wine' },
        { kind: 'proton', label: 'Proton Test', path: proton },
      ],
    },
    streamOptions: {
      identify: async () => 'boot:test',
      spawnProcess: (...args) => {
        const child = new EventEmitter();
        child.pid = 20101;
        child.stdin = new PassThrough();
        child.args = args;
        children.push(child);
        queueMicrotask(() => child.emit('spawn'));
        return child;
      },
    },
  });
  t.after(() => steam.cancel());
  registerReshadeIpc(ipcMain, {
    steamLibrary: steam,
    guardWrite: gate.write,
    verifyGameStopped: async () => native.stopped,
    presetLibrary,
  });
  const store = shareStore(
    dir,
    async () => ({ games: [] }),
    (fn) => fn(),
    steam.stream
  );
  const profile = async (mode = 'direct') =>
    options('save', { mode, exe: await options('choose'), proton, configureStream: mode === 'steam' });
  const tick = async (time, active) => {
    now = time;
    proc = active ? { pid: 404, key: 'boot:100' } : null;
    const fn = timer;
    timer = null;
    assert.ok(fn);
    await fn();
  };
  await list();
  return {
    steam,
    invoke,
    options,
    effects,
    action,
    list,
    profile,
    tick,
    store,
    manifest,
    write,
    native,
    children,
    clients,
    calls,
    dir,
    client,
    root,
    exe,
    proton,
    dll,
    shaders,
  };
}

test('background command is used only for the native default client, otherwise respect the system handler', async () => {
  const commands = [],
    links = [];
  const run = async (...args) => commands.push(args);
  const open = async (uri) => links.push(uri);
  const uri = 'steam://rungameid/101';
  assert.equal(await backgroundClient(101, uri, open, run, 'com.valvesoftware.Steam.desktop'), 'client');
  assert.deepEqual(links, [uri]);
  assert.deepEqual(commands, []);
  if (
    await fs.access('/usr/bin/steam', fs.constants.X_OK).then(
      () => true,
      () => false
    )
  ) {
    assert.equal(await backgroundClient(101, uri, open, run, 'steam.desktop'), 'background');
    assert.deepEqual(commands, [['/usr/bin/steam', ['-silent', uri]]]);
  }
});

test('settings accept only native selections inside the right installation, reject scripts, links, DLLs and unknown runtimes', async (t) => {
  const { invoke, options, native, dir, root, client, exe, dll, proton, write } = await fixture(t);
  const game = { install: root, library: client, state: 'installed', appId: 101 };
  assert.equal((await options('options')).mode, 'steam');
  const config = { mode: 'direct', exe: 'Demo Game.exe', proton };
  await assert.rejects(options('save', config));
  await assert.rejects(invoke('steam-library:launch', 102, 'options'));
  await write(path.join(root, 'invalid.exe'), '#!/bin/sh\n');
  await fs.copyFile(dll, path.join(root, 'module.exe'));
  await fs.symlink(exe, path.join(root, 'other.exe'));
  for (const name of [
    '/etc/passwd',
    '../Demo Game.exe',
    'other.exe',
    'module.exe',
    'invalid.exe',
    'C:\\escape.exe',
    './Demo Game.exe',
  ]) {
    await assert.rejects(gameExe(game, name));
  }
  native.picked = path.join(dir, 'outside.exe');
  await write(native.picked, pe());
  await assert.rejects(options('choose'));
  native.picked = null;
  assert.equal(await options('choose'), null);
  native.picked = exe;
  assert.equal(await options('choose'), config.exe);
  await assert.rejects(options('save', { ...config, proton: '/usr/bin/wine' }));
  assert.equal((await options('options')).mode, 'steam');
  await options('save', config);
  assert.equal((await options('options')).mode, 'direct');
  assert.equal((await fs.stat(path.join(dir, 'steam-launch.json'))).mode & 0o077, 0);
});

test('Steam and direct sessions share only the WineRift counter, and launch blocks settings and uninstall', async (t) => {
  const { options, profile, calls, clients, dir, client, root, exe, proton, list, action, tick } =
    await fixture(t);
  assert.equal(await action('play'), 'client');
  await assert.rejects(action('uninstall'));
  await assert.rejects(options('save', { mode: 'steam' }));
  await tick(13000, true);
  assert.equal((await list()).playing, true);
  await tick(17000, true);
  await tick(22000, false);
  await profile();
  assert.equal(await action('play'), 'direct');
  assert.deepEqual(clients, ['steam://rungameid/101']);
  const [tool, args, { env, cwd }] = calls[0];
  assert.deepEqual([tool, args, cwd], [proton, ['run', exe], root]);
  assert.equal(env.STEAM_COMPAT_DATA_PATH, path.join(dir, 'steam-direct/101'));
  assert.equal(env.STEAM_COMPAT_CLIENT_INSTALL_PATH, client);
  assert.equal(env.SteamAppId, undefined);
  assert.equal(env.WINEPREFIX, undefined);
  await tick(23000, true);
  await tick(30000, true);
  await tick(35000, false);
  const final = await list();
  assert.equal(final.playtimeSeconds, 4200);
  assert.deepEqual(final.playSessions, [
    { startedAt: 13000, seconds: 4 },
    { startedAt: 23000, seconds: 7 },
  ]);
  assert.equal(await action('uninstall'), false);
  assert.equal(clients.length, 1);
});

test('ReShade installation, launcher override, preset and verified restore use the same selected target', async (t) => {
  const { invoke, root, profile, calls, action, tick, effects, dll, shaders, list, native, manifest } =
    await fixture(t);
  const proxy = path.join(root, 'dxgi.dll'),
    preset = path.join(root, 'ReShadePreset.ini');
  await fs.writeFile(proxy, 'existing');
  assert.deepEqual(await effects('info'), { installed: false });
  const { key } = await effects('choose');
  assert.match(key, /^steam:101:/);
  await assert.rejects(invoke('reshade:inspect', 'steam:101:invented'));
  await assert.rejects(invoke('reshade:install', key, dll, shaders, false));
  native.stopped = false;
  await assert.rejects(invoke('reshade:install', key, dll, shaders, true));
  assert.equal(await fs.readFile(proxy, 'utf8'), 'existing');
  native.stopped = true;
  await invoke('reshade:install', key, dll, shaders, true);
  assert.match(await fs.readFile(preset, 'utf8'), /CAS\.fx.*Levels\.fx.*DPX\.fx.*Technicolor2\.fx/);
  assert.equal((await list()).reshade, true);
  assert.equal((await effects('info')).managed, true);
  await profile();
  await action('play');
  assert.match(calls[0][2].env.WINEDLLOVERRIDES, /dxgi=n,b/);
  await assert.rejects(invoke('reshade:remove', key, true));
  await tick(133000, false);
  await manifest(8196);
  await assert.rejects(invoke('reshade:presets:apply', key, 'Test.ini'));
  await manifest(4);
  await invoke('reshade:presets:apply', key, 'Test.ini');
  assert.equal(await fs.readFile(preset, 'utf8'), 'Techniques=Custom\n');
  await assert.rejects(invoke('reshade:remove', key, false));
  await invoke('reshade:remove', key, true);
  assert.equal(await fs.readFile(proxy, 'utf8'), 'existing');
  await assert.rejects(fs.stat(preset), { code: 'ENOENT' });
  assert.equal(!!(await list()).reshade, false);
});

test('direct Proton recognizes the empty steam-reshade marker but ignores unrelated backups and linked or oversized configs', async (t) => {
  const { profile, root, dir, write, action, tick, calls } = await fixture(t);
  const folder = path.join(root, '.steam-reshade-backup');
  const marker = path.join(folder, 'installed'),
    ini = path.join(root, 'ReShade.ini');
  const config = '[GENERAL]\nCurrentPresetPath=ReShadePreset.ini\n';
  await write(path.join(root, 'dxgi.dll'), pe(true));
  await write(ini, config);
  await profile();
  let ms = 12000;
  async function check(enabled) {
    assert.equal(await action('play'), 'direct');
    const overrides = calls.at(-1)[2].env.WINEDLLOVERRIDES;
    assert.equal(enabled ? /dxgi=n,b/.test(overrides) : overrides === process.env.WINEDLLOVERRIDES, true);
    await tick((ms += 121000), false);
  }
  await write(marker, 'foreign');
  await check(false);
  await write(marker, '');
  await check(true);
  await fs.rename(ini, path.join(dir, 'outside.ini'));
  await fs.symlink(path.join(dir, 'outside.ini'), ini);
  await check(false);
  await fs.unlink(ini);
  await write(ini, config + 'x'.repeat(1024 * 1024));
  await check(false);
  await write(ini, config);
  await fs.rename(folder, path.join(dir, 'outside'));
  await fs.symlink(path.join(dir, 'outside'), folder);
  await check(false);
});

test('external ReShade backup, cancelled selection, stale targets and copied game paths remain protected', async (t) => {
  const { invoke, effects, root, write, exe, native, dll, shaders, manifest } = await fixture(t);
  const marker = path.join(root, '.steam-reshade-backup/installed');
  await write(marker, 'external marker\n');
  await write(path.join(root, 'dxgi.dll'), pe(true));
  await write(path.join(root, 'ReShade.ini'), '[GENERAL]\nCurrentPresetPath=ReShadePreset.ini\n');
  const status = await effects('info');
  assert.equal(status.installed, true);
  assert.equal(status.managed, false);
  await assert.rejects(invoke('reshade:remove', status.key, true));
  await assert.rejects(invoke('reshade:install', status.key, dll, shaders, true));
  assert.equal(await fs.readFile(marker, 'utf8'), 'external marker\n');
  native.picked = null;
  assert.equal(await effects('choose'), null);
  native.picked = path.join(root, 'Second.exe');
  await write(native.picked, pe());
  const next = await effects('choose');
  await assert.rejects(invoke('reshade:inspect', status.key));
  await fs.unlink(native.picked);
  await fs.symlink(exe, native.picked);
  await assert.rejects(invoke('reshade:inspect', next.key));
  await manifest(514);
  await assert.rejects(effects('choose'));
});

test('local Retroid staging does not configure Sunshine, start Steam or disclose paths. Configured catalog is opt-in', async (t) => {
  const { steam, store, profile, options, dir, write, client, clients, calls, children, manifest } =
    await fixture(t);
  const { snapshot } = createCatalog(dir, store, async (pic) => (pic ? 'fixture' : ''));
  await assert.rejects(store.set('steam:101', true));
  await profile('steam');
  assert.equal((await options('options')).mode, 'steam');
  assert.deepEqual(await store.set('steam:101', true), ['steam:101']);
  assert.equal(await snapshot(), null);
  await assert.rejects(fs.stat(path.join(dir, 'sunshine.json')), { code: 'ENOENT' });
  await write(
    path.join(dir, 'sunshine.json'),
    JSON.stringify({
      version: 1,
      name: 'Test desktop',
      uuid: '12345678-0000-0000-0000-000000000000',
      appId: 204,
    })
  );
  await write(path.join(client, 'appcache/librarycache/101/library_capsule.png'), 'fixture');
  const published = await snapshot();
  assert.deepEqual(published.catalog.games, [
    { key: 'steam-101', title: 'Sample Game', seconds: 0, cover: 'fixture' },
  ]);
  assert.doesNotMatch(JSON.stringify(published), /exe|steamapps|binding|proton|userdata|\.local|tool\//i);
  const restart = shareStore(
    dir,
    async () => ({ games: [] }),
    (fn) => fn(),
    steam.stream
  );
  assert.equal((await restart.shared()).length, 1);
  const collision = shareStore(
    dir,
    async () => ({ games: [{ id: 'Steam-101', name: 'Other', executable: '/test' }] }),
    (fn) => fn(),
    steam.stream
  );
  assert.deepEqual(await collision.shared(), []);
  await assert.rejects(collision.set('steam:101', true), /unikalny/);
  await manifest(514);
  assert.deepEqual((await snapshot()).catalog.games, []);
  assert.deepEqual(await store.set('steam:101', false), []);
  await manifest(4);
  assert.deepEqual(await store.shared(), []);
  assert.deepEqual([calls, clients, children], [[], [], []]);
});
test('adding a Steam entry preserves the existing local Retroid list, desktop launch mode and Sunshine tile', async (t) => {
  const { steam, profile, options, dir, write, clients, calls, children } = await fixture(t);
  const local = ['a', 'b', 'c'].map((id) => ({
    id: 'legacy-' + id,
    name: id,
    executable: '/games/' + id + '.exe',
  }));
  const ids = local.map((game) => game.id);
  const file = path.join(dir, 'streaming.json');
  const original = JSON.stringify({ version: 1, ids });
  const host = JSON.stringify({
    version: 1,
    name: 'Desktop',
    uuid: '12345678-0000-0000-0000-000000000000',
    appId: 194,
  });
  await write(file, original);
  await write(path.join(dir, 'sunshine.json'), host);
  const fresh = () =>
    shareStore(
      dir,
      async () => ({ games: local }),
      (fn) => fn(),
      steam.stream
    );
  const keys = async () =>
    (await createCatalog(dir, fresh(), async () => '').snapshot()).catalog.games.map((g) => g.key);
  assert.deepEqual(await fresh().list(), ids);
  assert.deepEqual(await keys(), ids);
  assert.equal(await fs.readFile(file, 'utf8'), original);
  await profile('steam');
  assert.deepEqual(await keys(), ids);
  assert.deepEqual(await fresh().set('steam:101', true), [...ids, 'steam:101']);
  assert.deepEqual(await keys(), [...ids, 'steam-101']);
  assert.equal((await options('options')).mode, 'steam');
  assert.deepEqual(await fresh().set('steam:101', false), ids);
  assert.deepEqual(await keys(), ids);
  assert.equal(await fs.readFile(path.join(dir, 'sunshine.json'), 'utf8'), host);
  assert.deepEqual([clients, calls, children], [[], [], []]);
});

test('Retroid rechecks selected EXE, binding and consent before the isolated stream, without desktop fallback', async (t) => {
  const { steam, profile, root, store, calls, clients, children, write, native } = await fixture(t);
  await profile('steam');
  await store.set('steam:101', true);
  const [grant] = await store.shared();
  let count = 0;
  await assert.rejects(
    steam.stream.start(grant, async () => ++count === 1),
    /udostępniana/
  );
  assert.equal(count, 2);
  assert.equal(steam.busy(), false);
  native.picked = path.join(root, 'New Game.exe');
  await write(native.picked, pe());
  await profile('steam');
  assert.deepEqual(await store.shared(), []);
  assert.deepEqual(await store.list(), []);
  await assert.rejects(steam.stream.start(grant, async () => true));
  await assert.rejects(steam.stream.start({ ...grant, id: 'steam:102' }, async () => true));
  assert.deepEqual([clients, children, calls], [[], [], []]);
});
test('one Retroid launch runs inside stream-game, accepts a close request, counts once and returns to the menu', async (t) => {
  const { steam, store, profile, tick, action, list, calls, clients, children, proton, exe, dir } =
    await fixture(t);
  await profile('steam');
  await store.set('steam:101', true);
  const [grant] = await store.shared();
  const permitted = async () => !!(await store.shared()).find((g) => g.binding === grant.binding);
  const before = await fs.readdir(path.dirname(exe), { recursive: true });
  const result = await steam.stream.start(grant, permitted);
  assert.deepEqual(await fs.readdir(path.dirname(exe), { recursive: true }), before);
  assert.equal(result.pid, 20101);
  const [python, args, opts] = children[0].args;
  assert.equal(python, '/usr/bin/python3');
  assert.match(args[0], /stream-game\.py$/);
  assert.deepEqual(args.slice(1), ['--controlled', proton, 'run', exe]);
  assert.equal(opts.env.STEAM_COMPAT_DATA_PATH, path.join(dir, 'steam-direct/101'));
  assert.equal(opts.shell, false);
  assert.equal(opts.detached, true);
  await assert.rejects(steam.stream.start(grant, permitted));
  await assert.rejects(action('play'));
  await assert.rejects(action('uninstall'));
  await tick(17500, true);
  await tick(23400, true);
  assert.equal((await list()).streaming, true);
  const stream = steam.stream.running.get('steam:101');
  await stream.persisting;
  assert.equal(stream.key, 'boot:test');
  stream.requestClose();
  assert.equal(children[0].stdin.read().toString(), 'q');
  children[0].emit('exit', 0);
  assert.equal(steam.busy(), true);
  await tick(24000, false);
  assert.equal(steam.busy(), false);
  assert.deepEqual((await list()).playSessions, [{ startedAt: 17500, seconds: 5 }]);
  assert.equal((await store.shared())[0].playtimeSeconds, 5);
  assert.deepEqual([clients, calls], [[], []]);
});
test('if private display setup fails, end pending launch immediately without a session', async (t) => {
  const { steam, profile, store, children, list } = await fixture(t);
  await profile('steam');
  await store.set('steam:101', true);
  const [grant] = await store.shared();
  await steam.stream.start(grant, async () => true);
  children[0].emit('exit', 125);
  assert.equal(steam.busy(), false);
  const state = await list();
  assert.equal(state.timerIssue, 'unconfirmed');
  assert.equal(state.playSessions, undefined);
});

test('the Retroid queue waits for a verified display and routes an allowed Steam key to the private launcher', async (t) => {
  const { registerStreaming } = require('./streaming.cjs');
  const { store, steam, profile, children, clients, calls, write, dir, tick } = await fixture(t);
  const sent = [],
    commands = [],
    handlers = new Map();
  const rect = { x: 2560, y: 0, width: 1920, height: 1080 };
  class Window {
    constructor() {
      this.webContents = {
        send: (...args) => sent.push(args),
        on() {},
        setWindowOpenHandler() {},
        session: { setPermissionRequestHandler() {} },
      };
    }
    on() {}
    loadFile() {}
    setBounds() {}
    show() {}
    setFullScreen() {}
    isVisible() {
      return true;
    }
    isDestroyed() {
      return false;
    }
    getNativeWindowHandle() {
      return Buffer.from([1, 0, 0, 0]);
    }
  }
  const streaming = registerStreaming({
    app: { getPath: () => dir, quit: assert.fail },
    BrowserWindow: Window,
    ipcMain: { handle: (name, fn) => handlers.set(name, fn), on() {} },
    readLibrary: async () => ({ games: [] }),
    serializeLibrary: (fn) => fn(),
    running: new Map(),
    steam: steam.stream,
    launchStream: () => assert.fail('local launch must not run'),
    desktop: () => ({ webContents: { send: () => assert.fail('local renderer launch') } }),
    getScreen: () => ({
      getAllDisplays: () => [{ id: 2, bounds: rect }],
      getPrimaryDisplay: () => ({ id: 1 }),
    }),
    execFile: async (cmd, args) => {
      commands.push([cmd, args]);
      if (cmd.endsWith('/xrandr')) return { stdout: ' 1: +DP-1 1920/600x1080/340+2560+0  DP-1\n' };
      if (cmd.endsWith('/xwininfo'))
        return {
          stdout:
            'Absolute upper-left X: 2560\nAbsolute upper-left Y: 0\nWidth: 1920\nHeight: 1080\nIsViewable',
        };
      assert.ok(
        (cmd === '/usr/bin/python3' && args[1] === '--check') ||
          (cmd.endsWith('/winerift-monitor') && args[0] === 'check')
      );
    },
  });
  const streamArg = ['--winerift-stream', '--winerift-session=' + 'd'.repeat(32)];
  assert.equal(await handlers.get('stream:configured')(), false);
  assert.equal(streaming.handle(streamArg), true);
  assert.deepEqual(commands, []);
  await profile('steam');
  await store.set('steam:101', true);
  await write(
    path.join(dir, 'sunshine.json'),
    JSON.stringify({ version: 1, name: 'Host', uuid: '12345678-0000-0000-0000-000000000000', appId: 202 })
  );
  streaming.queue('steam-101');
  assert.equal(children.length, 0);
  streaming.handle(streamArg);
  const delay = require('node:timers/promises').setTimeout;
  for (let i = 0; i < 90 && !children.length; i++) await delay(25);
  assert.equal(children.length, 1);
  assert.deepEqual(
    sent.map((row) => row[0]),
    ['stream:library', 'stream:starting']
  );
  assert.equal(commands.at(-1)[1][1], '--check');
  await tick(13000, true);
  const { catalog, session } = await streaming.snapshot();
  assert.equal(session.key, 'steam-101');
  assert.equal(session.stage, 'running');
  assert.equal(catalog.games.length, 1);
  assert.doesNotMatch(JSON.stringify(catalog), /binding|token|Steamapps|\.exe|proton|\/tmp\//i);
  streaming.control({ ...session, action: 'close' });
  for (let i = 0; i < 40 && !children[0].stdin.readableLength; i++) await delay(25);
  assert.equal(children[0].stdin.read().toString(), 'q');
  await tick(19000, true);
  children[0].emit('exit', 0);
  await tick(21000, false);
  assert.equal(steam.busy(), false);
  assert.deepEqual([calls, clients], [[], []]);
});
test('Sunshine dry run uses the existing WineRift identity and has no filesystem effects', async (t) => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'wgm-plan-'));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  const script = path.resolve(__dirname, '../scripts/install-sunshine.py');
  const env = { PATH: '/usr/bin:/bin', HOME: home, XDG_CONFIG_HOME: path.join(home, 'config') };
  const run = (...args) =>
    require('node:child_process').execFileSync('/usr/bin/python3', ['-B', script, ...args], {
      env,
      encoding: 'utf8',
    });
  const data = run('--plan');
  const plan = JSON.parse(data);
  assert.equal(plan.mode, 'plan');
  assert.equal(plan.tile.name, 'WineRift');
  assert.equal(plan.profile, path.join(home, 'config', 'wine-game-manager'));
  assert.equal(plan.tile.cmd, path.join(home, '.local/bin/sunshine-winerift') + ' wait');
  assert.equal(require('../package.json').name, 'wine-game-manager');
  assert.ok(Number.isSafeInteger(plan.appId) && plan.appId > 0);
  assert.deepEqual(await fs.readdir(home), []);
});
