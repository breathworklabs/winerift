const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs/promises');
const { once } = require('node:events');
const { EventEmitter } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const { registerSteam } = require('./steam-ipc.cjs');
const { depotOutput, depotTool, downloadDepot } = require('./steam-depot.cjs');
const { location } = require('./steam-native.cjs');
const { linuxExecutable, linuxOptions } = require('./steam-linux.cjs');

const id = 41020;
const qrHeader = 'Use the Steam Mobile App to sign in with this QR code:';
const complete = 'Total downloaded: 461 bytes (500 bytes uncompressed) from 1 depots';
const fakeQr = (offset = 0) =>
  Array.from({ length: 37 }, (_, y) =>
    Array.from({ length: 37 }, (_, x) =>
      y >= 4 && y < 33 && x >= 4 && x < 33 && (y === 4 || (x + y + offset) % 2 === 0) ? '██' : '  '
    ).join('')
  ).join('\n');
const temp = async (t) => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'wr-native-'));
  t.after(() => fs.rm(folder, { recursive: true, force: true }));
  return folder;
};

test('DepotDownloader parser handles QR refresh and fragmented lines without forwarding account text or filenames', () => {
  const statuses = [];
  const reader = depotOutput((s) => statuses.push(s));
  const text = [
    qrHeader,
    fakeQr(),
    'The QR code has changed:',
    qrHeader,
    fakeQr(1),
    'Logging secret-name into Steam3...',
    'Using Steam3 suggested CellID: 21',
    'Downloading depot 17',
    ' 46.81% /home/secret-name/game',
    complete,
  ].join('\r\n');
  for (let i = 0; i < text.length; i += 31) reader.push(text.slice(i, i + 31));
  reader.finish(0);
  const qrs = statuses.filter((s) => s.phase === 'qr');
  assert.equal(qrs.length, 2);
  assert.equal(qrs[0].rows.length, 37);
  assert.notDeepEqual(qrs[0].rows, qrs[1].rows);
  assert.deepEqual(statuses.at(-2), { phase: 'downloading', depot: 17 });
  assert.deepEqual(statuses.at(-1), { phase: 'downloading', percent: 46.81 });
  assert.ok(!JSON.stringify(statuses).includes('secret-name'));
});
test('a success line and a clean exit are both required, malformed or unauthorized responses fail closed', () => {
  for (const [input, code, expected] of [
    ['', 0, /download/],
    [complete, 1, /download/],
    [qrHeader + '\nwrong-shape', 1, /qr/],
    ['App 12 (test) is not available from this account.', 1, /access/],
    ["Couldn't find any depots to download for app 12", 1, /os/],
    ['Total downloaded: 0 bytes (0 bytes uncompressed) from 0 depots', 0, /download/],
    ['No space left on device', 1, /space/],
  ]) {
    const parser = depotOutput(() => {});
    parser.push(input);
    assert.throws(() => parser.finish(code), expected);
  }
});
test('tool download rejects an altered archive and does not follow an executable symlink', async (t) => {
  const dir = await temp(t);
  const fake = async () => Buffer.from('altered');
  const install = () => depotTool(dir, new AbortController().signal, fake);
  await assert.rejects(install, /integrity/);
  const tool = path.join(dir, 'tools', 'DepotDownloader-3.4.0');
  await fs.symlink('/bin/true', tool);
  await assert.rejects(install, /tool/);
});
test('helper runs with one-time QR, private HOME, isolated environment and validated OS then cleans up on cancellation', async (t) => {
  const dir = await temp(t),
    target = path.join(dir, 'game with spaces');
  const helper = path.join(dir, 'helper');
  await fs.mkdir(target);
  await fs.writeFile(
    helper,
    '#!' +
      process.execPath +
      '\n' +
      "const fs=require('node:fs');const args=process.argv.slice(2);const f=args[args.indexOf('-dir')+1];" +
      "fs.writeFileSync(f+'/args',JSON.stringify({args,keys:Object.keys(process.env),home:process.env.HOME}));" +
      "console.log('Downloading depot 31');setInterval(()=>{},30000);",
    { mode: 0o700 }
  );
  const ac = new AbortController();
  const opts = {
    directory: dir,
    id,
    platform: 'windows',
    target,
    signal: ac.signal,
    provision: async () => helper,
    report(s) {
      if (s.phase === 'downloading') ac.abort();
    },
  };
  await assert.rejects(downloadDepot({ ...opts, platform: 'macos' }), /options/);
  await assert.rejects(downloadDepot(opts), /abort/i);
  const { args, keys, home } = JSON.parse(await fs.readFile(path.join(target, 'args'), 'utf8'));
  assert.ok(args.includes('-qr') && args.includes('-validate') && !args.includes('-remember-password'));
  assert.equal(args[args.indexOf('-dir') + 1], target);
  assert.equal(args[args.indexOf('-app') + 1], String(id));
  assert.ok(!keys.some((k) => /TOKEN|PASSWORD|SECRET|STEAM|DBUS/.test(k)));
  assert.equal(path.dirname(home), dir);
  await assert.rejects(fs.stat(home), { code: 'ENOENT' });
});

