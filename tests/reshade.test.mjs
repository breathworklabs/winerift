import pe from '../scripts/pe-fixture.cjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm, symlink as fsLink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  applyPreset,
  importPreset,
  savePreset,
  inspectReShade,
  installReShade,
  removeReShade,
  repairConfig,
  restoreConfig,
  hasConfigBackup,
} from '../src/main/reshade.ts';

async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'reshade-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const game = path.join(root, 'game');
  const library = path.join(root, 'library');
  await mkdir(game);
  const exe = path.join(game, 'game.exe');
  await writeFile(exe, pe());
  return { root, game, library, exe };
}

test('apply preset preserves previous game preset in a backup', async (t) => {
  const f = await fixture(t);
  const preset = path.join(f.root, 'new.ini');
  const destination = path.join(f.game, 'ReShadePreset.ini');
  await writeFile(preset, '[new]');
  await writeFile(destination, '[old]');
  await applyPreset(f.exe, preset);
  assert.equal(await readFile(destination, 'utf8'), '[new]');
  const backups = (await readdir(f.game)).filter((name) => name.startsWith('ReShadePreset.ini.before-'));
  assert.equal(backups.length, 1);
  assert.equal(await readFile(path.join(f.game, backups[0]), 'utf8'), '[old]');
  const ini = await readFile(path.join(f.game, 'ReShade.ini'), 'utf8');
  assert.match(ini, /CurrentPresetPath=ReShadePreset.ini/);
  assert.match(ini, /PresetPath=\.\\ReShadePreset.ini/);
});

test('applying presets repeatedly works when ReShade.ini did not exist before first apply', async (t) => {
  const f = await fixture(t),
    one = path.join(f.root, 'one.ini'),
    two = path.join(f.root, 'two.ini');
  await writeFile(one, '[one]');
  await writeFile(two, '[two]');
  await applyPreset(f.exe, one);
  await applyPreset(f.exe, two);
  assert.equal(await readFile(path.join(f.game, 'ReShadePreset.ini'), 'utf8'), '[two]');
  assert.equal(await hasConfigBackup(f.exe), true);
  await restoreConfig(f.exe);
  await assert.rejects(readFile(path.join(f.game, 'ReShade.ini')));
});

test('saving a preset copies the active preset selected by ReShade.ini', async (t) => {
  const f = await fixture(t),
    active = path.join(f.game, 'cinematic.ini');
  await writeFile(active, '[cinematic]');
  await writeFile(path.join(f.game, 'ReShade.ini'), '[GENERAL]\nCurrentPresetPath=cinematic.ini\n');
  const saved = await savePreset(f.exe, 'cinematic', f.library);
  assert.equal(await readFile(saved, 'utf8'), '[cinematic]');
  await writeFile(path.join(f.game, 'ReShade.ini'), '[GENERAL]\nCurrentPresetPath=../outside.ini\n');
  await assert.rejects(savePreset(f.exe, 'unsafe', f.library), /poza katalog gry/);
});

test('repair configuration sets Delete and End with local paths and restores original settings', async (t) => {
  const f = await fixture(t);
  const shader = path.join(f.game, 'reshade-shaders');
  await mkdir(path.join(shader, 'Shaders'), { recursive: true });
  await mkdir(path.join(shader, 'Textures'));
  await writeFile(path.join(f.game, 'ReShadePreset.ini'), '[preset]');
  await writeFile(
    path.join(f.game, 'ReShade.ini'),
    '[GENERAL]\nCustom=keep\n\n[INPUT]\nKeyOverlay=36,0,0,0\nKeyEffects=36,0,0,0\n'
  );
  const original = await readFile(path.join(f.game, 'ReShade.ini'), 'utf8');
  await repairConfig(f.exe, 46, 35);
  const repaired = await readFile(path.join(f.game, 'ReShade.ini'), 'utf8');
  assert.match(repaired, /\[INPUT\][\s\S]*KeyOverlay=46,0,0,0/);
  assert.match(repaired, /\[INPUT\][\s\S]*KeyEffects=35,0,0,0/);
  assert.match(repaired, /CurrentPresetPath=ReShadePreset.ini/);
  assert.match(repaired, /PresetPath=\.\\ReShadePreset.ini/);
  assert.match(repaired, /EffectSearchPaths=\.\\reshade-shaders\\Shaders\\\*\*/);
  assert.match(repaired, /TextureSearchPaths=\.\\reshade-shaders\\Textures\\\*\*/);
  assert.match(repaired, /Custom=keep/);
  assert.equal(await hasConfigBackup(f.exe), true);
  await restoreConfig(f.exe);
  assert.equal(await readFile(path.join(f.game, 'ReShade.ini'), 'utf8'), original);
  assert.equal(await hasConfigBackup(f.exe), false);
});

