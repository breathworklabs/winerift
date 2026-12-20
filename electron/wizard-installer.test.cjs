const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {
  runWineInstaller,
  runProtonInstaller,
  findExecutableCandidates,
  runInstallerProcess,
} = require('./wizard-installer.cjs');

async function fixture(t, wineBody = '') {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wizard-installer-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const gameDir = path.join(root, 'Timberborn');
  await fs.mkdir(gameDir);
  const prefix = path.join(gameDir, 'prefix');
  await fs.mkdir(prefix);
  const sourceDir = path.join(root, 'repack');
  await fs.mkdir(sourceDir);
  const source = path.join(sourceDir, 'setup.exe');
  await fs.writeFile(source, 'fake installer', { mode: 0o664 });
  await fs.writeFile(path.join(sourceDir, 'fg-01.bin'), 'sidecar');
  const binDir = path.join(root, 'bin');
  await fs.mkdir(binDir);
  const wine = path.join(binDir, 'wine');
  const firejail = path.join(binDir, 'firejail');
  await fs.writeFile(
    wine,
    `#!/bin/sh\ntest "$PWD" = "${sourceDir}" || exit 31\ntest -f fg-01.bin || exit 32\ntest -n "$WINEPREFIX" || exit 33\n${wineBody}\n`,
    { mode: 0o700 }
  );
  await fs.writeFile(
    firejail,
    '#!/bin/sh\nwhile [ "${1#--}" != "$1" ]; do case "$1" in --private=*) export HOME="${1#--private=}";; esac; shift; done\nexec "$@"\n',
    {
      mode: 0o700,
    }
  );
  const home = path.join(root, 'home');
  await fs.mkdir(home);
  await fs.symlink(prefix, path.join(home, 'prefix'));
  return { root, gameDir, prefix, source, sourceDir, wine, firejail, home };
}

test('runs installer with its sidecar directory as cwd and maps Wine prefix into Firejail HOME', async (t) => {
  const f = await fixture(
    t,
    'mkdir -p "$WINEPREFIX/drive_c/Timberborn"; touch "$WINEPREFIX/drive_c/Timberborn/Timberborn.exe"; echo install-ok'
  );
  assert.equal((await fs.stat(f.source)).mode & 0o111, 0, 'selected EXE intentionally has no execute bit');
  const result = await runWineInstaller({
    sourcePath: f.source,
    gameDir: f.gameDir,
    winePrefix: f.prefix,
    wineBinary: f.wine,
    firejailPath: f.firejail,
    network: false,
    home: f.home,
    groupEmptyGraceMs: 10,
  });
  assert.equal(result.runtimeWinePrefix, path.join(f.home, 'prefix'));
  assert.match(await fs.readFile(result.logFile, 'utf8'), /install-ok/);
  assert.deepEqual(await findExecutableCandidates(f.gameDir), [
    path.join(f.prefix, 'drive_c/Timberborn/Timberborn.exe'),
  ]);
});

test('keeps installation files and reports logs when installer exits unsuccessfully', async (t) => {
  const f = await fixture(t, 'echo failed-output >&2; exit 17');
  let failure;
  try {
    await runWineInstaller({
      sourcePath: f.source,
      gameDir: f.gameDir,
      winePrefix: f.prefix,
      wineBinary: f.wine,
      firejailPath: f.firejail,
      home: f.home,
      groupEmptyGraceMs: 10,
    });
  } catch (error) {
    failure = error;
  }
  assert.ok(failure);
  assert.match(failure.message, /kodem 17/);
  assert.ok(failure.logFile);
  assert.match(await fs.readFile(failure.logFile, 'utf8'), /failed-output/);
});

test('rejects source paths hidden by Firejail private HOME before starting', async (t) => {
  const f = await fixture(t);
  const source = path.join(f.home, 'setup.exe');
  await fs.writeFile(source, 'installer', { mode: 0o700 });
  await assert.rejects(
    runWineInstaller({
      sourcePath: source,
      gameDir: f.gameDir,
      winePrefix: f.prefix,
      wineBinary: f.wine,
      firejailPath: f.firejail,
      home: f.home,
      groupEmptyGraceMs: 10,
    }),
    /katalogu HOME/
  );
});

test('rejects an EXE path that escapes the new game folder', async (t) => {
  const f = await fixture(t);
  await assert.rejects(
    runWineInstaller({
      sourcePath: f.source,
      gameDir: f.gameDir,
      winePrefix: path.join(f.root, 'outside'),
      wineBinary: f.wine,
      firejailPath: f.firejail,
      home: f.home,
      groupEmptyGraceMs: 10,
    }),
    /wewnątrz nowego katalogu gry/
  );
});