function pe() {
  const b = Buffer.alloc(128);
  b.write('MZ');
  b.writeUInt32LE(64, 60);
  b.write('PE', 64);
  b.writeUInt16LE(0x8664, 68);
  b.writeUInt16LE(0x20b, 88);
  return b;
}
async function fixture(t) {
  const dir = await temp(t);
  const root = path.join(dir, 'Games');
  const target = location(root, id);
  const state = {
    client: false,
    confirmed: false,
    connected: true,
    restricted: false,
    ready: false,
    picked: undefined,
    gameProcess: false,
    download: async ({ target }) => {
      await fs.copyFile('/usr/bin/true', path.join(target, 'Example.x86_64'));
    },
  };
  const proton = path.join(dir, 'proton');
  const calls = [];
  const handlers = new Map();
  const actions = (name, ...args) => handlers.get('steam-library:' + name)({}, ...args);
  const list = async () => (await actions('list')).games.find((game) => game.appId === id);
  const native = (command, value) => actions('native', id, command, value);
  const act = (command) => actions('action', id, command);
  const boot = () =>
    registerSteam({
      app: { getPath: () => dir },
      ipcMain: { handle: (name, fn) => handlers.set(name, fn) },
      uiText: (_, en) => en,
      policy: { accountsEnabled: true, get: () => ({ restricted: state.restricted }) },
      shell: {
        openExternal: async (url) => calls.push(url),
        openPath: async (folder) => {
          calls.push(folder);
          return '';
        },
        trashItem: async (folder) => fs.rename(folder, path.join(dir, 'trash')),
      },
      resolveHandler: () => state.client,
      dialog: {
        showMessageBox: async () => ({ response: state.confirmed ? 0 : 1 }),
        showOpenDialog: async () => (state.picked ? { filePaths: [state.picked] } : { canceled: true }),
      },
      launchOptions: {
        discover: async () => [{ path: proton, kind: 'proton', label: 'Proton' }],
        run: async (...args) => calls.push(args),
        background: {
          ensure: async () => {
            if (!state.client) throw Error('Missing client');
            return path.join(dir, 'Steam client');
          },
        },
      },
      sessionOptions: { find: async () => null, timeout: 2, interval: 2 },
      nativeOptions: {
        defaultRoot: () => root,
        download: (options) => state.download(options),
        find: async () => state.gameProcess,
      },
      account: {
        initialize: async () => {},
        cancel() {},
        update: async (action) => {
          if (action === 'disconnect') state.connected = false;
          if (action === 'connect') state.profile = 'other-profile';
          return {};
        },
        snapshot: () => ({
          account: state.connected ? { id: state.profile || 'profile' } : {},
          owned: state.connected ? [{ appId: id, name: 'Fixture', playtimeSeconds: 40 }] : [],
        }),
      },
    });
  const manager = boot();
  await list();
  return { dir, root, target, proton, state, calls, manager, actions, list, native, act, boot };
}

