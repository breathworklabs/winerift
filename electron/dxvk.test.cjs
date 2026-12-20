const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { PassThrough } = require('node:stream');
const { EventEmitter } = require('node:events');
const { inspectDxvk, installDxvk, restoreDxvk, mergeOverrides } = require('./dxvk.cjs');

const preparePackage = (_, task) => task({ root: '/tmp/cache', verb: '/tmp/cache/dxvk.verb' });
async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dxvk-fixture-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const gameDir = path.join(root, 'game');
  const prefix = path.join(gameDir, 'prefix');
  const sys = path.join(prefix, 'drive_c/windows/system32');
  const wow = path.join(prefix, 'drive_c/windows/syswow64');
  const wine = path.join(root, 'wine'),
    firejail = path.join(root, 'firejail'),
    winetricks = path.join(root, 'winetricks');
  await Promise.all([
    fs.mkdir(sys, { recursive: true }),
    fs.mkdir(wow, { recursive: true }),
    fs.mkdir(path.join(root, 'bin'), { recursive: true }),
  ]);
  await fs.writeFile(
    path.join(prefix, 'user.reg'),
    'WINE REGISTRY Version 2\n\n[HKEY_CURRENT_USER\\Software\\Wine\\DllOverrides]\n"foo"="bar"\n\n[HKEY_CURRENT_USER\\Software\\Wine\\X]\n"unrelated"="still-here"\n'
  );
  for (const file of [wine, firejail, winetricks]) await fs.writeFile(file, '#!/bin/sh\n', { mode: 0o755 });
  const game = {
    id: 'fixture',
    name: 'Fixture',
    wizardManaged: true,
    runtimeKind: 'wine',
    wineBinary: wine,
    winePrefix: prefix,
    executable: path.join(gameDir, 'game.exe'),
    installDir: gameDir,
    firejail: { enabled: true, privateDir: gameDir, network: false },
  };
  return { root, gameDir, prefix, sys, wow, wine, firejail, winetricks, game };
}
function fakeSpawn(onRun) {
  return (command, args, options) => {
    const child = new EventEmitter();
    child.pid = process.pid;
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    process.nextTick(async () => {
      try {
        await onRun(command, args, options);
        child.emit('close', 0, null);
      } catch (error) {
        child.emit('close', 1, null);
        child.stderr.write(error.message);
      }
    });
    return child;
  };
}
function installFiles(f) {
  for (const dir of [f.sys, f.wow])
    for (const name of ['d3d8', 'd3d9', 'd3d10core', 'd3d11', 'dxgi'])
      require('node:fs').writeFileSync(path.join(dir, name + '.dll'), 'MZ DXVK v3.2.1 native implementation');
  const reg = path.join(f.prefix, 'user.reg');
  const fsSync = require('node:fs');
  const overrides = ['d3d8', 'd3d9', 'd3d10core', 'd3d11', 'dxgi']
    .map((name) => '"*' + name + '"="native"')
    .join('\n');
  fsSync.writeFileSync(
    reg,
    fsSync.readFileSync(reg, 'utf8').replace(/DllOverrides\]\n/, 'DllOverrides]\n' + overrides + '\n')
  );
}

test('eligibility rejects Proton, legacy games and missing Firejail isolation', async (t) => {
  const f = await fixture(t);
  assert.deepEqual(await inspectDxvk({ ...f.game, runtimeKind: 'proton' }), {
    detected: false,
    canInstall: false,
    backup: false,
  });
  assert.deepEqual(await inspectDxvk({ ...f.game, wizardManaged: false }), {
    detected: false,
    canInstall: false,
    backup: false,
  });
  assert.deepEqual(await inspectDxvk({ ...f.game, firejail: { enabled: false } }), {
    detected: false,
    canInstall: false,
    backup: false,
  });
});

test('installer runs winetricks in private game directory and detects DXVK', async (t) => {
  const f = await fixture(t);
  const before = await inspectDxvk(f.game, { firejailPath: f.firejail, winetricksPath: f.winetricks });
  assert.equal(before.canInstall, true);
  const result = await installDxvk(f.game, {
    preparePackage,
    firejailPath: f.firejail,
    winetricksPath: f.winetricks,
    spawnProcess: fakeSpawn(async (command, args, options) => {
      assert.equal(command, f.firejail);
      assert.ok(args.includes('--private=' + f.gameDir));
      assert.ok(args.includes('--env=WINE=' + f.wine));
      assert.ok(args.includes(f.winetricks));
      assert.ok(args.includes('--net=none'));
      assert.equal(options.shell, false);
      installFiles(f);
    }),
  });
  assert.equal(result.detected, true);
  assert.equal(result.canInstall, false);
  assert.equal(result.backup, true);
  assert.equal(
    (await inspectDxvk(f.game, { firejailPath: f.firejail, winetricksPath: f.winetricks })).detected,
    true
  );
});