test('repair validates hotkeys and restores absence of original config', async (t) => {
  const f = await fixture(t);
  await assert.rejects(repairConfig(f.exe, 65, 0), /Nieprawidłowy klawisz/);
  await assert.rejects(repairConfig(f.exe, 46, 46), /Nieprawidłowy klawisz/);
  await repairConfig(f.exe, 46, 0);
  assert.match(
    await readFile(path.join(f.game, 'ReShade.ini'), 'utf8'),
    /\[INPUT\][\s\S]*KeyEffects=0,0,0,0/
  );
  assert.equal(await hasConfigBackup(f.exe), true);
  await restoreConfig(f.exe);
  await assert.rejects(readFile(path.join(f.game, 'ReShade.ini')));
});

test('configuration repair refuses a symbolic link for ReShade.ini or its backup', async (t) => {
  const f = await fixture(t),
    outside = path.join(f.root, 'outside.ini');
  await writeFile(outside, '[GENERAL]\n');
  await fsLink(outside, path.join(f.game, 'ReShade.ini'));
  await assert.rejects(repairConfig(f.exe, 46, 35), /zwykłym plikiem/);
  await rm(path.join(f.game, 'ReShade.ini'));
  await writeFile(path.join(f.game, 'ReShade.ini'), '[GENERAL]\n');
  await fsLink(outside, path.join(f.game, 'ReShade.ini.before-wgm-config'));
  await assert.rejects(repairConfig(f.exe, 46, 35), /Kopia konfiguracji/);
});

test('preset import and save do not overwrite same-name entries', async (t) => {
  const f = await fixture(t);
  const incoming = path.join(f.root, 'preset.ini');
  await writeFile(incoming, '[one]');
  const imported = await importPreset(incoming, 'custom', f.library);
  await assert.rejects(importPreset(incoming, 'custom', f.library));
  await writeFile(path.join(f.game, 'ReShadePreset.ini'), '[game]');
  await assert.rejects(savePreset(f.exe, 'custom', f.library));
  assert.equal(await readFile(imported, 'utf8'), '[one]');
});

test('inspect reports ReShade only when expected files exist', async (t) => {
  const f = await fixture(t);
  assert.equal((await inspectReShade(f.exe)).installed, false);
  await writeFile(path.join(f.game, 'dxgi.dll'), 'dll');
  await writeFile(path.join(f.game, 'ReShade.ini'), 'ReShade');
  assert.equal((await inspectReShade(f.exe)).installed, true);
});

test('install refuses an existing legacy backup without changing it or game files', async (t) => {
  const f = await fixture(t);
  const backup = path.join(f.game, '.steam-reshade-backup');
  await mkdir(backup);
  await writeFile(path.join(backup, 'installed'), 'legacy marker');
  await writeFile(path.join(f.game, 'dxgi.dll'), 'original dll');
  const dll = path.join(f.root, 'reshade.dll');
  const shaders = path.join(f.root, 'shaders');
  await writeFile(dll, 'new dll');
  await mkdir(path.join(shaders, 'Shaders'), { recursive: true });
  await mkdir(path.join(shaders, 'Textures'));
  await assert.rejects(
    installReShade(f.exe, dll, shaders, { verifyGameStopped: async () => true }),
    /kopia ReShade/
  );
  assert.equal(await readFile(path.join(backup, 'installed'), 'utf8'), 'legacy marker');
  assert.equal(await readFile(path.join(f.game, 'dxgi.dll'), 'utf8'), 'original dll');
});

