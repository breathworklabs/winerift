const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { mergePlaytime, registerRetroid } = require('./retroid.cjs');
const { graphicsGate } = require('./graphics.cjs');
const { registerLibrary } = require('./library.cjs');

const session = { retroidId: '1700000000000-dave', startedAt: 1700000000000, seconds: 131 };
const game = { name: 'Demo', id: 'dave', executable: '/games/demo.exe', playtimeSeconds: 194 };
const token = '1'.repeat(64);

test('Retroid time is counted once, even after a PC correction or retry', () => {
  const local = { ...game };
  assert.equal(mergePlaytime(local, [session, session]), 131);
  assert.equal(local.playtimeSeconds, 325);
  assert.equal(local.lastLaunchedAt, session.startedAt);
  assert.deepEqual(local.playSessions, [session]);
  local.playtimeSeconds = 100;
  assert.equal(mergePlaytime(local, [session]), 0);
  assert.equal(local.playtimeSeconds, 100);
  assert.throws(() => mergePlaytime(local, [{ ...session, seconds: 58 }]));
  assert.equal(local.playtimeSeconds, 100);
});

test('bad or future Retroid sessions never partially mutate a game', () => {
  for (const bad of [
    { retroidId: '../../s' },
    { seconds: 0 },
    { seconds: 3e9 },
    { startedAt: 0 },
    { startedAt: 2000000000000, retroidId: '2000000000000-dave' },
  ]) {
    const local = { ...game };
    assert.throws(() => mergePlaytime(local, [session, { ...session, ...bad }], 1800000000000));
    assert.deepEqual(local, game);
  }
});

async function fixture(t, bridge) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'retroid-test-'));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  const app = { getPath: () => home };
  const handlers = new Map();
  const ipcMain = { handle: (name, action) => handlers.set(name, action) };
  const library = registerLibrary({ app, ipcMain });
  await fs.writeFile(library.DATA_FILE(), JSON.stringify({ version: 1, games: [game] }));
  const running = new Map();
  const gate = graphicsGate();
  registerRetroid({
    app,
    ipcMain,
    ...library,
    gate,
    running,
    bridge,
    saves: { ensureReady: async () => {} },
    playtime: { pending: () => false },
    uiText: (s) => s,
    verifyGameStopped: async () => true,
  });
  const event = { sender: { send: () => {}, isDestroyed: () => false } };
  const run = (name, arg) => handlers.get('retroid:' + name)(event, 'dave', arg);
  const installApk = (preview) => handlers.get('retroid:install-apk')(event, preview);
  return { home, run, installApk, running, gate, ...library };
}

const android = { model: 'RP6', android: '14', version: '0.1.0-dev', build: 36 };
const current = { ...android, state: 'current', installedBuild: 36, installedVersion: android.version };

test('a detected Android device without the app can only install the previewed APK', async (t) => {
  const apk = { ...android, state: 'install', token };
  let finish;
  const calls = [];
  const { run, installApk } = await fixture(t, async (command, id, options) => {
    calls.push(command);
    if (command === 'status') return { apk: { ...apk, serial: 'private', path: '/private.apk' } };
    assert.equal(command, 'install-apk');
    assert.equal(id, undefined);
    assert.deepEqual(options, { input: { token } });
    return new Promise((resolve) => {
      finish = resolve;
    });
  });
  await assert.rejects(installApk(token), /Odśwież/);
  const status = await run('status');
  assert.deepEqual(status, { usb: null, wifi: null, paired: false, issue: null, apk });
  await assert.rejects(installApk({ token, path: '/bad.apk' }), /Odśwież/);
  await assert.rejects(installApk('a'.repeat(64)), /Odśwież/);
  const pending = installApk(token);
  assert.deepEqual(await run('status'), status);
  await assert.rejects(installApk(token), /Trwa/);
  await assert.rejects(run('pair'), /Trwa/);
  finish({ ...current, token, serial: 'private' });
  assert.deepEqual(await pending, current);
  await assert.rejects(installApk(token), /Odśwież/);
  assert.deepEqual(calls, ['status', 'install-apk']);
});

