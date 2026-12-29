const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { downloadLogin } = require('./steam-download-login.cjs');
const { downloadDepot } = require('./steam-depot.cjs');
const { user, relative, profile, writeProfile, fakeKeyring } = require('../tests/steam-login-fixture.cjs');

async function fixture(t) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'wr-login-test-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const file = path.join(directory, 'steam-download-session.bin');
  const temp = () => fs.mkdtemp(path.join(directory, 'private-'));
  const runtime = await temp();
  const state = { id: 'test-profile', changed: 0 };
  const safeStorage = fakeKeyring();
  const open = async (overrides = {}) => {
    const login = downloadLogin({
      directory,
      safeStorage,
      runtime: async () => runtime,
      accountId: () => state.id,
      changed: () => state.changed++,
      ...overrides,
    });
    await login.initialize();
    return login;
  };
  return { directory, file, temp, runtime, open, safeStorage, state };
}
test('only a sealed single-account downloader profile survives a restart, with private permissions', async (t) => {
  const { open, temp, file, state } = await fixture(t);
  const first = await open();
  assert.equal(first.status(), 'ready');
  const initial = await temp();
  await writeProfile(initial);
  const session = first.begin(true);
  assert.equal(session.hasSaved, false);
  assert.equal(await session.rememberProfile(initial), true);
  assert.equal(state.changed, 1);
  assert.equal(first.status(), 'saved');
  assert.equal((await fs.stat(file)).mode & 0o777, 0o600);
  const data = await fs.readFile(file);
  for (const value of [state.id, user, relative, profile().toString('base64')])
    assert.equal(data.includes(value), false);
  const second = await open();
  assert.equal(second.status(), 'saved');
  const restored = second.begin(true);
  const target = await temp();
  assert.equal(await restored.restore(target), user);
  const config = path.join(target, relative);
  assert.deepEqual(await fs.readFile(config), profile());
  assert.equal((await fs.stat(config)).mode & 0o777, 0o600);
  await second.forget();
  assert.equal(second.status(), 'ready');
  assert.equal(restored.valid(), false);
  assert.equal(await restored.rememberProfile(initial), false);
  await assert.rejects(fs.stat(file), { code: 'ENOENT' });
  assert.equal((await open()).status(), 'ready');
});
test('one-time QR is used without consent, a secure keyring, a connected account or a memory-backed directory', async (t) => {
  const { open, state, safeStorage } = await fixture(t);
  assert.equal((await open()).begin(false), undefined);
  for (const overrides of [
    { safeStorage: undefined },
    { safeStorage: { ...safeStorage, getSelectedStorageBackend: () => 'basic_text' } },
    { safeStorage: { ...safeStorage, getSelectedStorageBackend: () => 'unknown' } },
    { safeStorage: { ...safeStorage, isAsyncEncryptionAvailable: async () => false } },
    {
      safeStorage: {
        ...safeStorage,
        isAsyncEncryptionAvailable: async () => {
          throw Error('locked');
        },
      },
    },
    { runtime: async () => undefined },
  ]) {
    const login = await open(overrides);
    assert.equal(login.status(), 'single');
    assert.equal(login.begin(true), undefined);
  }
  state.id = undefined;
  assert.equal((await open()).begin(true), undefined);
});
test('a locked keyring and a failed write never fall back to plaintext or destroy a usable session', async (t) => {
  const { open, file, temp, safeStorage } = await fixture(t);
  const home = await temp();
  await writeProfile(home);
  const retry = await open({
    safeStorage: {
      ...safeStorage,
      encryptStringAsync: async () => {
        throw Error('locked');
      },
    },
  });
  assert.equal(await retry.begin(true).rememberProfile(home), false);
  assert.equal(retry.status(), 'failed');
  await assert.rejects(fs.stat(file), { code: 'ENOENT' });
  const login = await open();
  await login.begin(true).rememberProfile(home);
  const sealed = await fs.readFile(file);
  const other = await open({ safeStorage: fakeKeyring() });
  const session = other.begin(true);
  const target = await temp();
  assert.equal(await session.restore(target), undefined);
  assert.equal(other.status(), 'locked');
  assert.equal(session.valid(), false);
  assert.deepEqual(await fs.readdir(target), []);
  const busyTarget = await temp();
  await writeProfile(busyTarget, Buffer.from('untouched'));
  await assert.rejects(login.begin(true).restore(busyTarget), { code: 'EEXIST' });
  assert.deepEqual(await fs.readFile(file), sealed);
  assert.equal(await (await open()).begin(true).restore(await temp()), user);
  const locked = await open({ safeStorage: undefined });
  assert.equal(locked.status(), 'locked');
  await locked.forget();
  assert.equal(locked.status(), 'single');
  await assert.rejects(fs.stat(file), { code: 'ENOENT' });
});
test('the connected account owns the session and stale encryption cannot recreate it after logout', async (t) => {
  const { open, file, temp, safeStorage, state } = await fixture(t);
  const home = await temp();
  await writeProfile(home);
  const login = await open();
  const session = login.begin(true);
  await session.rememberProfile(home);
  state.id = 'other-profile';
  assert.equal(session.valid(), false);
  const target = await temp();
  await assert.rejects((await open()).begin(true).restore(target), /expired-login/);
  assert.deepEqual(await fs.readdir(target), []);
  await login.forget();
  const started = Promise.withResolvers();
  const resume = Promise.withResolvers();
  const delayed = await open({
    safeStorage: {
      ...safeStorage,
      encryptStringAsync: async (text) => {
        started.resolve();
        await resume.promise;
        return safeStorage.encryptStringAsync(text);
      },
    },
  });
  const saving = delayed.begin(true).rememberProfile(home);
  await started.promise;
  await delayed.forget();
  resume.resolve();
  assert.equal(await saving, false);
  await assert.rejects(fs.stat(file), { code: 'ENOENT' });
});
test('rejects malformed, ambiguous, linked or oversized profiles and unsafe restore paths', async (t) => {
  const { open, file, temp, safeStorage, state } = await fixture(t);
  const login = await open();
  for (const data of [
    Buffer.from('broken'),
    Buffer.alloc(300 * 1024),
    profile('-invalid'),
    profile('x\ny'),
  ]) {
    const home = await temp();
    await writeProfile(home, data);
    assert.equal(await login.begin(true).rememberProfile(home), false);
  }
  const original = await temp();
  const created = await writeProfile(original);
  const linked = await temp();
  await fs.symlink(path.join(original, 'IsolatedStorage'), path.join(linked, 'IsolatedStorage'));
  assert.equal(await login.begin(true).rememberProfile(linked), false);
  await fs.link(created, path.join(original, 'extra'));
  assert.equal(await login.begin(true).rememberProfile(original), false);
  await fs.mkdir(path.join(original, 'IsolatedStorage', 'another'));
  assert.equal(await login.begin(true).rememberProfile(original), false);
  await assert.rejects(fs.stat(file), { code: 'ENOENT' });
  for (const name of ['../invalid', relative + '/../unrelated', '/tmp/invalid']) {
    const unsafe = await safeStorage.encryptStringAsync(
      JSON.stringify({ version: 1, owner: state.id, relative: name, profile: profile().toString('base64') })
    );
    await fs.writeFile(file, unsafe, { mode: 0o600 });
    const dest = await temp();
    await assert.rejects((await open()).begin(true).restore(dest), /expired-login/);
    assert.deepEqual(await fs.readdir(dest), []);
  }
});