async function installAssets(f) {
  const dll = path.join(f.root, 'official-ReShade64.dll');
  const shaders = path.join(f.root, 'shader-assets');
  await writeFile(dll, pe(true));
  await mkdir(path.join(shaders, 'Shaders'), { recursive: true });
  await mkdir(path.join(shaders, 'Textures'));
  await writeFile(path.join(shaders, 'Shaders', 'test.fx'), 'shader');
  return { dll, shaders };
}

test('install and remove restores fresh game state exactly', async (t) => {
  const f = await fixture(t);
  const assets = await installAssets(f);
  const defaultPreset = path.resolve('assets/default-preset.ini');
  await installReShade(
    f.exe,
    assets.dll,
    assets.shaders,
    { verifyGameStopped: async () => true },
    defaultPreset
  );
  assert.deepEqual(await readFile(path.join(f.game, 'dxgi.dll')), pe(true));
  assert.equal(await readFile(path.join(f.game, 'reshade-shaders', 'Shaders', 'test.fx'), 'utf8'), 'shader');
  assert.match(
    await readFile(path.join(f.game, 'ReShade.ini'), 'utf8'),
    /CurrentPresetPath=ReShadePreset.ini/
  );
  assert.match(
    await readFile(path.join(f.game, 'ReShade.ini'), 'utf8'),
    /\[INPUT\][\s\S]*KeyOverlay=46,0,0,0/
  );
  assert.match(
    await readFile(path.join(f.game, 'ReShade.ini'), 'utf8'),
    /\[INPUT\][\s\S]*KeyEffects=35,0,0,0/
  );
  assert.equal(
    await readFile(path.join(f.game, 'ReShadePreset.ini'), 'utf8'),
    await readFile(defaultPreset, 'utf8')
  );
  assert.equal((await inspectReShade(f.exe)).installed, true);
  await removeReShade(f.exe, { verifyGameStopped: async () => true });
  assert.deepEqual(await readFile(f.exe), pe());
  await assert.rejects(readFile(path.join(f.game, 'dxgi.dll')));
  await assert.rejects(readFile(path.join(f.game, 'ReShade.ini')));
  await assert.rejects(readFile(path.join(f.game, 'reshade-shaders')));
  await assert.equal(
    (await readdir(f.game)).some((name) => name === '.steam-reshade-backup'),
    false
  );
});

test('install preserves and then restores existing DLL, config, preset and shaders', async (t) => {
  const f = await fixture(t);
  const assets = await installAssets(f);
  await writeFile(path.join(f.game, 'dxgi.dll'), 'original dxgi');
  await writeFile(path.join(f.game, 'ReShade.ini'), '[GENERAL]\nCurrentPresetPath=custom.ini');
  await writeFile(path.join(f.game, 'ReShadePreset.ini'), '[custom]\n');
  await mkdir(path.join(f.game, 'reshade-shaders', 'Shaders'), { recursive: true });
  await writeFile(path.join(f.game, 'reshade-shaders', 'Shaders', 'old.fx'), 'old shader');
  await installReShade(
    f.exe,
    assets.dll,
    assets.shaders,
    { verifyGameStopped: async () => true },
    path.resolve('assets/default-preset.ini')
  );
  assert.deepEqual(await readFile(path.join(f.game, 'dxgi.dll')), pe(true));
  assert.match(await readFile(path.join(f.game, 'ReShade.ini'), 'utf8'), /custom.ini/);
  assert.equal(await readFile(path.join(f.game, 'ReShadePreset.ini'), 'utf8'), '[custom]\n');
  await removeReShade(f.exe, { verifyGameStopped: async () => true });
  assert.equal(await readFile(path.join(f.game, 'dxgi.dll'), 'utf8'), 'original dxgi');
  assert.match(await readFile(path.join(f.game, 'ReShade.ini'), 'utf8'), /custom.ini/);
  assert.equal(await readFile(path.join(f.game, 'ReShadePreset.ini'), 'utf8'), '[custom]\n');
  assert.equal(
    await readFile(path.join(f.game, 'reshade-shaders', 'Shaders', 'old.fx'), 'utf8'),
    'old shader'
  );
});

