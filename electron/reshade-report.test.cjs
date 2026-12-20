const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { report, parseIni, expectedEffects, MAX_LOG_BYTES } = require('./reshade-report.cjs');

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'reshade-report-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const exe = path.join(root, 'Game.exe');
  await fs.writeFile(exe, 'exe');
  await fs.writeFile(path.join(root, 'dxgi.dll'), 'dll');
  await fs.writeFile(
    path.join(root, 'ReShade.ini'),
    '[GENERAL]\nCurrentPresetPath=ReShadePreset.ini\n[INPUT]\nKeyOverlay=46,0,0,0\nKeyEffects=35,0,0,0\n'
  );
  await fs.writeFile(
    path.join(root, 'ReShadePreset.ini'),
    '[GENERAL]\nTechniques=CAS@CAS.fx,Levels@Levels.fx\n'
  );
  await fs.mkdir(path.join(root, '.steam-reshade-backup'));
  await fs.writeFile(path.join(root, '.steam-reshade-backup', 'installed'), 'firejail-game-manager\n');
  await fs.writeFile(
    path.join(root, 'ReShade.log'),
    [
      "00:00:00:000 [ 1] | INFO | Initializing crosire's ReShade version '6.8.0.2158' (64-bit) loaded from 'C:\\Games\\Game\\dxgi.dll' into 'C:\\Games\\Game\\Game.exe' (0x1)",
      "00:00:01:000 [ 1] | INFO | Successfully compiled 'C:\\Games\\Game\\Shaders\\CAS.fx' in 0.01 s.",
    ].join('\n')
  );
  return { root, exe };
}

test('reads active preset, hotkeys, installed marker, version, and compilation status', async (t) => {
  const f = await fixture(t);
  const result = await report(f.exe);
  assert.equal(result.version, '6.8.0.2158');
  assert.equal(result.preset, path.join(f.root, 'ReShadePreset.ini'));
  assert.equal(result.overlay, 46);
  assert.equal(result.effects, 35);
  assert.deepEqual(result.expected, ['cas.fx', 'levels.fx']);
  assert.deepEqual(result.compiled, ['cas.fx']);
  assert.deepEqual(result.errors, []);
  assert.equal(result.managed, true);
  assert.equal(result.installed, true);
  assert.equal(result.stale, false);
  assert.ok(Number.isFinite(Date.parse(result.logTime)));
});

test('flags errors, stale files, and a log belonging to another game', async (t) => {
  const f = await fixture(t);
  const logPath = path.join(f.root, 'ReShade.log');
  await fs.writeFile(
    logPath,
    "Initializing crosire's ReShade version '6.8.0' into 'C:\\Other\\Other.exe' (0x1)\nDXGI_ERROR_UNSUPPORTED\n"
  );
  const old = new Date(Date.now() - 5000);
  await fs.utimes(logPath, old, old);
  const result = await report(f.exe);
  assert.equal(result.stale, true);
  assert.ok(result.errors.some((line) => line.includes('DXGI_ERROR_UNSUPPORTED')));
});

test('rejects preset paths escaping the game folder and handles missing or oversized logs', async (t) => {
  const f = await fixture(t);
  await fs.writeFile(
    path.join(f.root, 'ReShade.ini'),
    '[GENERAL]\nCurrentPresetPath=../outside.ini\nKeyOverlay=46,0,0,0'
  );
  await fs.writeFile(path.join(f.root, 'ReShade.log'), 'x'.repeat(MAX_LOG_BYTES + 1));
  const result = await report(f.exe);
  assert.equal(result.preset, undefined);
  assert.equal(result.stale, true);
  assert.equal(result.version, undefined);
  assert.deepEqual(result.expected, []);
});

test('reports an unmarked installation without claiming it is managed', async (t) => {
  const f = await fixture(t);
  await fs.rm(path.join(f.root, '.steam-reshade-backup'), { recursive: true });
  await fs.writeFile(path.join(f.root, 'ReShade.ini'), '[GENERAL]\nCurrentPresetPath=ReShadePreset.ini\n');
  const result = await report(f.exe);
  assert.equal(result.managed, false);
  assert.equal(result.installed, true);
});

test('parses INI and effect aliases case-insensitively', () => {
  const ini = parseIni('[GENERAL]\nKEYOVERLAY = 46,0,0,0\n[Extra]\nThing=x');
  assert.equal(ini.get('general.keyoverlay'), '46,0,0,0');
  assert.deepEqual(
    expectedEffects(parseIni('[GENERAL]\nTechniques=ContrastAdaptiveSharpen@CAS.fx,Levels.fx,broken.exe')),
    ['cas.fx', 'levels.fx']
  );
});
