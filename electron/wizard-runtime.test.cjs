const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { discoverRuntimes, createGameDirectory } = require('./wizard-runtime.cjs');
test('creates only a new directory and preserves existing folders', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wizard-'));
  try {
    const result = await createGameDirectory(root, 'Gra Wine');
    assert.equal(result, path.join(root, 'Gra Wine'));
    await assert.rejects(createGameDirectory(root, 'Gra Wine'));
    await assert.rejects(createGameDirectory(root, '../inne'));
    await assert.rejects(createGameDirectory(root, ' .. '));
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});
test('finds executable local Wine and external Proton runtimes', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'runtimes-'));
  try {
    const home = path.join(root, 'home');
    const games = path.join(root, 'games');
    const wine = path.join(games, 'Gra', 'wine-11.23', 'bin');
    const proton = path.join(games, 'Gra', 'GE-Proton11');
    await fs.mkdir(wine, { recursive: true });
    await fs.mkdir(proton, { recursive: true });
    await fs.writeFile(path.join(wine, 'wine'), 'test', { mode: 0o755 });
    await fs.writeFile(path.join(proton, 'proton'), 'test', { mode: 0o755 });
    const choices = await discoverRuntimes({ home, gameRoot: games });
    assert.equal(
      choices.some((x) => x.path.startsWith(games)),
      false
    );
    const items = await discoverRuntimes({ home, gameRoot: games, includeLegacy: true });
    assert.ok(items.some((x) => x.kind === 'wine' && x.path.startsWith(games)));
    assert.ok(items.some((x) => x.kind === 'proton' && x.path.startsWith(games)));
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});
test('does not advertise compatibilitytools.d Proton hidden by Firejail HOME', async () => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'steam-runtimes-'));
  try {
    const steam = path.join(home, '.local/share/Steam');
    const proton = path.join(steam, 'compatibilitytools.d', 'GE-Proton11');
    await fs.mkdir(proton, { recursive: true });
    await fs.writeFile(path.join(proton, 'proton'), 'test', { mode: 0o755 });
    await fs.mkdir(path.join(home, '.steam'), { recursive: true });
    await fs.symlink('../.local/share/Steam', path.join(home, '.steam/steam'));
    const items = await discoverRuntimes({
      home,
      gameRoot: path.join(home, 'games'),
      toolsRoot: path.join(home, 'opt'),
    });
    assert.equal(
      items.some((x) => x.kind === 'proton'),
      false
    );
  } finally {
    await fs.rm(home, { recursive: true, force: true });
  }
});
test('does not list executable directories as Wine or Proton runtimes', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'runtime-dir-'));
  try {
    const wineDir = path.join(root, 'Wine-11', 'bin', 'wine');
    await fs.mkdir(wineDir, { recursive: true, mode: 0o755 });
    const items = await discoverRuntimes({ home: root, gameRoot: root });
    assert.equal(
      items.some((item) => item.path === wineDir),
      false
    );
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('does not advertise Proton runtimes hidden inside private HOME', async () => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'runtime-home-proton-'));
  try {
    const proton = path.join(home, '.local/share/Steam/compatibilitytools.d/GE-Proton');
    await fs.mkdir(proton, { recursive: true });
    await fs.writeFile(path.join(proton, 'proton'), 'test', { mode: 0o755 });
    const items = await discoverRuntimes({
      home,
      gameRoot: path.join(home, 'games'),
      toolsRoot: path.join(home, 'opt'),
    });
    assert.equal(
      items.some((item) => item.kind === 'proton'),
      false
    );
  } finally {
    await fs.rm(home, { recursive: true, force: true });
  }
});
test('uses the current home directory when runtime discovery receives no home option', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'runtime-default-home-'));
  try {
    await assert.doesNotReject(discoverRuntimes({ gameRoot: root }));
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('discovers external Steam libraries once and skips missing drives', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'steam library '));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const home = path.join(dir, 'home'),
    apps = path.join(home, '.local/share/Steam/steamapps');
  const tool = path.join(dir, 'Data Steam', 'steamapps/common/Proton - Experimental/proton');
  await fs.mkdir(apps, { recursive: true });
  await fs.mkdir(path.dirname(tool), { recursive: true });
  await fs.writeFile(tool, 'test', { mode: 0o755 });
  await fs.writeFile(
    path.join(apps, 'libraryfolders.vdf'),
    ['missing', 'Data Steam', 'Data Steam'].map((x) => '"path"  "' + path.join(dir, x) + '"').join('\n')
  );
  const found = await discoverRuntimes({
    home,
    gameRoot: path.join(dir, 'games'),
    toolsRoot: path.join(dir, 'opt'),
  });
  assert.deepEqual(
    found.filter((x) => x.kind === 'proton').map((x) => x.path),
    [tool]
  );
});

test('first launch creates the built-in game root only, preserving existing installs', async (t) => {
  const { resolveInstallParent } = require('./wizard-runtime.cjs');
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'wizard-clean-'));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  const base = path.join(home, 'Games', 'Wine');
  const dest = path.join(base, 'Demo');
  assert.equal(await resolveInstallParent(dest, home), base);
  await createGameDirectory(base, 'Demo');
  assert.equal(await resolveInstallParent(dest, home), base);
  await assert.rejects(createGameDirectory(base, 'Demo'), { code: 'EEXIST' });
  const custom = path.join(home, 'offline-drive');
  await assert.rejects(resolveInstallParent(path.join(custom, 'Demo'), home), { code: 'ENOENT' });
  await assert.rejects(fs.stat(custom), { code: 'ENOENT' });
});
test('hidden WineHQ cannot be selected, externally stored WineHQ stays available', async (t) => {
  const tmp = await fs.mkdtemp('/tmp/wgm-winehq-');
  t.after(() => fs.rm(tmp, { recursive: true, force: true }));
  const home = path.join(tmp, 'home');
  for (const base of [home, tmp]) {
    const gameRoot = path.join(base, 'games'),
      bin = path.join(gameRoot, '.runtimes/wine-stable-10/bin');
    await fs.mkdir(bin, { recursive: true });
    await fs.writeFile(bin + '/wine', '', { mode: 0o755 });
    assert.equal(
      (await discoverRuntimes({ home, gameRoot })).some((r) => r.path === bin + '/wine'),
      base !== home
    );
  }
});