test('APK updates require a fresh USB preview and matching installed version, build and model', async (t) => {
  let apk, result;
  const { run, installApk } = await fixture(t, async (command) =>
    command === 'status' ? { wifi: 'RP6', apk } : result
  );
  for (apk of [
    undefined,
    { ...current, token },
    { ...current, state: 'update', token },
    { ...android, state: 'install', token: 'short' },
    { ...android, state: 'unsupported', token },
  ]) {
    assert.equal((await run('status')).apk?.token, undefined);
    await assert.rejects(installApk(token), /Odśwież/);
  }
  apk = { ...current, installedBuild: 35, state: 'update', token };
  for (const mismatch of [
    { model: 'other' },
    { installedBuild: 35 },
    { installedVersion: 'different' },
    { state: 'offline' },
  ]) {
    result = { ...current, ...mismatch };
    assert.deepEqual((await run('status')).apk, apk);
    await assert.rejects(installApk(token), /Nie potwierdzono/);
    await assert.rejects(installApk(token), /Odśwież/);
  }
});

test('Retroid acknowledges only a durable counter, retries after loss, retains history', async (t) => {
  let first = true;
  const { run, readLibrary, home } = await fixture(t, async (command, id, options) => {
    assert.equal(id, game.id);
    if (command === 'sync-apply') {
      assert.deepEqual(options.input, { token, choices: { 'SteamData/UO.sav': 'skip' } });
      return { sessions: [session], copied: 0, backup: null };
    }
    assert.equal(command, 'sync-ack');
    assert.equal((await readLibrary()).games[0].playtimeSeconds, 325);
    if (first) {
      first = false;
      throw Error('offline');
    }
  });
  const req = { token, choices: { 'SteamData/UO.sav': 'skip' } };
  const result = await run('sync', req);
  assert.match(result.warning, /offline/);
  assert.equal(result.seconds, 131);
  assert.equal((await run('sync', req)).seconds, 0);
  assert.equal((await readLibrary()).games[0].playSessions.length, 1);
  assert.equal((await fs.readdir(path.join(home, 'library-history'))).length, 1);
});

test('Retroid validates destination, active game and finish confirmation before writing', async (t) => {
  const calls = [];
  const { run, running } = await fixture(t, async (command, id, options) => {
    if (command === 'inspect')
      return { volumes: [{ id: 'internal' }, { id: 'ABCD-1234' }], installed: 'internal', reshade: true };
    calls.push([command, id, options.args]);
  });
  await assert.rejects(run('finish', { storage: 'internal' }));
  for (const storage of ['/etc', '../../', 'sd', 'ABCD-1111']) {
    await assert.rejects(run('transfer', { storage, move: true, reshade: false }));
  }
  const request = { storage: 'ABCD-1234', move: true, reshade: false };
  running.set('dave', true);
  await assert.rejects(run('transfer', request));
  running.clear();
  await assert.rejects(run('sync', { token, choices: { file: 'bad' } }));
  assert.deepEqual(calls, []);
  await run('transfer', request);
  assert.deepEqual(calls, [['move', 'dave', ['--storage', 'ABCD-1234']]]);
});

test('Wi-Fi stays selected through preview, apply and durable acknowledgement without USB retry', async (t) => {
  const calls = [];
  const { run } = await fixture(t, async (command, id, options) => {
    calls.push([command, options?.transport]);
    if (command === 'inspect') return { model: 'RP6' };
    if (command === 'sync-plan') return { gameId: id, pcSeconds: 194, sessions: [session], newSeconds: 131 };
    if (command === 'sync-apply') return { sessions: [session], copied: 0, backup: null };
    if (command === 'sync-ack') throw new Error('link lost');
  });
  await run('inspect', 'wifi');
  await run('plan', 'wifi');
  const result = await run('sync', { transport: 'wifi', token, choices: {} });
  assert.match(result.warning, /link lost/);
  assert.deepEqual(
    calls,
    ['inspect', 'sync-plan', 'sync-apply', 'sync-ack'].map((op) => [op, 'wifi'])
  );
  for (const invalid of ['--wifi', '192.0.2.1', ['wifi'], false, null]) {
    await assert.rejects(run('inspect', invalid));
    await assert.rejects(run('plan', invalid));
    await assert.rejects(run('sync', { transport: invalid, token, choices: {} }));
  }
  assert.equal(calls.length, 4);
});

