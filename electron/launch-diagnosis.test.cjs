const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { analyze, diagnose, recordExit, signature } = require('./launch-diagnosis.cjs');
const keys = (data) => analyze(data).map((i) => i.key);
const reshade = {
  installed: true,
  errors: [
    'D3D11CreateDeviceAndSwapChain failed with error code DXGI_ERROR_UNSUPPORTED.',
    '| ERROR | Failed to create empty texture resource!',
  ],
  compiled: [],
};

test('Timberborn needs both DXGI and texture failures before recommending DXVK', () => {
  const dxvk = { canInstall: true };
  assert.deepEqual(keys({ reshade, dxvk }), ['dxvk']);
  assert.deepEqual(keys({ reshade }), ['graphics']);
  for (const change of [
    { installed: false },
    { compiled: ['cas.fx'] },
    { stale: true },
    { errors: reshade.errors.slice(0, 1) },
  ])
    assert.deepEqual(keys({ reshade: { ...reshade, ...change }, dxvk }), []);
  assert.deepEqual(keys({ reshade, dxvk: { detected: true } }), []);
  assert.deepEqual(keys({ reshade: { ...reshade, errors: ['Failed to compile CAS.fx'] } }), ['shader']);
});
test('only explicit import failures trigger dependency advice with one result per package', () => {
  const text = ['MSVCP140.dll', 'VCRUNTIME140_1.dll', 'msvcr120.dll', 'd3dx9_43.dll', 'foo.dll']
    .map(
      (name) => '0024:err:module:import_dll Library ' + name + ' (which is needed by L"Demo.exe") not found'
    )
    .join('\n');
  assert.deepEqual(keys({ text }), ['vcrun2022', 'vcrun2013', 'd3dx9']);
  assert.deepEqual(keys({ text, installed: ['vcrun2022'] }), ['vcrun2013', 'd3dx9']);
  assert.deepEqual(keys({ text: 'fixme: msvcp140.dll not found\ntrace: loaded d3dx9_43.dll' }), []);
});
test('normal short sessions and nonfatal Steam messages do not cause warnings', () => {
  assert.deepEqual(keys({ session: { seconds: 3, exitCode: 0 } }), []);
  assert.deepEqual(keys({ session: { seconds: 6, exitCode: 2 } }), ['exit']);
  const text = "SteamAPI_Init(): Failed to load module 'steamclient64.dll'";
  assert.deepEqual(keys({ text, session: { seconds: 16, exitCode: 1 } }), []);
  assert.deepEqual(keys({ text, session: { seconds: 4, exitCode: 1 } }), ['steam-client-missing']);
  assert.deepEqual(keys({ text: 'wine: could not load kernel32.dll\nVK_ERROR_INCOMPATIBLE_DRIVER' }), [
    'prefix',
    'vulkan',
  ]);
});
test('a new session supersedes old graphics errors and metadata is bound to the configuration', async (t) => {
  const root = await fs.mkdtemp('/tmp/wgm-analysis-');
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const game = { executable: path.join(root, 'test.exe'), runtimeKind: 'proton', wizardManaged: true };
  const file = path.join(root, 'launch.log');
  for (const name of ['test.exe', 'dxgi.dll', 'ReShade.ini', 'ReShadePreset.ini'])
    await fs.writeFile(path.join(root, name), 'fixture');
  await fs.writeFile(path.join(root, 'ReShade.log'), reshade.errors.join('\n'));
  const before = await diagnose(game, file);
  assert.equal(before.canInstall, false);
  assert.equal(before.items[0].key, 'graphics');
  await fs.writeFile(file, 'ordinary launch');
  await recordExit(
    { logFile: file, startedAt: Date.now() + 3000, exitCode: 0, launchSignature: signature(game) },
    5
  );
  assert.equal((await diagnose(game, file)).state, 'clear');
  assert.equal((await diagnose({ ...game, protonPath: '/new' }, file)).state, 'changed');
  await fs.writeFile(file, 'VK_ERROR_INITIALIZATION_FAILED');
  assert.equal((await diagnose(game, file)).items[0].key, 'vulkan');
});
test('only the current script log is included and no install is offered for scripts', async (t) => {
  const root = await fs.mkdtemp('/tmp/wgm-script-diagnosis-');
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const game = { launchScript: '/fixture/launch.sh' };
  const file = path.join(root, 'launch.log'),
    extra = path.join(root, 'game.log');
  await fs.writeFile(file, '');
  await fs.writeFile(
    extra,
    'err:module:import_dll Library d3dx9_43.dll (which is needed by Demo.exe) not found'
  );
  const startedAt = Date.now() - 2000;
  await recordExit({ logFile: file, startedAt, exitCode: 0, launchSignature: signature(game) }, 2);
  const report = await diagnose(game, file, extra);
  assert.equal(report.canInstall, false);
  assert.equal(report.items[0].key, 'd3dx9');
  await fs.utimes(extra, 1, 1);
  assert.equal((await diagnose(game, file, extra)).items.length, 0);
});