test('runs Proton installer with isolated compatdata and Firejail network policy', async (t) => {
  const f = await fixture(t);
  const compat = path.join(f.gameDir, 'proton-prefix');
  await fs.mkdir(compat);
  const client = path.join(f.gameDir, 'proton-client');
  await fs.mkdir(client);
  const proton = path.join(path.dirname(f.wine), 'proton');
  await fs.writeFile(
    proton,
    '#!/bin/sh\ntest "$1" = run || exit 41\ntest "$STEAM_COMPAT_DATA_PATH" = "' +
      path.join(f.home, 'proton-prefix') +
      '" || exit 42\ntest "$STEAM_COMPAT_CLIENT_INSTALL_PATH" = "' +
      path.join(f.home, 'proton-client') +
      '" || exit 43\necho proton-installer-ok\n',
    { mode: 0o700 }
  );
  const result = await runProtonInstaller({
    sourcePath: f.source,
    gameDir: f.gameDir,
    protonCompatDataPath: compat,
    protonPath: proton,
    firejailPath: f.firejail,
    network: false,
    home: f.home,
    groupEmptyGraceMs: 10,
  });
  assert.equal(result.runtimeProtonCompatDataPath, path.join(f.home, 'proton-prefix'));
  const log = await fs.readFile(result.logFile, 'utf8');
  assert.match(log, /proton-installer-ok/);
  assert.match(log, /--net=none/);
  assert.doesNotMatch(log, /--whitelist/);
});

test('waits for installer process group descendants after the launcher exits', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wizard-installer-group-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const log = await fs.open(path.join(root, 'installer.log'), 'w+');
  t.after(() => log.close());
  let members = [999];
  const started = Date.now();
  const release = setTimeout(() => {
    members = [];
  }, 35);
  t.after(() => clearTimeout(release));
  await runInstallerProcess({
    command: '/bin/sh',
    args: ['-c', 'exit 0'],
    cwd: root,
    env: process.env,
    logHandle: log,
    groupEmptyGraceMs: 20,
    timeoutMs: 1000,
    listGroup: async () => members,
  });
  assert.ok(Date.now() - started >= 45, 'must wait for child group to disappear plus empty grace');
});

test('manual stop preserves game files and reports interruption even on a clean exit', async (t) => {
  const f = await fixture(
    t,
    `trap 'exit 0' TERM
touch "$WINEPREFIX/game.exe"
while true; do sleep 1; done`
  );
  const controller = new AbortController();
  const pending = runWineInstaller({
    sourcePath: f.source,
    gameDir: f.gameDir,
    winePrefix: f.prefix,
    wineBinary: f.wine,
    firejailPath: f.firejail,
    home: f.home,
    groupEmptyGraceMs: 10,
    stopSignal: controller.signal,
    timeoutMs: 5000,
  });
  for (let i = 0; i < 100; i++) {
    if (await fs.stat(path.join(f.prefix, 'game.exe')).catch(() => null)) break;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  controller.abort();
  const result = await pending;
  assert.equal(result.interrupted, true);
  await fs.access(path.join(f.prefix, 'game.exe'));
  assert.match(await fs.readFile(result.logFile, 'utf8'), /zatrzymany przez użytkownika/);
});

test('installer status separates active workers from Wine services and deduplicates names', async (t) => {
  const f = await fixture(
    t,
    `echo '[WineRift] waiting setup.tmp QuickSFV.exe' >&2
echo '[WineRift] helpers services.exe winedevice.exe winedevice.exe' >&2`
  );
  const updates = [];
  await runWineInstaller({
    sourcePath: f.source,
    gameDir: f.gameDir,
    winePrefix: f.prefix,
    wineBinary: f.wine,
    firejailPath: f.firejail,
    home: f.home,
    groupEmptyGraceMs: 10,
    onStatus: (status) => updates.push(status),
  });
  assert.deepEqual(updates, [
    { helpers: false, processes: 'setup.tmp, QuickSFV.exe' },
    { helpers: true, processes: 'services.exe, winedevice.exe' },
  ]);
});

test(
  'Firejail monitor preserves a running worker before ending leftover services',
  { skip: !process.env.TEST_FIREJAIL },
  async (t) => {
    const { monitor } = require('./installer-monitor.cjs');
    const { execFile } = require('node:child_process');
    const run = require('node:util').promisify(execFile);
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'monitor-'));
    t.after(() => fs.rm(dir, { recursive: true, force: true }));
    await fs.writeFile(
      path.join(dir, 'helper.py'),
      'import time\nwith open("/proc/self/comm","w") as f: f.write("services.exe")\ntime.sleep(30)\n'
    );
    const { stderr, stdout } = await run(
      '/usr/bin/firejail',
      [
        '--noprofile',
        '--net=none',
        '--deterministic-exit-code',
        '/bin/bash',
        '-p',
        '-c',
        monitor.replace('>= 20', '>= 2'),
        'wine-installer',
        '/bin/bash',
        '-c',
        '/usr/bin/python3 -I helper.py & (sleep 4; echo worker-done) & exit 0',
      ],
      { cwd: dir, timeout: 14000 }
    );
    assert.match(stdout, /worker-done/);
    assert.match(stderr, /waiting .*sleep[^]*helpers services.exe[^]*SIGTERM services.exe/);
  }
);