test('Retroid detection merges simultaneous polls and excludes pairing data from IPC', async (t) => {
  let count = 0;
  const { run } = await fixture(t, async (command, id) => {
    assert.equal(command, 'status');
    assert.equal(id, undefined);
    count++;
    return { usb: 'RP6', wifi: 'RP6', paired: true, secret: 'private' };
  });
  const [one, two] = await Promise.all([run('status'), run('status')]);
  assert.equal(count, 1);
  assert.deepEqual(one, { usb: 'RP6', wifi: 'RP6', paired: true, issue: null });
  assert.deepEqual(one, two);
  await run('status');
  assert.equal(count, 2);
});

test('Pair and forget are explicit fixed bridge commands and exclude game/transfer writes', async (t) => {
  const calls = [];
  const { run, gate } = await fixture(t, async (...args) => calls.push(args));
  await run('pair');
  await run('forget');
  await gate.write(async () => {
    await assert.rejects(run('pair'));
  })();
  assert.deepEqual(calls, [['pair'], ['forget']]);
});

test('A missing optional helper is quiet during polling and recovers without restarting', async (t) => {
  let installed = false;
  const { run } = await fixture(t, async () => {
    if (!installed) throw Error('missing helper');
    return { usb: 'RP6' };
  });
  assert.deepEqual(await run('status'), { usb: null, wifi: null, paired: false, issue: 'missing helper' });
  installed = true;
  assert.deepEqual(await run('status'), { usb: 'RP6', wifi: null, paired: false, issue: null });
});

test('FF Resonance uses the existing Proton profile without running or editing the launcher', async (t) => {
  const { resonancePrefix } = require('./retroid.cjs');
  const { home, run, DATA_FILE, readLibrary } = await fixture(t, async (command, id, options) => {
    assert.equal(command, 'sync-plan');
    return { gameId: id, pcSeconds: 194, sessions: [], newSeconds: 0, channel: options.transport };
  });
  const launchScript = path.join(home, '.local/bin/ff-resonance');
  const gameHome = path.join(home, 'Private home');
  const prefix = path.join(gameHome, 'proton-ge-prefix/pfx');
  const dir = 'FFResonance/FFRS/Binaries/Win64';
  const binary = path.join(prefix, 'drive_c', dir, 'FFRS-Win64-Shipping.exe');
  const profile = {
    id: game.id,
    name: 'FF Resonance',
    launchScript,
    steam: { appId: 3259780 },
    playtimeSeconds: 194,
  };
  await fs.mkdir(path.dirname(launchScript), { recursive: true });
  await fs.mkdir(path.dirname(binary), { recursive: true });
  await fs.writeFile(binary, 'test application');
  const script = [
    'game_home="' + gameHome + '"',
    'touch "' + home + '/should-not-run"',
    'exec firejail --private="$game_home" bash -c ' + "'",
    'export STEAM_COMPAT_DATA_PATH="$HOME/proton-ge-prefix"',
    'cd "$HOME/proton-ge-prefix/pfx/drive_c/' + dir + '"',
    'exec "$HOME/proton/proton" runinprefix "C:' +
      String.raw`\\FFResonance\\FFRS\\Binaries\\Win64\\FFRS-Win64-Shipping.exe` +
      '"',
    "'",
  ].join('\n');
  await fs.writeFile(launchScript, script);
  await fs.writeFile(DATA_FILE(), JSON.stringify({ version: 1, games: [profile] }));
  assert.equal(await resonancePrefix(profile, home), prefix);
  for (const channel of ['wifi', 'usb']) assert.equal((await run('plan', channel)).channel, channel);
  await assert.rejects(run('transfer', { storage: 'internal', move: false, reshade: false }), /Skrypt/);
  await assert.rejects(fs.stat(home + '/should-not-run'), { code: 'ENOENT' });
  assert.deepEqual((await readLibrary()).games[0], profile);
  await fs.unlink(binary);
  await fs.symlink(launchScript, binary);
  await assert.rejects(resonancePrefix(profile, home), /profilu/);
  await fs.writeFile(
    DATA_FILE(),
    JSON.stringify({ version: 1, games: [{ ...profile, steam: { appId: 123 } }] })
  );
  await assert.rejects(run('plan', 'wifi'), /EXE/);
});