// Spawn a real child process with a simulated CLI, including closed stdin,
// fragmented output, a rejected refresh and a new attempt in a fresh HOME.
async function cliFixture(t) {
  const { directory, runtime, open, file, temp, state } = await fixture(t);
  const tool = path.join(directory, 'fake-cli');
  const target = await temp();
  const report = [];
  const track = path.join(target, 'actions');
  const mode = (value) => fs.writeFile(path.join(target, 'mode'), value);
  await mode('ok');
  await fs.writeFile(
    tool,
    '#!' +
      process.execPath +
      '\n' +
      [
        "const fs=require('node:fs'), path=require('node:path');",
        "const args=process.argv.slice(2), home=process.env.HOME, target=args[args.indexOf('-dir')+1];",
        'const file=path.join(home,' + JSON.stringify(relative) + ');',
        'const bytes=Buffer.from(' + JSON.stringify(profile().toString('base64')) + ',"base64");',
        "const mode=fs.readFileSync(path.join(target,'mode'),'utf8');",
        'if (home!==process.cwd() || home!==process.env.XDG_DATA_HOME || (fs.statSync(home).mode&0o077)) process.exit(8);',
        "const saved=args.includes('-username'), qr=args.includes('-qr'), remember=args.includes('-remember-password');",
        "if (saved===qr || args.includes('-password') || saved!==fs.existsSync(file)) process.exit(9);",
        "if (saved && (!remember || args[args.indexOf('-username')+1]!==" +
          JSON.stringify(user) +
          ' || !fs.readFileSync(file).equals(bytes))) process.exit(10);',
        "fs.appendFileSync(path.join(target,'actions'),(saved?'stored':remember?'save':'once')+' '+path.basename(home)+'\\n');",
        "if (saved && mode==='expired') {console.log('Access token was rejected (Expired).');process.exitCode=1;}",
        "else if (saved && mode==='password') {process.stdout.write('Enter account pass');setTimeout(()=>process.stdout.write('word for \"example_account\": '),10);setTimeout(()=>process.exit(1),2000);}",
        "else if (mode==='network') {console.log('Lost connection to Steam.');process.exitCode=1;}",
        "else if (mode==='guard') {console.log('This account is protected by Steam Guard.');process.exitCode=1;}",
        'else {',
        "if (qr) {fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,bytes);console.log('Success! Next time you can login with -username example_account -remember-password instead of -qr.');}",
        "console.log('Using Steam3 suggested CellID: 2');",
        "if(mode==='access'){console.log('App 12 (test) is not available from this account.'); process.exitCode=1;}",
        "else console.log('Total downloaded: 10 bytes (20 bytes uncompressed) from 1 depots');",
        '}',
      ].join('\n'),
    { mode: 0o700 }
  );
  async function run(remember = true) {
    const login = await open();
    try {
      await downloadDepot({
        directory,
        id: 12,
        platform: 'windows',
        target,
        signal: new AbortController().signal,
        report: (s) => report.push(s),
        login,
        remember,
        provision: async () => tool,
      });
    } finally {
      assert.deepEqual(await fs.readdir(runtime), []);
      assert.equal(JSON.stringify(report).includes(user), false);
    }
    return login.status();
  }
  async function attempts() {
    const rows = (await fs.readFile(track, 'utf8'))
      .trim()
      .split('\n')
      .map((line) => line.split(' '));
    assert.equal(new Set(rows.map((row) => row[1])).size, rows.length);
    return rows.map((row) => row[0]);
  }
  return { file, run, mode, attempts, state };
}
test('the CLI uses QR once, reuses the saved profile across launches and respects a one-off download', async (t) => {
  const { run, attempts, file, state } = await cliFixture(t);
  assert.equal(await run(false), 'ready');
  await assert.rejects(fs.stat(file), { code: 'ENOENT' });
  assert.equal(await run(), 'saved');
  const sealed = await fs.readFile(file);
  assert.equal(await run(), 'saved');
  assert.equal(await run(false), 'saved');
  assert.deepEqual(await fs.readFile(file), sealed);
  state.id = 'different';
  assert.equal(await run(), 'saved');
  assert.deepEqual(await attempts(), ['once', 'save', 'stored', 'once', 'save']);
});
test('rejected logins get a single fresh QR, including a password prompt without newline', async (t) => {
  const { run, mode, attempts, file } = await cliFixture(t);
  await run();
  for (const value of ['expired', 'password']) {
    const sealed = await fs.readFile(file);
    await mode(value);
    assert.equal(await run(), 'saved');
    assert.notDeepEqual(await fs.readFile(file), sealed);
  }
  await mode('guard');
  await assert.rejects(run(), /^Error: login$/);
  await assert.rejects(fs.stat(file), { code: 'ENOENT' });
  assert.deepEqual(await attempts(), ['save', 'stored', 'save', 'stored', 'save', 'stored', 'save']);
});
test('network and license failures do not discard the saved session or restart a transfer', async (t) => {
  const { run, mode, attempts, file } = await cliFixture(t);
  await run();
  const sealed = await fs.readFile(file);
  await mode('network');
  await assert.rejects(run(), /^Error: download$/);
  await mode('access');
  await assert.rejects(run(), /^Error: access$/);
  assert.deepEqual(await fs.readFile(file), sealed);
  assert.deepEqual(await attempts(), ['save', 'stored', 'stored']);
});
