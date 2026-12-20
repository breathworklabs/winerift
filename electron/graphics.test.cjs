const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { graphicsGate, applyGraphicsEnvironment, dxgiOverride, registerGraphics } = require('./graphics.cjs');

test('DXGI override retains grouped and unrelated DLL settings', () => {
  assert.equal(dxgiOverride('winhttp=n;DXGI,d3d9=b;*dxgi.dll=b;'), 'winhttp=n;d3d9=b;dxgi=n,b');
  assert.equal(dxgiOverride(dxgiOverride()), 'dxgi=n,b');
});
test('Wine and Proton use the managed local DLL, scripts and stale markers do not', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'graphics-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const backup = path.join(dir, '.steam-reshade-backup');
  await fs.mkdir(backup);
  await fs.writeFile(path.join(backup, 'installed'), 'firejail-game-manager\n');
  const game = { wizardManaged: true, executable: path.join(dir, 'test.exe') };
  const env = {};
  await applyGraphicsEnvironment(game, env);
  assert.deepEqual(env, {});
  await fs.writeFile(path.join(dir, 'dxgi.dll'), 'test');
  await applyGraphicsEnvironment({ ...game, launchScript: 'custom' }, env);
  assert.deepEqual(env, {});
  for (const runtimeKind of ['wine', 'proton']) {
    const settings = { WINEDLLOVERRIDES: 'winhttp=n' };
    await applyGraphicsEnvironment({ ...game, runtimeKind }, settings);
    assert.equal(settings.WINEDLLOVERRIDES, 'winhttp=n;dxgi=n,b');
  }
  await fs.writeFile(path.join(backup, 'installed'), 'other');
  await applyGraphicsEnvironment(game, env);
  assert.deepEqual(env, {});
});
test('a graphics change excludes concurrent launch and changes even before process detection', async () => {
  const gate = graphicsGate();
  let release;
  const slow = gate.write(
    () =>
      new Promise((resolve) => {
        release = resolve;
      })
  );
  const write = slow();
  await assert.rejects(gate.launch(() => {})(), /Trwa/);
  await assert.rejects(slow(), /Trwa/);
  release();
  await write;
  await gate.launch(async () => {
    await assert.rejects(slow(), /Trwa/);
  })();
  await assert.rejects(
    gate.write(() => {
      throw new Error('fixture');
    })()
  );
  await gate.launch(() => {})();
});
test('graphics IPC does not write without current target, confirmation and idle processes', async () => {
  const api = {};
  const game = { id: 'test', executable: '/fixture/test.exe' };
  registerGraphics(
    { handle: (key, fn) => (api[key] = fn) },
    {
      gate: graphicsGate(),
      readLibrary: async () => ({ games: [game] }),
      verifyGameStopped: async () => false,
    }
  );
  const change = (request) => api['graphics:change'](null, game.id, request);
  await assert.rejects(change({ exe: game.executable }), /Potwierdź/);
  await assert.rejects(change({ exe: '/wrong.exe', confirmed: true }), /Potwierdź/);
  await assert.rejects(change({ exe: game.executable, confirmed: true }), /zamknięta/);
});