test('desktop install requires a fresh owned app and validated native options, preview restriction stays in force', async (t) => {
  const { actions, native, act, state, calls } = await fixture(t);
  await assert.rejects(actions('native', 100, 'options', false), /Unknown/);
  await assert.rejects(native('start', 'linux'), /options/);
  await assert.rejects(native('options', '/tmp'), /Refresh/);
  const options = await native('options', false);
  assert.equal(options.client, false);
  await assert.rejects(act('install'), /No Steam/);
  await assert.rejects(native('start', 'linux -branch'), /Refresh/);
  await assert.rejects(actions('native', id, 'start', 'linux', 'true'), /Refresh/);
  state.connected = false;
  await assert.rejects(native('start', 'linux'), /Refresh/);
  state.connected = true;
  state.client = true;
  assert.equal((await native('options', false)).client, true);
  await act('install');
  assert.deepEqual(calls, ['steam://install/' + id]);
  state.restricted = true;
  await assert.rejects(native('options', false), /Unknown/);
  await assert.rejects(native('start', 'linux'), /Unknown/);
});

test('forget download login is independent from the library, disconnect and switching accounts remove it too', async (t) => {
  const { dir, actions, boot, state } = await fixture(t);
  const file = path.join(dir, 'steam-download-session.bin');
  for (const action of ['forget-download', 'connect', 'disconnect']) {
    await fs.writeFile(file, 'sealed-example', { mode: 0o600 });
    boot();
    const initial = await actions('list');
    assert.equal(initial.downloadLogin, 'locked');
    assert.equal(JSON.stringify(initial).includes('sealed-example'), false);
    const result = await actions('account', action);
    await assert.rejects(fs.stat(file), { code: 'ENOENT' });
    assert.equal(result.downloadLogin, 'single');
    if (action === 'forget-download') {
      assert.deepEqual(result.account, initial.account);
      assert.deepEqual(result.games, initial.games);
    }
    if (action === 'connect') assert.equal(result.account.id, 'other-profile');
    if (action === 'disconnect') assert.equal(result.account.id, undefined);
  }
  state.restricted = true;
  await assert.rejects(actions('account', 'forget-download'), /Invalid Steam action/);
  await fs.writeFile(file, 'sealed-example', { mode: 0o600 });
  boot();
  assert.equal((await actions('list')).downloadLogin, undefined);
  await actions('account', 'disconnect');
  await assert.rejects(fs.stat(file), { code: 'ENOENT' });
});
test('native Linux installs survive reload and account disconnect, launch an ELF directly, and never use a Steam URI', async (t) => {
  const { dir, root, target, native, act, list, actions, boot, state, calls } = await fixture(t);
  assert.equal((await list()).canNative, true);
  assert.equal((await native('options', false)).install, target.install);
  assert.deepEqual(await native('start', 'linux'), { outcome: 'installed' });
  let game = await list();
  assert.equal(game.state, 'installed');
  assert.ok(game.bytes > 0);
  assert.equal(game.runtime, 'linux');
  assert.equal(game.needsSetup, false);
  assert.equal(game.direct, true);
  assert.equal(game.install, undefined);
  assert.equal(game.playtimeSeconds, 40);
  assert.equal((await actions('usage', id, false)).rows[0].kind, 'installation');
  assert.deepEqual(await act('folder'), true);
  assert.equal(calls.shift(), target.install);
  await assert.rejects(native('start', 'linux'), /state changed/);
  await assert.rejects(act('install'), /state changed/);
  state.connected = false;
  const fresh = boot();
  game = await list();
  assert.equal(game.state, 'installed');
  assert.equal(game.canNative, false);
  assert.equal(await act('play'), 'linux');
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], path.join(target.install, 'Example.x86_64'));
  assert.equal(calls[0][2].cwd, target.install);
  fresh.cancel();
  assert.equal((await fs.stat(path.join(dir, 'steam-native.json'))).mode & 0o077, 0);
  await assert.rejects(fs.stat(path.join(root, 'steamapps')), { code: 'ENOENT' });
});
test('a non-executable ELF is detected at install and only the selected program gains owner execute on Play', async (t) => {
  const { target, native, act, list, actions, state, calls, manager } = await fixture(t);
  const file = path.join(target.install, 'Game');
  state.download = async () => {
    await fs.copyFile('/usr/bin/true', file);
    await fs.chmod(file, 0o644);
    await fs.writeFile(file + '.data', 'data', { mode: 0o600 });
  };
  await native('options', false);
  await native('start', 'linux');
  assert.equal((await list()).needsSetup, false);
  assert.equal((await actions('launch', id, 'options')).exe, 'Game');
  assert.equal((await fs.stat(file)).mode & 0o777, 0o644);
  assert.equal(await act('play'), 'linux');
  assert.equal((await fs.stat(file)).mode & 0o777, 0o744);
  assert.equal((await fs.stat(file + '.data')).mode & 0o777, 0o600);
  assert.deepEqual(calls[0], [file, [], { cwd: target.install }]);
  manager.cancel();
});

