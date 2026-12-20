const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {
  initializeWinePrefix,
  initializeProtonPrefix,
  buildWinebootLaunchSpec,
} = require('./wizard-prefix.cjs');

async function fixture(t, winebootBody) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wizard-prefix-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const gameDir = path.join(root, 'New Game');
  await fs.mkdir(gameDir);
  const binDir = path.join(root, 'fake-wine');
  await fs.mkdir(binDir);
  const wine = path.join(binDir, 'wine');
  const wineboot = path.join(binDir, 'wineboot');
  const firejail = path.join(binDir, 'firejail');
  const home = path.join(root, 'sandbox-home');
  await fs.mkdir(home);
  // Model Firejail's private-home mapping for the fake process only.
  await fs.symlink(path.join(gameDir, 'prefix'), path.join(home, 'prefix'));
  await fs.writeFile(wine, '#!/bin/sh\nexit 0\n', { mode: 0o700 });
  await fs.writeFile(wineboot, `#!/bin/sh\n${winebootBody}\n`, { mode: 0o700 });
  await fs.writeFile(
    firejail,
    '#!/bin/sh\nwhile [ "${1#--}" != "$1" ]; do case "$1" in --private=*) export HOME="${1#--private=}";; esac; shift; done\nexec "$@"\n',
    {
      mode: 0o700,
    }
  );
  return {
    root,
    gameDir,
    wine,
    wineboot,
    firejail,
    home,
    sandbox: { enabled: true, firejailPath: firejail, network: false },
    runtime: { kind: 'wine', label: 'Fake Wine', path: wine },
  };
}

test('initializes a newly created Wine prefix with its matching wineboot and marks it ready', async (t) => {
  const f = await fixture(
    t,
    'test "$1" = "--init" || exit 23\ntest -n "$WINEPREFIX" || exit 24\ntest "$WINEDLLOVERRIDES" = "mscoree,mshtml=" || exit 25\nprintf "%s" "$WINEPREFIX" > "$WINEPREFIX/fixture-prefix.txt"\necho fake-init-ok'
  );
  const result = await initializeWinePrefix({
    gameDir: f.gameDir,
    runtime: f.runtime,
    sandbox: f.sandbox,
    home: f.home,
  });

  assert.equal(result.winePrefix, path.join(f.gameDir, 'prefix'));
  assert.equal(
    await fs.readFile(path.join(result.winePrefix, 'fixture-prefix.txt'), 'utf8'),
    result.runtimeWinePrefix
  );
  assert.equal((await fs.stat(result.winePrefix)).mode & 0o777, 0o700);
  assert.equal(JSON.parse(await fs.readFile(result.stateFile, 'utf8')).status, 'ready');
  assert.match(await fs.readFile(result.logFile, 'utf8'), /fake-init-ok/);
  assert.equal(result.runtimeWinePrefix, path.join(f.home, 'prefix'));
  assert.match(await fs.readFile(result.logFile, 'utf8'), /--net=none/);
});

test('preserves wineboot symlink argv[0] when a package dispatches through wine', async (t) => {
  const f = await fixture(t, 'exit 99');
  await fs.writeFile(
    f.wine,
    '#!/bin/sh\nprintf "%s" "$(basename "$0")" > "$WINEPREFIX/invoked-as.txt"\ntest "$1" = "--init" || exit 98\necho alias-dispatch-ok\n',
    { mode: 0o700 }
  );
  await fs.unlink(f.wineboot);
  await fs.symlink(f.wine, f.wineboot);

  const result = await initializeWinePrefix({
    gameDir: f.gameDir,
    runtime: f.runtime,
    sandbox: f.sandbox,
    home: f.home,
  });
  assert.equal(await fs.readFile(path.join(result.winePrefix, 'invoked-as.txt'), 'utf8'), 'wineboot');
  assert.match(await fs.readFile(result.logFile, 'utf8'), /alias-dispatch-ok/);
  assert.equal(JSON.parse(await fs.readFile(result.stateFile, 'utf8')).status, 'ready');
});

test('rejects an existing prefix without changing its contents', async (t) => {
  const f = await fixture(t, 'echo SHOULD_NOT_RUN');
  const prefix = path.join(f.gameDir, 'prefix');
  await fs.mkdir(prefix);
  await fs.writeFile(path.join(prefix, 'user-data.txt'), 'preserve me');

  await assert.rejects(
    initializeWinePrefix({ gameDir: f.gameDir, runtime: f.runtime, sandbox: f.sandbox, home: f.home }),
    { code: 'EEXIST' }
  );
  assert.equal(await fs.readFile(path.join(prefix, 'user-data.txt'), 'utf8'), 'preserve me');
  assert.deepEqual((await fs.readdir(f.gameDir)).sort(), ['prefix']);
});