test('install and remove fail closed when game activity is unknown or active', async (t) => {
  const f = await fixture(t);
  const assets = await installAssets(f);
  await assert.rejects(installReShade(f.exe, assets.dll, assets.shaders), /potwierdzić/);
  await assert.rejects(
    installReShade(f.exe, assets.dll, assets.shaders, { verifyGameStopped: async () => false }),
    /potwierdzić/
  );
  await installReShade(f.exe, assets.dll, assets.shaders, { verifyGameStopped: async () => true });
  await assert.rejects(removeReShade(f.exe), /potwierdzić/);
  await assert.rejects(removeReShade(f.exe, { verifyGameStopped: async () => false }), /potwierdzić/);
  assert.equal((await inspectReShade(f.exe)).installed, true);
});

test('Direct3D 9 install and removal preserve unrelated DXGI files', async (t) => {
  const f = await fixture(t);
  const assets = await installAssets(f);
  const safety = { verifyGameStopped: async () => true };
  const dxgi = path.join(f.game, 'dxgi.dll');
  const d3d9 = path.join(f.game, 'd3d9.dll');
  await writeFile(dxgi, 'original dxgi');
  await writeFile(d3d9, 'old d3d9');
  await installReShade(f.exe, assets.dll, assets.shaders, safety, undefined, 'd3d9.dll');
  assert.equal((await inspectReShade(f.exe)).installed, true);
  assert.deepEqual(await readFile(d3d9), pe(true));
  assert.equal(await readFile(dxgi, 'utf8'), 'original dxgi');
  await removeReShade(f.exe, safety);
  assert.equal(await readFile(dxgi, 'utf8'), 'original dxgi');
  assert.equal(await readFile(d3d9, 'utf8'), 'old d3d9');
});

test('incomplete or contradictory backups leave every game file untouched', async (t) => {
  const f = await fixture(t);
  const assets = await installAssets(f);
  const safety = { verifyGameStopped: async () => true };
  const backup = path.join(f.game, '.steam-reshade-backup');
  await writeFile(path.join(f.game, 'ReShade.ini'), 'original');
  await installReShade(f.exe, assets.dll, assets.shaders, safety);
  await writeFile(path.join(f.game, 'ReShade.ini'), 'current');
  await rm(path.join(backup, 'ReShade.ini'));
  await assert.rejects(removeReShade(f.exe, safety), /niekompletna/);
  await writeFile(path.join(backup, 'ReShade.ini'), 'original');
  await writeFile(path.join(backup, 'ReShade.ini.absent'), '');
  await assert.rejects(removeReShade(f.exe, safety), /niekompletna/);
  assert.equal(await readFile(path.join(f.game, 'ReShade.ini'), 'utf8'), 'current');
  assert.deepEqual(await readFile(path.join(f.game, 'dxgi.dll')), pe(true));
  assert.match(await readFile(path.join(backup, 'installed'), 'utf8'), /^winerift-v2 dxgi/);
});