test('ELF repair refuses hardlinks, scripts, libraries and special permissions', async (t) => {
  const home = await temp(t);
  const file = path.join(home, 'App');
  await fs.copyFile('/usr/bin/true', file);
  await fs.chmod(file, 0o644);
  await fs.link(file, file + '-link');
  await assert.rejects(linuxExecutable(file, true));
  assert.equal((await fs.stat(file)).mode & 0o777, 0o644);
  await fs.unlink(file + '-link');
  await fs.chmod(file, 0o4644);
  await assert.rejects(linuxExecutable(file, true));
  await fs.copyFile('/usr/bin/true', file + '.so.1');
  await assert.rejects(linuxExecutable(file + '.so.1', true));
  await fs.writeFile(file, '#!/bin/bash\n');
  await assert.rejects(linuxExecutable(file, true));
});

test('32-bit runtime stays private to i386 game launches and cannot point to another folder', async (t) => {
  const home = await temp(t);
  const folder = path.join(home, 'steam-native/runtime/i386');
  const original = process.env.LD_LIBRARY_PATH;
  await fs.mkdir(folder, { recursive: true, mode: 0o700 });
  assert.deepEqual(await linuxOptions(home, '/game', 'amd64'), { cwd: '/game' });
  const opts = await linuxOptions(home, '/game', 'i386');
  assert.equal(opts.env.LD_LIBRARY_PATH.split(':').at(-1), folder);
  assert.equal(process.env.LD_LIBRARY_PATH, original);
  await fs.chmod(folder, 0o777);
  assert.deepEqual(await linuxOptions(home, '/game', 'i386'), { cwd: '/game' });
  await fs.rmdir(folder);
  await fs.symlink(home, folder);
  assert.deepEqual(await linuxOptions(home, '/game', 'i386'), { cwd: '/game' });
});

