const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { detectGameVersion } = require('./game-version.cjs');
test('reads Timberborn game version without confusing engine or save versions', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'game-version-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const data = path.join(dir, 'Timberborn_Data', 'StreamingAssets');
  await fs.mkdir(data, { recursive: true });
  await fs.writeFile(
    path.join(data, 'VersionNumbers.json'),
    JSON.stringify({ CurrentVersion: '1.0.12.3', HardCapSaveVersion: '0.7.6.0' })
  );
  assert.equal((await detectGameVersion(path.join(dir, 'Timberborn.exe'))).version, '1.0.12.3');
  assert.equal(await detectGameVersion(path.join(dir, 'Other.exe')), null);
  await fs.writeFile(path.join(data, 'VersionNumbers.json'), '{bad');
  assert.equal(await detectGameVersion(path.join(dir, 'Timberborn.exe')), null);
});

test('Dave reads the logged Steam build under Wine and Proton, ignoring engine and beta versions', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dave-version-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  for (const proton of [false, true]) {
    const game = proton ? { runtimeKind: 'proton', protonCompatDataPath: dir } : { winePrefix: dir };
    const file = path.join(
      dir,
      proton ? 'pfx' : '',
      'drive_c/users',
      proton ? 'steamuser' : os.userInfo().username,
      'AppData/LocalLow/nexon/DAVE THE DIVER/Player.log'
    );
    await fs.mkdir(path.dirname(file), { recursive: true });
    const detect = () => detectGameVersion('DaveTheDiver.exe', game);
    assert.equal(await detect(), null);
    await fs.writeFile(file, 'Engine 6000.0.1\nBuild Version : v1.0.6.2018.steam.beta\n');
    assert.equal(await detect(), null);
    await fs.writeFile(file, 'Build Version : v1.0.6.2018.steam\r\n');
    assert.equal((await detect()).version, '1.0.6.2018');
  }
});

const { detectLibraryVersion } = require('./game-version.cjs');
test('imported game launchers are read without executing them and only inside the scripts directory', async (t) => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'game scripts '));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  const bin = path.join(home, '.local/bin'),
    root = path.join(home, 'Demo');
  await fs.mkdir(bin, { recursive: true });
  const script = path.join(bin, 'start');
  const data = path.join(root, 'game/Disciples_Domination_Data/StreamingAssets');
  await fs.mkdir(data, { recursive: true });
  const version = path.join(data, 'version.txt');
  await fs.writeFile(version, '0.9.0\n');
  await fs.writeFile(path.join(root, 'game/Disciples_Domination.exe'), 'test');
  await fs.writeFile(
    script,
    `game_home="${root}"
exec firejail --private="$game_home" bash -c '
cd "$HOME/game"
exec wine ./Disciples_Domination.exe "$@"
'`
  );
  assert.equal((await detectLibraryVersion({ launchScript: script }, home)).version, '0.9.0');
  await fs.writeFile(version, '0.9.0 beta');
  assert.equal(await detectLibraryVersion({ launchScript: script }, home), null);
  await fs.writeFile(version, '0.9.0');
  const outside = path.join(home, 'other');
  await fs.rename(script, outside);
  await fs.symlink(outside, script);
  assert.equal(await detectLibraryVersion({ launchScript: script }, home), null);
});
test('Manor Lords reads release metadata instead of directory names', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'Manor-0.0.1-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const exe = path.join(root, 'Binaries/Win64/ManorLords-Win64-Shipping.exe');
  assert.equal(await detectGameVersion(exe), null);
  await fs.mkdir(path.join(root, 'Content/Movies'), { recursive: true });
  await fs.writeFile(path.join(root, 'Content/Movies/Version.txt'), '0.8.117');
  assert.equal((await detectGameVersion(exe)).version, '0.8.117');
});
test('Endless Legend 2 takes its project version from the active prefix log', async (t) => {
  const winePrefix = await fs.mkdtemp(path.join(os.tmpdir(), 'endless-'));
  t.after(() => fs.rm(winePrefix, { recursive: true, force: true }));
  const log = path.join(
    winePrefix,
    'drive_c/users',
    os.userInfo().username,
    'AppData/LocalLow/Amplitude Studios/Endless Legend 2/Player.log'
  );
  await fs.mkdir(path.dirname(log), { recursive: true });
  await fs.writeFile(
    log,
    'Initialize engine version: 6000.3.18f1\n[Application] Project: Endless Legend 2 1.0.232+80b69dc7c4 (Update0)\r\n'
  );
  assert.equal((await detectGameVersion('Endless Legend 2.exe', { winePrefix })).version, '1.0.232');
});

test('product metadata requires a matching title, exact release format and consistent languages', () => {
  const { productVersion } = require('./product-version.cjs');
  const bg = ["Baldur's Gate 3", '4.1.1.7398727'];
  assert.equal(productVersion('bg3_dx11.exe', [['', bg[1]], bg]).version, bg[1]);
  assert.equal(productVersion('aoe2de_s.exe', [['AoE2 DE', '101.101.32708.0']]).version, '101.101.32708.0');
  for (const entries of [
    [],
    [bg, [bg[0], '4.1.1.1234567']],
    [['Other', bg[1]]],
    [[bg[0], '1.0.0.0']],
    [[bg[0], bg[1] + '-beta']],
  ])
    assert.equal(productVersion('bg3.exe', entries), null);
  assert.equal(productVersion('elliot.exe', [bg]), null);
});