test('D3D9 IPC, report and launch agree without changing DXGI overrides', async (t) => {
  const f = await fixture(t);
  const assets = await installAssets(f);
  const handlers = {};
  const { registerReshadeIpc } = await import('../electron/reshade-ipc.cjs');
  registerReshadeIpc({ handle: (key, fn) => (handlers[key] = fn) }, { verifyGameStopped: async () => true });
  await handlers['reshade:install']({}, f.exe, assets.dll, assets.shaders, true, 'd3d9.dll');
  const { report } = await import('../electron/reshade-report.cjs');
  const status = await report(f.exe);
  assert.equal(status.proxy, 'd3d9.dll');
  assert.ok(status.managed && status.installed);
  const { applyGraphicsEnvironment } = await import('../electron/graphics.cjs');
  const env = { WINEDLLOVERRIDES: 'dxgi=b;*D3D9.dll,d3d11=b' };
  await applyGraphicsEnvironment({ wizardManaged: true, executable: f.exe }, env);
  assert.equal(env.WINEDLLOVERRIDES, 'dxgi=b;d3d11=b;d3d9=n,b');
});

test('restore rolls back earlier replacements after a late filesystem failure', async (t) => {
  const fs = await import('node:fs/promises');
  const f = await fixture(t);
  const assets = await installAssets(f);
  const safety = { verifyGameStopped: async () => true };
  const dll = path.join(f.game, 'dxgi.dll');
  const ini = path.join(f.game, 'ReShade.ini');
  await writeFile(dll, 'original dll');
  await writeFile(ini, 'original ini');
  await installReShade(f.exe, assets.dll, assets.shaders, safety);
  await writeFile(ini, 'current ini');
  const rename = fs.default.rename;
  const spy = t.mock.method(fs.default, 'rename', async (from, to) => {
    if (to === ini && path.basename(from) === 'ReShade.ini') throw Error('disk failure');
    return rename(from, to);
  });
  await assert.rejects(removeReShade(f.exe, safety), /disk failure/);
  spy.mock.restore();
  assert.deepEqual(await readFile(dll), pe(true));
  assert.equal(await readFile(ini, 'utf8'), 'current ini');
  await removeReShade(f.exe, safety);
  assert.equal(await readFile(dll, 'utf8'), 'original dll');
  assert.equal(await readFile(ini, 'utf8'), 'original ini');
});
test('rejects invalid, mismatched and non-DLL assets before modifying a game', async (t) => {
  const f = await fixture(t),
    a = await installAssets(f),
    safe = { verifyGameStopped: async () => true };
  for (const bytes of [pe(true, 32), pe(), Buffer.from('invalid')]) {
    await writeFile(a.dll, bytes);
    await assert.rejects(installReShade(f.exe, a.dll, a.shaders, safe), /32 lub 64/);
    assert.deepEqual(await readdir(f.game), ['game.exe']);
  }
  await writeFile(f.exe, pe(false, 32));
  await writeFile(a.dll, pe(true, 32));
  await installReShade(f.exe, a.dll, a.shaders, safe, undefined, 'd3d9.dll');
  await rm(path.join(f.game, 'd3d9.dll'));
  const status = await inspectReShade(f.exe);
  assert.ok(!status.installed && status.managed && status.verifiedFormat);
  await removeReShade(f.exe, safe);
});
test('a truncated original or modified shader cannot replace a working configuration', async (t) => {
  const f = await fixture(t),
    a = await installAssets(f),
    safe = { verifyGameStopped: async () => true };
  const dir = f.game + '/.steam-reshade-backup';
  await writeFile(f.game + '/ReShade.ini', 'old');
  await mkdir(f.game + '/reshade-shaders');
  await writeFile(f.game + '/reshade-shaders/a.fx', 'old');
  await installReShade(f.exe, a.dll, a.shaders, safe);
  await writeFile(f.game + '/ReShade.ini', 'current');
  for (const file of ['ReShade.ini', 'reshade-shaders/a.fx']) {
    await writeFile(dir + '/' + file, '');
    await assert.rejects(removeReShade(f.exe, safe), /uszkodzona/);
    assert.equal(await readFile(f.game + '/ReShade.ini', 'utf8'), 'current');
    await writeFile(dir + '/' + file, 'old');
  }
  await removeReShade(f.exe, safe);
});