test('rejects Proton rather than running it through the Wine initializer', async (t) => {
  const f = await fixture(t, 'echo SHOULD_NOT_RUN');
  await assert.rejects(
    initializeWinePrefix({
      gameDir: f.gameDir,
      runtime: { ...f.runtime, kind: 'proton' },
      sandbox: f.sandbox,
      home: f.home,
    }),
    /Protona nie jest obsługiwana/
  );
  assert.deepEqual(await fs.readdir(f.gameDir), []);
});

test('records a nonzero wineboot exit, diagnostic output and failed state while preserving the prefix', async (t) => {
  const f = await fixture(t, 'echo fixture-error >&2\nexit 17');
  let failure;
  try {
    await initializeWinePrefix({ gameDir: f.gameDir, runtime: f.runtime, sandbox: f.sandbox, home: f.home });
  } catch (error) {
    failure = error;
  }
  assert.ok(failure, 'initialization should fail');
  assert.match(failure.message, /kodem 17/);
  assert.ok(failure.logFile);
  assert.match(await fs.readFile(failure.logFile, 'utf8'), /fixture-error/);
  assert.equal(
    JSON.parse(await fs.readFile(path.join(f.gameDir, 'prefix', '.wizard-prefix-state.json'), 'utf8')).status,
    'failed'
  );
  await assert.rejects(fs.access(path.join(f.gameDir, 'prefix', 'not-installed')));
});

test('records timeout from a fake wineboot and keeps its partial files for diagnosis', async (t) => {
  const f = await fixture(t, 'echo partial-state >&2\nsleep 5');
  let failure;
  try {
    await initializeWinePrefix({
      gameDir: f.gameDir,
      runtime: f.runtime,
      sandbox: f.sandbox,
      home: f.home,
      timeoutMs: 1_000,
    });
  } catch (error) {
    failure = error;
  }
  assert.ok(failure, 'initialization should time out');
  assert.match(failure.message, /przekroczył limit/);
  assert.match(await fs.readFile(failure.logFile, 'utf8'), /partial-state/);
  assert.equal(
    JSON.parse(await fs.readFile(path.join(f.gameDir, 'prefix', '.wizard-prefix-state.json'), 'utf8')).status,
    'failed'
  );
});

test('rejects invalid time limits without creating files', async (t) => {
  const f = await fixture(t, 'echo SHOULD_NOT_RUN');
  await assert.rejects(
    initializeWinePrefix({
      gameDir: f.gameDir,
      runtime: f.runtime,
      sandbox: f.sandbox,
      home: f.home,
      timeoutMs: 5,
    }),
    /Limit czasu/
  );
  assert.deepEqual(await fs.readdir(f.gameDir), []);
});

test('refuses to initialize without Firejail before creating the prefix', async (t) => {
  const f = await fixture(t, 'echo SHOULD_NOT_RUN');
  await assert.rejects(
    initializeWinePrefix({ gameDir: f.gameDir, runtime: f.runtime, home: f.home }),
    /wymaga włączonego Firejail/
  );
  assert.deepEqual(await fs.readdir(f.gameDir), []);
});

test('creates isolated Proton compatdata without running Wine initialization', async (t) => {
  const f = await fixture(t, 'echo SHOULD_NOT_RUN');
  const proton = path.join(path.dirname(f.wine), 'proton');
  await fs.writeFile(proton, '#!/bin/sh\nexit 0\n', { mode: 0o700 });
  const result = await initializeProtonPrefix({
    gameDir: f.gameDir,
    runtime: { kind: 'proton', path: proton },
    sandbox: f.sandbox,
    home: f.home,
  });
  assert.equal(result.protonCompatDataPath, path.join(f.gameDir, 'proton-prefix'));
  assert.equal((await fs.stat(result.protonCompatDataPath)).mode & 0o777, 0o700);
  assert.equal(JSON.parse(await fs.readFile(result.stateFile, 'utf8')).runtimeKind, 'proton');
  assert.equal(
    await fs
      .access(path.join(f.gameDir, 'prefix'))
      .then(() => true)
      .catch(() => false),
    false
  );
});