test('PC copy requires the same source and install state that were previewed over USB', async (t) => {
  const sent = [];
  const remote = {
    volumes: [{ id: 'internal' }, { id: 'ABCD-1234' }],
    installed: null,
    files: 15,
    bytes: 2026,
  };
  const { run, DATA_FILE } = await fixture(t, async (command, id, options) => {
    if (command === 'inspect') return { ...remote };
    sent.push([command, id, options.args]);
    remote.installed = 'ABCD-1234';
  });
  const first = await run('inspect', 'usb');
  assert.equal(first.source.folder, '/games');
  assert.equal(first.source.exe, 'demo.exe');
  assert.equal((await run('inspect', 'wifi')).source, undefined);
  const args = { storage: 'ABCD-1234', move: false, reshade: false, source: first.source.token };
  await assert.rejects(run('transfer', { ...args, source: undefined }), /Odśwież/);
  remote.bytes++;
  await assert.rejects(run('transfer', args), /Odśwież/);
  remote.bytes--;
  remote.installed = 'ABCD-1234';
  await assert.rejects(run('transfer', args), /Odśwież/);
  remote.installed = null;
  await fs.writeFile(
    DATA_FILE(),
    JSON.stringify({ version: 1, games: [{ ...game, executable: '/elsewhere/demo.exe' }] })
  );
  await assert.rejects(run('transfer', args), /Odśwież/);
  assert.equal(sent.length, 0);
  const fresh = await run('inspect', 'usb');
  const after = await run('transfer', { ...args, source: fresh.source.token });
  assert.equal(after.installed, 'ABCD-1234');
  assert.deepEqual(sent, [['send', game.id, ['--storage', 'ABCD-1234']]]);
});

test('Retroid uses a literal launcher folder and a relative EXE without touching saved PC settings', async (t) => {
  const calls = [];
  const { home, DATA_FILE, run, readLibrary } = await fixture(t, async (command, _, { projection }) => {
    assert.equal(projection.launchScript, undefined);
    assert.equal(projection.id, game.id);
    calls.push([command, projection.workingDir, projection.executable]);
    return { volumes: [{ id: 'internal' }], installed: null, bytes: 10, files: 2 };
  });
  const launchScript = path.join(home, '.local/bin/legacy');
  const entry = { id: game.id, name: 'Legacy test', launchScript, playtimeSeconds: 17 };
  const base = path.join(home, 'Selected game');
  const root = path.join(base, 'prefix/drive_c/Program Files (x86)/Example');
  const exe = path.join(root, 'bin/Game Name.exe');
  await fs.mkdir(path.dirname(launchScript), { recursive: true });
  await fs.mkdir(path.dirname(exe), { recursive: true });
  await fs.writeFile(exe, 'binary');
  await fs.writeFile(DATA_FILE(), JSON.stringify({ version: 1, games: [entry] }));
  const launcher = [
    'game_home="' + base + '"',
    'touch "' + home + '/not-run"',
    'exec firejail --private="$game_home" bash -c ' + "'",
    'export WINEPREFIX="$HOME/prefix"',
    'cd "$WINEPREFIX/drive_c/Program Files (x86)/Example/bin"',
    'wine "./Game Name.exe" -fullscreen "$@"',
    "'",
  ].join('\n');
  await fs.writeFile(launchScript, launcher);
  const { source } = await run('inspect', 'usb');
  assert.equal(source.folder, root);
  assert.equal(source.exe, 'bin/Game Name.exe');
  await run('transfer', { storage: 'internal', move: false, reshade: false, source: source.token });
  assert.deepEqual(
    calls,
    ['inspect', 'inspect', 'send', 'inspect'].map((op) => [op, root, exe])
  );
  assert.deepEqual((await readLibrary()).games, [entry]);
  await assert.rejects(fs.stat(home + '/not-run'), { code: 'ENOENT' });
  for (const bad of [
    launcher.replace('--private="$game_home"', '--private="$HOME"'),
    launcher.replace('Example/bin', 'Example/bin/../bin'),
    launcher.replace('Example/bin', '$NAME/bin'),
    launcher.replace('wine "./Game Name.exe"', 'wine "./Game Name.exe"\nwine ./Other.exe'),
    launcher.replace('cd ', 'cd "$HOME/game"\ncd '),
    launcher.replace('Program Files (x86)/Example', 'users/bart'),
    launcher.replace('WINEPREFIX="$HOME/prefix"', 'WINEPREFIX="$HOME/other"'),
  ]) {
    await fs.writeFile(launchScript, bad);
    await assert.rejects(run('inspect', 'usb'), /EXE/);
  }
  await fs.writeFile(launchScript, launcher);
  await fs.unlink(exe);
  await fs.symlink(launchScript, exe);
  await assert.rejects(run('inspect', 'usb'), /EXE/);
  assert.equal(calls.length, 4);
});