test('Dawn of War IV requires matching release metadata and game log, not the engine build', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dawn-version-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const exe = path.join(root, 'DawnOfWar4/DawnOfWar4.exe');
  const log = path.join(root, 'drive_c/users/steamuser/AppData/LocalLow/KingArt GmbH/DawnOfWar4/Player.log');
  const game = { runtimeKind: 'proton', protonCompatDataPath: root };
  const file = path.join(root, 'pfx', path.relative(root, log));
  await fs.mkdir(path.dirname(file), { recursive: true });
  const build = '6938.118397.2026-11-27T16-58-05';
  const read = () => detectGameVersion(exe, game);
  for (const branch of ['2026_11_delivery_beta', '2026_11_delivery_release']) {
    await fs.writeFile(
      file,
      'Initialize engine version: 6000.3.23f1\n' +
        ' '.repeat(800000) +
        'Initialization complete; Game Version: 1.0.2+' +
        build +
        '; Game Branch: ' +
        branch +
        '\r\n'
    );
    await fs.writeFile(path.join(root, 'version.txt'), build + '\r\n' + branch + '\r\n');
    assert.equal((await read())?.version, branch.endsWith('beta') ? undefined : '1.0.2');
  }
  await fs.writeFile(path.join(root, 'version.txt'), 'other build\n2026_11_delivery_release');
  assert.equal(await read(), null);
});

test('Frostpunk 2 reads the release number from either EXE and rejects unrelated or conflicting metadata', () => {
  const { productVersion } = require('./product-version.cjs');
  const value = 'Frostpunk2-Hotfix-CL-636049-1.6.0_day0_RC4';
  for (const [exe, title] of [
    ['frostpunk2.exe', 'BootstrapPackagedGame'],
    ['frostpunk2-win64-shipping.exe', 'Frostpunk 2'],
  ]) {
    assert.deepEqual(productVersion(exe, [[title, value]]), {
      version: '1.6.0',
      source: 'EXE · ProductVersion',
    });
    assert.equal(productVersion(exe, [[title, '5.4.4.0']]), null);
    assert.equal(productVersion(exe, [['Other', value]]), null);
    assert.equal(
      productVersion(exe, [
        [title, value],
        [title, value.replace('1.6.0', '1.6.1')],
      ]),
      null
    );
    assert.equal(productVersion(exe, []), null);
  }
});

test('Rayman uses matching fixed versions when strings are empty, Square Enix requires matching shipping data', () => {
  const { productVersion } = require('./product-version.cjs');
  for (const [exe, title, text, fixed] of [
    ['raymanlegendsretold.exe', 'RaymanLegendsRetold', '', '1.1.0.0'],
    ['elliot-win64-shipping.exe', 'The Adventures of Elliot_The Millennium Tales', '1.2.0.0', '1.2.0.0'],
    ['ffrs-win64-shipping.exe', 'FINAL FANTASY RESONANCE', '1.0.0.0', '1.0.0.0'],
  ]) {
    assert.equal(productVersion(exe, [[title, text, fixed, fixed]]).version, fixed);
    assert.equal(productVersion(exe, [[title, text, fixed, '5.3.0.0']]), null);
    assert.equal(productVersion(exe, [['Other', text, fixed, fixed]]), null);
    assert.equal(productVersion(exe, [[title, '1.0.0.0 beta', fixed, fixed]]), null);
  }
});

test('unchanged executable versions survive restart, while replacing a file forces a new read', async (t) => {
  const root = await fs.mkdtemp('/tmp/wr-versions-');
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const game = { executable: path.join(root, 'bg3.exe') };
  const dir = path.join(root, 'results');
  const cache = () => require('./lookup-cache.cjs').lookupCache(dir);
  const reader = t.mock.method(require('./product-version.cjs'), 'readProduct', async (file) => ({
    version: await fs.readFile(file, 'utf8'),
    source: 'EXE · ProductVersion',
  }));
  const detect = () => detectLibraryVersion(game, root, cache());
  await fs.writeFile(game.executable, '4.1.1.0000001');
  assert.equal((await detect()).version, '4.1.1.0000001');
  assert.equal((await detect()).version, '4.1.1.0000001');
  assert.equal(reader.mock.callCount(), 1);
  const other = path.join(root, 'update.exe');
  await fs.writeFile(other, '4.1.1.0000002');
  await fs.rename(other, game.executable);
  assert.equal((await detect()).version, '4.1.1.0000002');
  assert.equal(reader.mock.callCount(), 2);
  await fs.unlink(game.executable);
  assert.equal(await detect(), null);
  assert.equal(reader.mock.callCount(), 2);
});

test('catalog versions use one trusted library snapshot per batch and preserve order on missing files', async (t) => {
  const { detectVersions } = require('./game-version.cjs');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'winerift-version-batch-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const meta = path.join(dir, 'Timberborn_Data', 'StreamingAssets');
  await fs.mkdir(meta, { recursive: true });
  await fs.writeFile(path.join(meta, 'VersionNumbers.json'), JSON.stringify({ CurrentVersion: '1.0.10' }));
  const games = [
    { id: 'local', executable: path.join(dir, 'Timberborn.exe') },
    { id: 'other', executable: path.join(dir, 'absent.exe') },
  ];
  let reads = 0;
  const detect = (ids) =>
    detectVersions(
      ids,
      async () => {
        reads++;
        return { games };
      },
      dir
    );
  for (const ids of [
    null,
    ['local', 'local'],
    [''],
    [123],
    ['a'.repeat(201)],
    Array.from({ length: 17 }, (_, i) => 'id' + i),
  ])
    await assert.rejects(detect(ids), /Invalid version request/);
  assert.deepEqual(await detect([]), []);
  assert.equal(reads, 0);
  assert.deepEqual(await detect(['unknown', 'local', 'other']), [null, '1.0.10', null]);
  assert.equal(reads, 1);
  await fs.rm(path.join(meta, 'VersionNumbers.json'));
  assert.deepEqual(await detect(['local']), [null]);
  assert.equal(reads, 2);
});
