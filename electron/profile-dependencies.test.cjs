const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { checkDependencies, hasVerb } = require('./profile-dependencies.cjs');

async function fixture(t, runtime = 'wine') {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'profile-deps-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const gameDir = path.join(root, 'game');
  const prefix =
    runtime === 'proton' ? path.join(gameDir, 'proton-prefix', 'pfx') : path.join(gameDir, 'prefix');
  const exe = path.join(gameDir, 'game.exe');
  await fs.mkdir(path.join(prefix, 'drive_c/windows/system32'), { recursive: true });
  await fs.mkdir(path.join(prefix, 'drive_c/windows/syswow64'), { recursive: true });
  await fs.writeFile(path.join(prefix, 'user.reg'), 'WINE REGISTRY Version 2\n');
  await fs.writeFile(exe, 'fixture');
  const game =
    runtime === 'proton'
      ? {
          id: 'fixture',
          name: 'Fixture',
          wizardManaged: true,
          runtimeKind: 'proton',
          executable: exe,
          protonCompatDataPath: path.dirname(prefix),
          firejail: { enabled: true, privateDir: path.dirname(path.dirname(prefix)) },
        }
      : {
          id: 'fixture',
          name: 'Fixture',
          wizardManaged: true,
          runtimeKind: 'wine',
          executable: exe,
          winePrefix: prefix,
          firejail: { enabled: true, privateDir: gameDir },
        };
  return { root, gameDir, prefix, exe, game };
}

test('legacy script games are skipped without inspecting files or calling helpers', async (t) => {
  const f = await fixture(t);
  const state = await checkDependencies(
    { ...f.game, launchScript: '/games/run' },
    {
      inspectDxvkImpl: async () => {
        throw new Error('must skip');
      },
      reportReShadeImpl: async () => {
        throw new Error('must skip');
      },
    }
  );
  assert.deepEqual(state, { dxvk: 'unknown', reshade: 'unknown', vcrun: 'unknown', d3dx9: 'unknown' });
});

test('Proton reports DXVK as runtime-managed and checks prefix-local evidence', async (t) => {
  const f = await fixture(t, 'proton');
  await fs.writeFile(path.join(f.prefix, 'winetricks.log'), 'vcrun2022\nd3dx9_43\n');
  const state = await checkDependencies(f.game, { reportReShadeImpl: async () => ({ installed: false }) });
  assert.deepEqual(state, { dxvk: 'managed', reshade: 'missing', vcrun: 'present', d3dx9: 'present' });
});

test('Wine uses DXVK evidence, managed ReShade marker and Winetricks positive evidence', async (t) => {
  const f = await fixture(t);
  await fs.writeFile(path.join(f.prefix, 'winetricks.log'), 'vcrun2019\nd3dx9\n');
  const state = await checkDependencies(f.game, {
    inspectDxvkImpl: async () => ({ detected: true, backup: true }),
    reportReShadeImpl: async () => ({ installed: true, managed: true }),
  });
  assert.deepEqual(state, { dxvk: 'managed', reshade: 'managed', vcrun: 'present', d3dx9: 'present' });
});

test('absence of Winetricks log does not claim Microsoft components are missing', async (t) => {
  const f = await fixture(t);
  const state = await checkDependencies(f.game, {
    inspectDxvkImpl: async () => ({ detected: false, canInstall: true }),
    reportReShadeImpl: async () => ({ installed: false }),
  });
  assert.deepEqual(state, { dxvk: 'missing', reshade: 'missing', vcrun: 'unknown', d3dx9: 'unknown' });
});

test('an unavailable or unsafe prefix leaves the result unknown', async (t) => {
  const f = await fixture(t);
  const outside = path.join(f.root, 'elsewhere');
  await fs.mkdir(outside);
  await fs.rm(f.prefix, { recursive: true, force: true });
  const state = await checkDependencies(f.game);
  assert.deepEqual(state, { dxvk: 'unknown', reshade: 'unknown', vcrun: 'unknown', d3dx9: 'unknown' });
  assert.equal(hasVerb('vcrun2019\nother', /^vcrun(?:[0-9]{2,4})?$/i), true);
  assert.equal(hasVerb('not-vcrun2019', /^vcrun(?:[0-9]{2,4})?$/i), false);
});

test('generic Wine DXVK requires both DXVK DLL fingerprints and native overrides', async (t) => {
  const f = await fixture(t);
  const generic = { ...f.game, wizardManaged: false };
  const sys = path.join(f.prefix, 'drive_c/windows/system32');
  await fs.writeFile(path.join(sys, 'd3d11.dll'), 'Wine builtin implementation');
  await fs.writeFile(path.join(sys, 'dxgi.dll'), 'Wine builtin implementation');
  await fs.writeFile(
    path.join(f.prefix, 'user.reg'),
    '[Software\\\\Wine\\\\DllOverrides] 1234\n"*d3d11"="native"\n"*dxgi"="native"\n'
  );
  let state = await checkDependencies(generic, {
    reportReShadeImpl: async () => {
      throw new Error('no reshade');
    },
  });
  assert.equal(state.dxvk, 'missing');
  await fs.writeFile(path.join(sys, 'd3d11.dll'), 'MZ DXVK: v2.5 implementation');
  await fs.writeFile(path.join(sys, 'dxgi.dll'), 'MZ DXVK: v2.5 implementation');
  state = await checkDependencies(generic, {
    reportReShadeImpl: async () => {
      throw new Error('no reshade');
    },
  });
  assert.equal(state.dxvk, 'present');
});

test('a symlinked winetricks log is not treated as evidence', async (t) => {
  const f = await fixture(t);
  const outside = path.join(f.root, 'verbs.txt');
  await fs.writeFile(outside, 'vcrun2022\nd3dx9\n');
  await fs.symlink(outside, path.join(f.prefix, 'winetricks.log'));
  const state = await checkDependencies(f.game, {
    inspectDxvkImpl: async () => ({ detected: false, canInstall: true }),
    reportReShadeImpl: async () => ({ installed: false }),
  });
  assert.equal(state.vcrun, 'unknown');
  assert.equal(state.d3dx9, 'unknown');
});
