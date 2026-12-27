const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { prepareStreamReShade } = require('./stream-reshade.cjs');
const { parseIni, expectedEffects } = require('./reshade-report.cjs');

async function fixture(t) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'stream-cas-'));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  const root = path.join(home, 'Test game');
  const shaders = path.join(root, 'reshade-shaders/Shaders');
  const stream = path.join(root, 'WineRift-Stream');
  const executable = path.join(root, 'Game.exe');
  await fs.mkdir(path.join(shaders, 'SweetFX'), { recursive: true });
  for (const file of [
    executable,
    path.join(root, 'dxgi.dll'),
    path.join(root, 'dxgi_dxvk.dll'),
    path.join(shaders, 'ReShade.fxh'),
    path.join(shaders, 'SweetFX/CAS.fx'),
  ])
    await fs.writeFile(file, 'fixture');
  const config =
    '[GENERAL]\r\nPresetPath=.\\PC.ini\r\n[PROXY]\r\nEnableProxyLibrary=1\r\nProxyLibrary=dxgi_dxvk.dll\r\n[INPUT]\r\nKeyOverlay=46,0,0,0\r\nKeyEffects=0,0,0,0\r\n';
  const preset =
    'Techniques=DPX@DPX.fx,ContrastAdaptiveSharpen@CAS.fx,Levels@Levels.fx,Technicolor2@Technicolor2.fx\r\n';
  await fs.writeFile(path.join(root, 'ReShade.ini'), config);
  await fs.writeFile(path.join(root, 'PC.ini'), preset);
  const launch = (env = {}) => prepareStreamReShade({ executable }, home, env);
  return { home, root, shaders, stream, config, preset, launch };
}

test('CAS stream starts with only sharpening, preserving the desktop preset, DXVK proxy and keys', async (t) => {
  const { root, stream, config, preset, launch } = await fixture(t);
  const env = { WINEDLLOVERRIDES: 'dxgi=n,b' };
  await launch(env);
  assert.deepEqual(env, { WINEDLLOVERRIDES: 'dxgi=n,b', RESHADE_BASE_PATH_OVERRIDE: '.\\WineRift-Stream' });
  const ini = parseIni(await fs.readFile(path.join(stream, 'ReShade.ini'), 'utf8'));
  assert.equal(ini.get('general.startuppresetpath'), '.\\ReShadePreset.ini');
  assert.equal(ini.get('general.skiploadingdisabledeffects'), '1');
  assert.equal(ini.get('general.effectsearchpaths'), '..\\reshade-shaders\\Shaders\\**');
  assert.equal(ini.get('input.keyeffects'), '0,0,0,0');
  assert.equal(ini.get('proxy.proxylibrary'), '..\\dxgi_dxvk.dll');
  const file = path.join(stream, 'ReShadePreset.ini');
  const cas = await fs.readFile(file, 'utf8');
  assert.deepEqual(expectedEffects(parseIni(cas)), ['cas.fx']);
  assert.equal(parseIni(cas).get('cas.fx.sharpening'), '1.000000');
  assert.doesNotMatch(cas, /Levels|Technicolor|DPX/i);
  await fs.writeFile(file, preset);
  await fs.writeFile(path.join(stream, 'ReShade.log'), 'last launch');
  await launch();
  assert.equal(await fs.readFile(file, 'utf8'), cas);
  assert.equal(await fs.readFile(path.join(root, 'ReShade.ini'), 'utf8'), config);
  assert.equal(await fs.readFile(path.join(root, 'PC.ini'), 'utf8'), preset);
  assert.equal(await fs.readFile(path.join(root, 'dxgi_dxvk.dll'), 'utf8'), 'fixture');
  assert.equal(await fs.readFile(path.join(stream, 'ReShade.log'), 'utf8'), 'last launch');
});

test('A private Proton script may map to its own game folder without executing the script', async (t) => {
  const { home, root, stream } = await fixture(t);
  const bin = path.join(home, '.local/bin');
  const driveC = path.join(root, 'prefix/pfx/drive_c');
  await fs.mkdir(bin, { recursive: true });
  await fs.mkdir(driveC, { recursive: true });
  await fs.symlink(root, path.join(driveC, 'Test'));
  const launchScript = path.join(bin, 'game');
  await fs.writeFile(
    launchScript,
    [
      "game_home='" + root + "'",
      'firejail --private="$game_home"',
      'cd "$HOME/prefix/pfx/drive_c/Test"',
      'proton runinprefix "C:\\\\Test\\\\Game.exe"',
    ].join('\n')
  );
  const env = {};
  await prepareStreamReShade({ launchScript }, home, env);
  assert.equal(env.RESHADE_BASE_PATH_OVERRIDE, '.\\WineRift-Stream');
  await fs.access(path.join(stream, 'ReShadePreset.ini'));
  await fs.unlink(path.join(driveC, 'Test'));
  await fs.symlink(home, path.join(driveC, 'Test'));
  await fs.writeFile(path.join(home, 'Game.exe'), 'outside');
  assert.equal(await prepareStreamReShade({ launchScript }, home, {}), undefined);
});

test('No install or custom base path leaves the launch unchanged', async (t) => {
  const { root, stream, launch } = await fixture(t);
  const env = { RESHADE_BASE_PATH_OVERRIDE: 'Personal' };
  await launch(env);
  assert.equal(env.RESHADE_BASE_PATH_OVERRIDE, 'Personal');
  await fs.appendFile(path.join(root, 'ReShade.ini'), '[INSTALL]\nBasePath=Personal\n');
  assert.equal(await launch(), undefined);
  await fs.unlink(path.join(root, 'ReShade.ini'));
  assert.equal(await launch(), undefined);
  await assert.rejects(fs.access(stream), { code: 'ENOENT' });
});

test('Refuses unowned stream directories, linked files and missing shaders', async (t) => {
  const { root, shaders, stream, launch, config } = await fixture(t);
  const env = {};
  await fs.mkdir(stream);
  await assert.rejects(launch(env), /katalog/i);
  await fs.rmdir(stream);
  await launch();
  await fs.symlink(path.join(root, 'ReShade.ini'), path.join(stream, 'ReShade.log'));
  await assert.rejects(launch(env), /nietypowy/i);
  await fs.unlink(path.join(shaders, 'SweetFX/CAS.fx'));
  await assert.rejects(launch(env), /CAS.fx/);
  assert.deepEqual(env, {});
  assert.equal(await fs.readFile(path.join(root, 'ReShade.ini'), 'utf8'), config);
});