test('rollback restores only DXVK files and overrides, preserving later registry edits', async (t) => {
  const f = await fixture(t);
  await fs.writeFile(path.join(f.sys, 'dxgi.dll'), 'original dxgi');
  await fs.writeFile(
    path.join(f.prefix, 'user.reg'),
    'WINE REGISTRY Version 2\n\n[HKEY_CURRENT_USER\\Software\\Wine\\DllOverrides]\n"*dxgi"="builtin"\n"foo"="bar"\n\n[HKEY_CURRENT_USER\\Software\\Wine\\X]\n"unrelated"="before"\n'
  );
  await installDxvk(f.game, {
    preparePackage,
    firejailPath: f.firejail,
    winetricksPath: f.winetricks,
    spawnProcess: fakeSpawn(async () => installFiles(f)),
  });
  const registry = path.join(f.prefix, 'user.reg');
  await fs.appendFile(registry, '"new-setting"="keep"\n');
  await restoreDxvk(f.game);
  assert.equal(await fs.readFile(path.join(f.sys, 'dxgi.dll'), 'utf8'), 'original dxgi');
  assert.equal(
    await fs.stat(path.join(f.sys, 'd3d11.dll')).then(
      () => true,
      () => false
    ),
    false
  );
  const restored = await fs.readFile(registry, 'utf8');
  assert.match(restored, /"\*dxgi"="builtin"/);
  assert.match(restored, /"foo"="bar"/);
  assert.match(restored, /"new-setting"="keep"/);
  assert.match(restored, /"unrelated"="before"/);
  assert.doesNotMatch(restored, /"\*d3d11"="native"/);
});

test('failed winetricks restores backed-up prefix files automatically', async (t) => {
  const f = await fixture(t);
  const original = path.join(f.sys, 'd3d11.dll');
  await fs.writeFile(original, 'original d3d11');
  await assert.rejects(
    installDxvk(f.game, {
      preparePackage,
      firejailPath: f.firejail,
      winetricksPath: f.winetricks,
      spawnProcess: fakeSpawn(async () => {
        await fs.writeFile(original, 'partial dxvk');
        throw Error('installer failure');
      }),
    }),
    /Winetricks zakończył/
  );
  assert.equal(await fs.readFile(original, 'utf8'), 'original d3d11');
  assert.equal(
    await fs.stat(path.join(f.gameDir, '.dxvk-backup')).then(
      () => true,
      () => false
    ),
    false
  );
});

test('registry restoration edits just DXVK values', () => {
  const current =
    'WINE REGISTRY Version 2\n\n[HKEY_CURRENT_USER\\Software\\Wine\\DllOverrides]\n"foo"="new"\n"*d3d11"="native"\n\n[HKEY_CURRENT_USER\\Software\\Wine\\X]\n"x"="y"\n';
  const prior =
    'WINE REGISTRY Version 2\n\n[HKEY_CURRENT_USER\\Software\\Wine\\DllOverrides]\n"foo"="old"\n"*d3d11"="builtin"\n\n';
  const merged = mergeOverrides(current, prior);
  assert.match(merged, /"foo"="new"/);
  assert.match(merged, /"\*d3d11"="builtin"/);
  assert.match(merged, /"x"="y"/);
});

test('Wine timestamped registry sections and NUL-separated version strings are detected', async (t) => {
  const f = await fixture(t);
  await fs.writeFile(
    path.join(f.prefix, 'user.reg'),
    '[Software\\\\Wine\\\\DllOverrides] 1234\n#time=abc\n"*d3d11"="native"\n"*dxgi"="native"\n'
  );
  for (const name of ['dxgi', 'd3d11'])
    await fs.writeFile(path.join(f.sys, name + '.dll'), 'MZ DXVK: \x003.2.1\0');
  const result = await inspectDxvk(f.game);
  assert.equal(result.detected, true);
  assert.equal(result.version, '3.2.1');
  assert.equal(result.canInstall, false);
});

