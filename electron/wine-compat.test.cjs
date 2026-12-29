const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const pe = require('../scripts/pe-fixture.cjs');
const { prepareWineCompatibility, shaderFailure } = require('./wine-compat.cjs');
const { recordExit, diagnose, analyze, signature } = require('./launch-diagnosis.cjs');
const { lastLaunch } = require('./playtime.cjs');

async function fixture(t) {
  const dir = await fs.mkdtemp('/tmp/wr-compiler-');
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const installDir = path.join(dir, 'game');
  const executable = path.join(installDir, 'braid.exe');
  await fs.mkdir(installDir);
  await fs.writeFile(executable, pe(false, 32));
  const game = {
    store: { store: 'gog', key: '1461061433' },
    wizardManaged: true,
    runtimeKind: 'wine',
    firejail: { enabled: true, privateDir: dir },
    winePrefix: path.join(dir, 'prefix'),
    installDir,
    executable,
  };
  return { dir, game };
}

test('automatic Wine compatibility is restricted to the managed 32-bit GOG executable', async (t) => {
  const { dir, game } = await fixture(t);
  for (const patch of [
    { store: undefined },
    { store: { store: 'gog', key: '123' } },
    { store: { ...game.store, store: 'epic' } },
    { launchScript: 'custom' },
    { runtimeKind: 'proton' },
    { wizardManaged: false },
    { firejail: { enabled: false } },
    { winePrefix: dir },
    { installDir: dir },
    { executable: path.join(dir, 'braid.exe') },
  ])
    assert.equal(await prepareWineCompatibility({ ...game, ...patch }, {}, dir), undefined);
  await fs.writeFile(game.executable, pe(false, 64));
  assert.equal(await prepareWineCompatibility(game, {}, dir), undefined);
  await fs.rename(game.executable, path.join(dir, 'other.exe'));
  await fs.symlink(path.join(dir, 'other.exe'), game.executable);
  assert.equal(await prepareWineCompatibility(game, {}, dir), undefined);
});

test('Braid uses native 16:9 pixels for desktop and the virtual display for streams, respecting user options', async (t) => {
  const { dir, game } = await fixture(t);
  const qhd = { width: 2560, height: 1440 };
  const mode = async (display, args = ['-language', 'english'], stream = false) =>
    (await prepareWineCompatibility({ ...game, args }, {}, dir, stream, () => display)).resolution;
  assert.deepEqual(await mode({ size: qhd }), qhd);
  assert.deepEqual(await mode({ size: { width: 1280, height: 720 }, scaleFactor: 2 }), qhd);
  assert.deepEqual(await mode({ size: qhd }, [], true), { width: 1920, height: 1080 });
  assert.equal(await mode(undefined), undefined);
  assert.equal(await mode({ size: { width: 3440, height: 1440 } }), undefined);
  assert.equal(await mode({ size: { width: 0, height: 0 } }), undefined);
  for (const flag of ['-width', '-HEIGHT', '-width=1920', '-windowed', '-half']) {
    assert.equal(await mode({ size: qhd }, [flag]), undefined);
    assert.equal(await mode({ size: qhd }, [flag], true), undefined);
  }
});

test('invalid redistributable, an existing DLL and explicit overrides are left alone', async (t) => {
  const { dir, game } = await fixture(t);
  t.mock.method(global, 'fetch', () => assert.fail('must work offline'));
  const cab = path.join(
    dir,
    '.steam/steam/steamapps/common/Steamworks Shared/_CommonRedist/DirectX/Jun2010/Jun2010_D3DCompiler_43_x86.cab'
  );
  await fs.mkdir(path.dirname(cab), { recursive: true });
  await fs.writeFile(cab, Buffer.alloc(931471));
  const env = { WINEDLLOVERRIDES: 'dxgi=n,b' };
  const run = async () => {
    const initial = { ...env };
    assert.equal((await prepareWineCompatibility(game, env, dir)).native, false);
    assert.deepEqual(env, initial);
  };
  await run();
  assert.deepEqual(await fs.readdir(game.installDir), ['braid.exe']);
  const dll = path.join(game.installDir, 'D3DCompiler_43.DLL');
  await fs.writeFile(dll, 'existing');
  await run();
  assert.equal(await fs.readFile(dll, 'utf8'), 'existing');
  await fs.unlink(dll);
  await fs.symlink(cab, dll);
  await run();
  assert.equal(await fs.readlink(dll), cab);
  env.WINEDLLOVERRIDES = 'dxgi=n,b;d3dx9_43,*d3dcompiler_43.dll=b';
  await run();
});

test('a fresh terminal shader error survives exit code 0 and is excluded from recent activity', async (t) => {
  const { dir, game } = await fixture(t);
  const { log } = await prepareWineCompatibility(game, {}, dir);
  await fs.mkdir(path.dirname(log), { recursive: true });
  const startedAt = Date.now() - 2000;
  const error = 'E5017: not yet implemented: fx_2_0\r\nFailed shader setup.\r\nExiting the game.\r\n';
  assert.equal(await shaderFailure(log, startedAt), false);
  await fs.writeFile(log, 'x'.repeat(95000) + error);
  assert.equal(await shaderFailure(log, startedAt), true);
  assert.equal(await shaderFailure(log, Date.now() + 5000), false);
  const file = path.join(dir, 'launch.log');
  await fs.writeFile(file, 'normal Wine exit');
  const session = { logFile: file, startedAt, exitCode: 0, launchSignature: signature(game) };
  await recordExit({ ...session, compilerFailure: true }, 5);
  const report = await diagnose(game, file);
  assert.equal(report.items[0].key, 'd3dcompiler_43');
  assert.equal(report.canInstall, true);
  assert.equal(await lastLaunch(game, file), 0);
  await fs.appendFile(log, 'Init result: 1\n');
  assert.equal(await shaderFailure(log, startedAt), false);
  await recordExit(session, 5);
  assert.equal((await diagnose(game, file)).state, 'clear');
  await fs.unlink(log);
  await fs.symlink(file, log);
  await fs.writeFile(file, error);
  assert.equal(await shaderFailure(log, startedAt), false);
  const keys = (text, installed = []) => analyze({ text, installed }).map((i) => i.key);
  assert.deepEqual(keys(error), ['d3dcompiler_43']);
  assert.deepEqual(keys(error, ['d3dcompiler_43']), []);
  assert.deepEqual(
    keys('err:module:import_dll Library D3DCompiler_43.dll (which is needed by Game.exe) not found'),
    ['d3dcompiler_43']
  );
  assert.deepEqual(keys('E5017: fx_2_0\nFailed shader setup.'), []);
  assert.deepEqual(keys('Failed shader setup.\nExiting the game.'), []);
});
