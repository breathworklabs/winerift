const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { inspectGame } = require('./game-preflight.cjs');

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'game-preflight-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const gameDir = path.join(root, 'game');
  const prefix = path.join(gameDir, 'prefix');
  const executable = path.join(gameDir, 'game.exe');
  const wine = path.join(root, 'wine');
  const firejail = path.join(root, 'firejail');
  await fs.mkdir(prefix, { recursive: true });
  await fs.writeFile(executable, 'fixture');
  await fs.writeFile(wine, 'fixture', { mode: 0o755 });
  await fs.writeFile(firejail, 'fixture', { mode: 0o755 });
  return { root, gameDir, prefix, executable, wine, firejail };
}

test('checks wizard-managed Wine setup without executing binaries', async (t) => {
  const f = await fixture(t);
  const result = await inspectGame(
    {
      wizardManaged: true,
      runtimeKind: 'wine',
      executable: f.executable,
      workingDir: f.gameDir,
      wineBinary: f.wine,
      winePrefix: f.prefix,
      firejail: { enabled: true, privateDir: f.gameDir },
    },
    { home: f.root, firejailPath: f.firejail }
  );
  assert.deepEqual(
    result.map((item) => item.key),
    ['exe', 'cwd', 'wine', 'private', 'prefix', 'firejail']
  );
  assert.ok(result.every((item) => item.ok));
});

test('recognizes legacy wizard Wine entries without runtimeKind', async (t) => {
  const f = await fixture(t);
  const result = await inspectGame(
    {
      wizardManaged: true,
      executable: f.executable,
      wineBinary: f.wine,
      winePrefix: f.prefix,
      firejail: { enabled: true, privateDir: f.gameDir },
    },
    { home: f.root, firejailPath: f.firejail }
  );
  assert.equal(result.find((item) => item.key === 'wine').ok, true);
  assert.equal(result.find((item) => item.key === 'prefix').ok, true);
});

test('validates Proton compatdata and client directories', async (t) => {
  const f = await fixture(t);
  const proton = path.join(f.root, 'proton');
  const compat = path.join(f.gameDir, 'proton-prefix');
  const client = path.join(f.gameDir, 'proton-client');
  await fs.writeFile(proton, 'fixture', { mode: 0o755 });
  await fs.mkdir(compat);
  await fs.mkdir(client);
  const result = await inspectGame(
    {
      wizardManaged: true,
      runtimeKind: 'proton',
      executable: f.executable,
      workingDir: f.gameDir,
      protonPath: proton,
      protonCompatDataPath: compat,
      firejail: { enabled: true, privateDir: f.gameDir },
    },
    { home: f.root, firejailPath: f.firejail }
  );
  assert.ok(result.every((item) => item.ok));
  assert.deepEqual(
    result.map((item) => item.key),
    ['exe', 'cwd', 'proton', 'private', 'prefix', 'client', 'firejail']
  );
});

test('flags missing files and a prefix outside the private game directory', async (t) => {
  const f = await fixture(t);
  const outside = path.join(f.root, 'outside-prefix');
  await fs.mkdir(outside);
  const result = await inspectGame(
    {
      wizardManaged: true,
      runtimeKind: 'wine',
      executable: path.join(f.root, 'missing.exe'),
      workingDir: f.gameDir,
      wineBinary: path.join(f.root, 'missing-wine'),
      winePrefix: outside,
      firejail: { enabled: true, privateDir: f.gameDir },
    },
    { home: f.root, firejailPath: path.join(f.root, 'missing-firejail') }
  );
  assert.equal(result.find((item) => item.key === 'exe').ok, false);
  assert.equal(result.find((item) => item.key === 'wine').ok, false);
  assert.equal(result.find((item) => item.key === 'prefix').ok, false);
  assert.equal(result.find((item) => item.key === 'firejail').ok, false);
});

test('skips legacy script games and non-wizard entries', async () => {
  assert.deepEqual(await inspectGame({ launchScript: '/games/run', wizardManaged: true }), []);
  assert.deepEqual(await inspectGame({ executable: '/games/game.exe' }), []);
});

test('checks only the configured launch requirements when Wine isolation is disabled', async (t) => {
  const f = await fixture(t);
  const checks = await inspectGame(
    {
      wizardManaged: true,
      executable: f.executable,
      wineBinary: f.wine,
      winePrefix: f.prefix,
      firejail: { enabled: false },
    },
    { firejailPath: '/missing/firejail' }
  );
  assert.deepEqual(
    checks.map((item) => item.key),
    ['exe', 'cwd', 'wine', 'prefix']
  );
  assert.ok(checks.every((item) => item.ok));
});

test('rejects a Proton client redirected outside the private directory', async (t) => {
  const f = await fixture(t);
  const compat = path.join(f.gameDir, 'proton-prefix');
  await fs.mkdir(compat);
  await fs.symlink(f.root, path.join(f.gameDir, 'proton-client'));
  const checks = await inspectGame(
    {
      wizardManaged: true,
      executable: f.executable,
      runtimeKind: 'proton',
      protonPath: f.wine,
      protonCompatDataPath: compat,
      firejail: { enabled: true, privateDir: f.gameDir },
    },
    { firejailPath: f.firejail }
  );
  assert.deepEqual(
    checks.filter((item) => !item.ok).map((item) => item.key),
    ['client']
  );
});