test('Private Proton script uses only its game subfolder, safely discards helper files after errors', async (t) => {
  const { scriptSource, withTransferLibrary } = require('./retroid-source.cjs');
  const { home, DATA_FILE } = await fixture(t, async () => {});
  const launchScript = path.join(home, '.local/bin/test-proton');
  const base = path.join(home, 'Proton title'),
    workingDir = path.join(base, 'game');
  const executable = path.join(workingDir, 'Adventure.exe');
  await fs.mkdir(path.dirname(launchScript), { recursive: true });
  await fs.mkdir(workingDir, { recursive: true });
  await fs.writeFile(executable, 'exe');
  await fs.writeFile(
    launchScript,
    [
      'game_home="' + base + '"',
      'exec firejail --private="$game_home" bash -c ' + "'",
      'cd "$HOME/game"',
      'exec "$HOME/proton/proton" runinprefix "$PWD/Adventure.exe"',
      "'",
    ].join('\n')
  );
  const source = await scriptSource({ launchScript }, home, (s) => s);
  assert.deepEqual(source, { workingDir, executable });
  const original = await fs.readFile(DATA_FILE(), 'utf8');
  let temporary;
  await assert.rejects(
    withTransferLibrary(DATA_FILE(), { ...game, ...source }, async (file) => {
      temporary = file;
      assert.equal(path.dirname(file), path.dirname(DATA_FILE()));
      assert.equal((await fs.stat(file)).mode & 0o777, 0o600);
      assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf8')).games, [{ ...game, ...source }]);
      throw Error('USB interrupted');
    }),
    /USB interrupted/
  );
  await assert.rejects(fs.stat(temporary), { code: 'ENOENT' });
  assert.equal(await fs.readFile(DATA_FILE(), 'utf8'), original);
});

test('Nested game EXEs include adjacent assets without climbing into unrelated parent folders', async (t) => {
  const { transferProfile } = require('./retroid-source.cjs');
  const { home } = await fixture(t, async () => {});
  async function entry(name, relative) {
    const executable = path.join(home, relative);
    const workingDir = path.dirname(executable);
    await fs.mkdir(workingDir, { recursive: true });
    await fs.writeFile(executable, 'test');
    return { id: game.id, name, executable, workingDir };
  }
  const engine = await entry('Project', 'Install/Project/Binaries/Win64/Project-Win64-Shipping.exe');
  assert.equal(await transferProfile(engine, home), undefined);
  await fs.mkdir(path.join(home, 'Install/Engine'));
  await fs.mkdir(path.join(home, 'Install/Project/Content'));
  assert.equal((await transferProfile(engine, home)).workingDir, path.join(home, 'Install'));
  assert.equal(
    await transferProfile({ ...engine, workingDir: path.join(home, 'Install/Project') }, home),
    undefined
  );
  const classic = await entry('Title – Deluxe', 'Title - Deluxe/bin/classic.exe');
  await fs.mkdir(path.join(home, 'Title - Deluxe/data'));
  assert.equal((await transferProfile(classic, home)).workingDir, path.join(home, 'Title - Deluxe'));
  assert.equal(await transferProfile({ ...classic, name: 'Unrelated' }, home), undefined);
});