test('Windows native uses Proton without a Steam directory and keeps a separate prefix across removal', async (t) => {
  const { dir, proton, state, calls, target, native, list, act, manager, actions } = await fixture(t);
  state.download = async ({ target, platform }) => {
    assert.equal(platform, 'windows');
    await fs.writeFile(path.join(target, 'Sample.exe'), pe());
    await fs.writeFile(path.join(target, 'setup.exe'), pe());
  };
  await native('options', false);
  assert.equal((await native('start', 'windows')).outcome, 'installed');
  assert.equal((await list()).needsSetup, false);
  await assert.rejects(actions('launch', id, 'save', { mode: 'steam' }), /Invalid/);
  assert.equal(await act('play'), 'direct');
  const [cmd, args, { env }] = calls[0];
  assert.equal(cmd, proton);
  assert.deepEqual(args, ['run', path.join(target.install, 'Sample.exe')]);
  assert.equal(env.STEAM_COMPAT_DATA_PATH, path.join(dir, 'steam-direct', String(id)));
  assert.equal(env.STEAM_COMPAT_CLIENT_INSTALL_PATH, env.STEAM_COMPAT_DATA_PATH);
  assert.equal(env.SteamAppId, undefined);
  await assert.rejects(act('uninstall'), /state changed/);
  for (let n = 0; manager.busy() && n < 30; n++) await delay(15);
  assert.equal(await act('uninstall'), false);
  state.confirmed = true;
  state.gameProcess = true;
  await assert.rejects(act('uninstall'), /Close the game/);
  state.gameProcess = false;
  assert.equal(await act('uninstall'), 'removed');
  assert.equal((await list()).state, 'available');
  await fs.stat(env.STEAM_COMPAT_DATA_PATH);
  await fs.stat(path.join(dir, 'trash', 'game', 'Sample.exe'));
  assert.equal(calls.length, 1);
});
for (const platform of ['windows', 'linux'])
  test(
    platform + ' Native can bind a real AppID to a local launch without handing off the installation',
    async (t) => {
      const { dir, target, state, native, act, list, actions, calls, boot, manager } = await fixture(t);
      if (platform === 'windows')
        state.download = async ({ target }) => fs.writeFile(path.join(target, 'Sample.exe'), pe());
      await native('options', false);
      assert.equal((await native('start', platform)).outcome, 'installed');
      const options = await actions('launch', id, 'options');
      assert.equal(options.withSteam, false);
      await assert.rejects(actions('launch', id, 'save', { ...options, withSteam: 'yes' }), /Invalid/);
      await actions('launch', id, 'save', { ...options, withSteam: true });
      assert.equal((await list()).withSteam, true);
      await assert.rejects(act('play'), /Missing client/);
      assert.equal(calls.length, 0);
      manager.cancel();
      state.client = true;
      const next = boot();
      t.after(next.cancel);
      assert.equal((await list()).withSteam, true);
      assert.equal((await actions('launch', id, 'options')).withSteam, true);
      assert.equal(await act('play'), 'native-steam');
      const [command, args, { cwd, env }] = calls[0];
      assert.equal(calls.length, 1);
      assert.equal(cwd, target.install);
      assert.equal(env.SteamAppId, String(id));
      assert.equal(env.SteamGameId, String(id));
      if (platform === 'windows') {
        assert.equal(env.STEAM_COMPAT_APP_ID, String(id));
        assert.equal(env.STEAM_COMPAT_CLIENT_INSTALL_PATH, path.join(dir, 'Steam client'));
        assert.equal(env.STEAM_COMPAT_DATA_PATH, path.join(dir, 'steam-direct', String(id)));
        assert.deepEqual(args, ['run', path.join(target.install, 'Sample.exe')]);
      } else {
        assert.equal(command, path.join(target.install, 'Example.x86_64'));
        assert.deepEqual(args, []);
      }
    }
  );

test('ambiguous Linux downloads require an explicit in-folder executable and reject symlinks and shell scripts', async (t) => {
  const { state, native, actions, list, target, root } = await fixture(t);
  state.download = async ({ target }) => {
    for (const program of ['one', 'two']) await fs.copyFile('/usr/bin/true', path.join(target, program));
    await fs.writeFile(path.join(target, 'other'), '#!/bin/sh\nexit 1', { mode: 0o700 });
    await fs.symlink('/bin/false', path.join(target, 'fake'));
  };
  await native('options', false);
  await native('start', 'linux');
  assert.equal((await list()).needsSetup, true);
  const launch = (action, v) => actions('launch', id, action, v);
  for (const picked of [
    path.join(root, 'x'),
    path.join(target.install, 'fake'),
    path.join(target.install, 'other'),
    '/usr/bin/true',
  ]) {
    state.picked = picked;
    await assert.rejects(launch('choose'), /Linux executable/);
  }
  await assert.rejects(launch('save', { mode: 'direct', exe: 'one' }), /Linux executable/);
  state.picked = path.join(target.install, 'two');
  assert.equal(await launch('choose'), 'two');
  await launch('save', { mode: 'direct', exe: 'two', proton: '' });
  assert.equal((await list()).needsSetup, false);
});