test('refuses to reuse a pre-existing Proton compatdata directory', async (t) => {
  const f = await fixture(t, 'echo SHOULD_NOT_RUN');
  const proton = path.join(path.dirname(f.wine), 'proton');
  await fs.writeFile(proton, '#!/bin/sh\nexit 0\n', { mode: 0o700 });
  const compat = path.join(f.gameDir, 'proton-prefix');
  await fs.mkdir(compat);
  await fs.writeFile(path.join(compat, 'keep'), 'safe');
  await assert.rejects(
    initializeProtonPrefix({
      gameDir: f.gameDir,
      runtime: { kind: 'proton', path: proton },
      sandbox: f.sandbox,
      home: f.home,
    }),
    { code: 'EEXIST' }
  );
  assert.equal(await fs.readFile(path.join(compat, 'keep'), 'utf8'), 'safe');
});

test('rejects Proton runtime resolved inside HOME before creating compatdata', async (t) => {
  const f = await fixture(t, 'echo SHOULD_NOT_RUN');
  const hidden = path.join(f.home, 'Steam', 'Proton');
  await fs.mkdir(path.dirname(hidden), { recursive: true });
  await fs.writeFile(hidden, '#!/bin/sh\nexit 0\n', { mode: 0o700 });
  const alias = path.join(f.root, 'Proton-alias');
  await fs.symlink(hidden, alias);
  await assert.rejects(
    initializeProtonPrefix({
      gameDir: f.gameDir,
      runtime: { kind: 'proton', path: alias },
      sandbox: f.sandbox,
      home: f.home,
    }),
    /HOME ukrytym/
  );
  assert.deepEqual(await fs.readdir(f.gameDir), []);
});

test('builds a network-isolated launch spec with prefix mapped into the private home', async (t) => {
  const f = await fixture(t, 'exit 0');
  const spec = await buildWinebootLaunchSpec({
    wineBinary: f.wine,
    wineboot: f.wineboot,
    prefix: path.join(f.gameDir, 'prefix'),
    gameDir: f.gameDir,
    sandbox: f.sandbox,
    home: f.home,
  });
  assert.equal(spec.command, f.firejail);
  assert.equal(spec.cwd, f.gameDir);
  assert.deepEqual(spec.args, ['--noprofile', `--private=${f.gameDir}`, '--net=none', f.wineboot, '--init']);
  assert.equal(spec.winePrefix, path.join(f.home, 'prefix'));
  assert.equal(spec.network, false);
});

test('rejects prefix paths outside the private game directory', async (t) => {
  const f = await fixture(t, 'exit 0');
  await assert.rejects(
    buildWinebootLaunchSpec({
      wineBinary: f.wine,
      wineboot: f.wineboot,
      prefix: path.join(f.root, 'elsewhere'),
      gameDir: f.gameDir,
      sandbox: f.sandbox,
      home: f.home,
    }),
    /musi znajdować się wewnątrz prywatnego katalogu/
  );
});

test('allows explicitly requested network access but retains private home isolation', async (t) => {
  const f = await fixture(t, 'exit 0');
  const spec = await buildWinebootLaunchSpec({
    wineBinary: f.wine,
    wineboot: f.wineboot,
    prefix: path.join(f.gameDir, 'prefix'),
    gameDir: f.gameDir,
    sandbox: { ...f.sandbox, network: true },
    home: f.home,
  });
  assert.deepEqual(spec.args, ['--noprofile', `--private=${f.gameDir}`, f.wineboot, '--init']);
  assert.equal(spec.network, true);
});

test('refuses a Wine runtime hidden by private-home isolation before creating a prefix', async (t) => {
  const f = await fixture(t, 'exit 0');
  const hiddenBin = path.join(f.home, '.local', 'bin');
  await fs.mkdir(hiddenBin, { recursive: true });
  const hiddenWine = path.join(hiddenBin, 'wine');
  const hiddenWineboot = path.join(hiddenBin, 'wineboot');
  await fs.writeFile(hiddenWine, '#!/bin/sh\nexit 0\n', { mode: 0o700 });
  await fs.writeFile(hiddenWineboot, '#!/bin/sh\nexit 0\n', { mode: 0o700 });
  await assert.rejects(
    initializeWinePrefix({
      gameDir: f.gameDir,
      runtime: { ...f.runtime, path: hiddenWine },
      sandbox: f.sandbox,
      home: f.home,
    }),
    /ukrytym katalogu HOME/
  );
  assert.deepEqual(await fs.readdir(f.gameDir), []);
});