test('a corrupted backup aborts restore before any change to installed DLLs', async (t) => {
  const f = await fixture(t);
  await fs.writeFile(path.join(f.wow, 'dxgi.dll'), 'old');
  await installDxvk(f.game, {
    preparePackage,
    firejailPath: f.firejail,
    winetricksPath: f.winetricks,
    spawnProcess: fakeSpawn(() => installFiles(f)),
  });
  await fs.writeFile(path.join(f.gameDir, '.dxvk-backup', 'drive_c/windows/syswow64/dxgi.dll'), 'changed');
  await assert.rejects(restoreDxvk(f.game), /uszkodzony/);
  assert.match(await fs.readFile(path.join(f.sys, 'd3d11.dll'), 'utf8'), /DXVK/);
});

test('unverified DXVK packages are not used and offline mode never fetches', async (t) => {
  const f = await fixture(t);
  const { loadArchive } = require('./dxvk-package.cjs');
  let attempts = 0;
  const fetchPackage = async () => {
    attempts++;
    return new Response('invalid');
  };
  await assert.rejects(loadArchive({ home: f.root, allowNetwork: false, fetchPackage }), /zweryfikowanej/);
  assert.equal(attempts, 0);
  await assert.rejects(loadArchive({ home: f.root, allowNetwork: true, fetchPackage }), /SHA-256/);
  assert.equal(attempts, 1);
});

test('DXVK release lookup validates stable asset URL, checksum and numeric versions', async () => {
  const { latest, newer } = require('./dxvk-package.cjs');
  const asset = {
    name: 'dxvk-3.10.tar.gz',
    browser_download_url: 'https://github.com/doitsujin/dxvk/releases/download/v3.10/dxvk-3.10.tar.gz',
    digest: 'sha256:' + 'a'.repeat(64),
  };
  const check = (props) =>
    latest(async () => ({ ok: true, json: async () => ({ tag_name: 'v3.10', assets: [asset], ...props }) }));
  assert.equal((await check()).version, '3.10');
  assert.ok(newer('3.10', '3.9.9'));
  assert.ok(!newer('3.10', '3.10.0'));
  await assert.rejects(check({ prerelease: true }));
  await assert.rejects(check({ assets: [{ ...asset, digest: null }] }));
  await assert.rejects(check({ assets: [{ ...asset, browser_download_url: 'https://example.org' }] }));
});
test('DXVK updates preserve installation backup, unwind in order and reject downgrades', async (t) => {
  const f = await fixture(t);
  const tools = { preparePackage, firejailPath: f.firejail, winetricksPath: f.winetricks };
  await installDxvk(f.game, { ...tools, spawnProcess: fakeSpawn(() => installFiles(f)) });
  const update = (version, actual = version) =>
    installDxvk(f.game, {
      ...tools,
      release: { version },
      spawnProcess: fakeSpawn(async (_, args) => {
        assert.ok(args.includes('--force'));
        for (const file of ['dxgi.dll', 'd3d11.dll'])
          await fs.writeFile(path.join(f.sys, file), 'DXVK: \0' + actual + '\0');
      }),
    });
  await assert.rejects(update('3.2'));
  await assert.rejects(update('3.3', '3.2.1'));
  assert.equal((await inspectDxvk(f.game)).level, 0);
  assert.equal((await update('3.3')).level, 1);
  assert.equal((await update('3.3.1')).level, 2);
  assert.equal((await restoreDxvk(f.game)).version, '3.3');
  assert.equal((await restoreDxvk(f.game)).version, '3.2.1');
  assert.equal((await restoreDxvk(f.game)).detected, false);
});

test('Proton and mixed Wine libraries block updates before package preparation', async (t) => {
  const f = await fixture(t);
  installFiles(f);
  await fs.writeFile(path.join(f.sys, 'dxgi.dll'), 'DXVK: 3.1');
  for (const runtimeKind of ['wine', 'proton']) {
    await assert.rejects(
      installDxvk(
        { ...f.game, runtimeKind },
        {
          release: { version: '3.3' },
          firejailPath: f.firejail,
          winetricksPath: f.winetricks,
          preparePackage: () => assert.fail('package should not be requested'),
        }
      ),
      /wydania DXVK/
    );
  }
});

test('DXVK download reports transferred bytes and verifies the complete archive', async (t) => {
  const { loadArchive } = require('./dxvk-package.cjs');
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'dxvk-progress-'));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  const data = Buffer.from('fixture');
  const digest = require('node:crypto').createHash('sha256').update(data).digest('hex');
  const events = [];
  const result = await loadArchive({
    home,
    allowNetwork: true,
    release: { version: '3.2', digest },
    fetchPackage: async () => new Response(data, { headers: { 'content-length': String(data.length) } }),
    progress: (...event) => events.push(event),
  });
  assert.deepEqual(result, data);
  assert.deepEqual(events, [['cache'], ['download', 0], ['download', 7, 7], ['verify']]);
});