test('cancellation during QR cleans an empty install and retains an interrupted download for verified resume', async (t) => {
  const { state, native, actions, list, act, manager, boot, target } = await fixture(t);
  const events = new EventEmitter();
  for (const partial of [false, true]) {
    state.download = async ({ report, target, signal }) => {
      report({ phase: 'qr', rows: ['private-test'] });
      if (partial) await fs.writeFile(path.join(target, 'partial'), 'partial');
      events.emit('waiting');
      await once(signal, 'abort');
      signal.throwIfAborted();
    };
    await native('options', false);
    const waiting = once(events, 'waiting');
    const promise = native('start', 'linux');
    await waiting;
    assert.equal(manager.installing(), true);
    assert.equal((await native('status')).phase, 'qr');
    const catalog = await actions('list');
    assert.ok(!JSON.stringify(catalog).includes('private-test'));
    assert.equal(catalog.games[0].state, 'installing');
    await assert.rejects(act('install'), /state changed/);
    await assert.rejects(native('start', 'linux'), /state changed/);
    await assert.rejects(actions('account', 'disconnect'), /Finish or cancel/);
    await assert.rejects(actions('account', 'forget-download'), /Finish or cancel/);
    await native('cancel');
    assert.equal((await promise).outcome, 'cancelled');
    assert.equal(await native('status'), undefined);
    const current = await list();
    assert.equal(current.state, partial ? 'installing' : 'available');
    if (partial) assert.equal(current.transfer.paused, true);
    else await assert.rejects(fs.stat(target.folder), { code: 'ENOENT' });
  }
  boot();
  await list();
  assert.equal((await native('options', false)).resume, 'linux');
  assert.equal((await native('start', 'windows')).outcome, 'options');
  state.download = async ({ target }) => {
    assert.equal(await fs.readFile(path.join(target, 'partial'), 'utf8'), 'partial');
    await fs.copyFile('/usr/bin/true', path.join(target, 'Example'));
  };
  assert.equal((await native('start', 'linux')).outcome, 'installed');
  assert.equal((await list()).state, 'installed');
});
test('existing unrelated folders, replaced markers, disconnected drives and symlinked partials cannot be adopted or deleted', async (t) => {
  const { target, state, native, list, act } = await fixture(t);
  await fs.mkdir(target.folder, { recursive: true });
  await fs.writeFile(path.join(target.folder, 'keep'), 'private');
  await native('options', false);
  assert.equal((await native('start', 'linux')).outcome, 'folder');
  assert.equal(await fs.readFile(path.join(target.folder, 'keep'), 'utf8'), 'private');
  await fs.rename(target.folder, target.folder + '-other');
  state.download = async ({ target }) => {
    await fs.writeFile(path.join(target, 'data'), '1');
    throw Error('download');
  };
  assert.equal((await native('start', 'linux')).outcome, 'download');
  assert.equal((await list()).transfer.paused, true);
  await fs.symlink('/tmp', path.join(target.install, 'escape'));
  assert.equal((await native('start', 'linux')).outcome, 'folder');
  await fs.unlink(path.join(target.install, 'escape'));
  await fs.rename(target.folder, target.folder + '-offline');
  assert.equal((await list()).state, 'unavailable');
  await fs.rename(target.folder + '-offline', target.folder);
  await fs.writeFile(target.marker, 'changed');
  state.confirmed = true;
  await assert.rejects(native('discard'), /state changed/);
  await assert.rejects(act('uninstall'), /state changed/);
  await fs.stat(target.install);
});
test('a partial install can be discarded with confirmation, including after sign out', async (t) => {
  const { dir, state, native, list } = await fixture(t);
  const folder = path.join(dir, 'other drive');
  await fs.mkdir(folder);
  state.picked = folder;
  const options = await native('options', true);
  assert.equal(options.install, location(folder, id).install);
  state.download = async ({ target }) => {
    await fs.writeFile(path.join(target, 'data'), '1');
    throw Error('space');
  };
  assert.equal((await native('start', 'linux')).outcome, 'space');
  state.connected = false;
  assert.equal((await list()).transfer.paused, true);
  assert.equal(await native('discard'), false);
  state.confirmed = true;
  assert.equal(await native('discard'), true);
  assert.equal(await list(), undefined);
});
