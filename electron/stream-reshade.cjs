const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { parseIni } = require('./reshade-report.cjs');
const { readScriptProfile } = require('./script-profile.cjs');
const { gameBinary } = require('./unreal-exe.cjs');

// ReShade resolves RESHADE_BASE_PATH_OVERRIDE against its DLL, including
// inside a private Firejail home. The desktop configuration is never swapped.
const directory = 'WineRift-Stream';
const marker = '.winerift-cas';
const identity = 'WineRift ReShade CAS v1\n';
const technique = 'ContrastAdaptiveSharpen@CAS.fx';
const preset = [
  'Techniques=' + technique,
  'TechniqueSorting=' + technique,
  '',
  '[CAS.fx]',
  'Contrast=0.000000',
  'Sharpening=1.000000',
  '',
].join('\r\n');

async function binaryForStream(game, home) {
  let exe = game.executable;
  if (game.launchScript) {
    const profile = await readScriptProfile(game.launchScript, home);
    if (!profile.gameHome || !profile.executablePathHint) return;
    const root = await fs.realpath(profile.gameHome);
    exe = await fs.realpath(profile.executablePathHint);
    if (root === path.parse(root).root || root === home || !exe.startsWith(root + path.sep)) return;
    if (path.basename(profile.executablePathHint) !== path.basename(exe)) return;
  }
  if (!exe || !path.isAbsolute(exe) || !/\.exe$/i.test(exe)) return;
  const binary = await gameBinary(exe);
  if ((await fs.realpath(binary)) !== binary || !(await fs.lstat(binary)).isFile()) return;
  return binary;
}

async function regular(file) {
  const stat = await fs.lstat(file).catch(() => null);
  return stat?.isFile() && (await fs.realpath(file)) === file ? stat : null;
}

function streamConfig(ini, proxy) {
  const shortcut = (key, fallback) => {
    const value = ini.get('input.' + key);
    return /^\d{1,3}(?:,[01]){3}$/.test(value) ? value : fallback;
  };
  return [
    '[GENERAL]',
    'StartupPresetPath=.\\ReShadePreset.ini',
    'CurrentPresetPath=ReShadePreset.ini',
    'PresetPath=.\\ReShadePreset.ini',
    'EffectSearchPaths=..\\reshade-shaders\\Shaders\\**',
    'TextureSearchPaths=..\\reshade-shaders\\Textures\\**',
    'SkipLoadingDisabledEffects=1',
    'NoReloadOnInit=0',
    'PresetTransitionDuration=0',
    '',
    '[INPUT]',
    'KeyOverlay=' + shortcut('keyoverlay', '46,0,0,0'),
    'KeyEffects=' + shortcut('keyeffects', '35,0,0,0'),
    '',
    '[OVERLAY]',
    'AutoSavePreset=0',
    'TutorialProgress=4',
    'ShowPresetTransitionMessage=0',
    '',
    ...(proxy ? ['[PROXY]', 'EnableProxyLibrary=1', 'ProxyLibrary=..\\' + proxy, ''] : []),
  ].join('\r\n');
}

async function writeProfile(root, config) {
  const stream = path.join(root, directory);
  const owner = path.join(stream, marker);
  const files = [
    ['ReShadePreset.ini', preset],
    ['ReShade.ini', config],
  ];
  const existing = await fs.lstat(stream).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (existing) {
    if (
      !existing.isDirectory() ||
      (await regular(owner))?.size !== identity.length ||
      (await fs.readFile(owner, 'utf8')) !== identity
    )
      throw Error('Katalog WineRift-Stream należy do innej konfiguracji.');
    // ReShade also opens its own log at the new base path.
    for (const entry of await fs.readdir(stream, { withFileTypes: true })) {
      if (
        entry.isSymbolicLink() ||
        !entry.isFile() ||
        (await fs.lstat(path.join(stream, entry.name))).nlink !== 1
      )
        throw Error('Nietypowy plik w katalogu profilu transmisji.');
    }
  } else {
    await fs.mkdir(stream, { mode: 0o700 });
    await fs.writeFile(owner, identity, { flag: 'wx', mode: 0o600 });
  }
  for (const [name, data] of files) {
    const destination = path.join(stream, name);
    const temp = path.join(stream, randomUUID() + '.tmp');
    await fs.writeFile(temp, data, { flag: 'wx', mode: 0o600 });
    try {
      await fs.rename(temp, destination);
    } finally {
      await fs.rm(temp, { force: true }).catch(() => {});
    }
  }
}

async function prepareStreamReShade(game, home, env) {
  if (env.RESHADE_BASE_PATH_OVERRIDE) return;
  const exe = await binaryForStream(game, home);
  if (!exe) return;
  const root = path.dirname(exe);
  const file = path.join(root, 'ReShade.ini');
  const stat = await regular(file);
  if (!stat || stat.size > 1024 * 1024) return;
  if (!(await regular(path.join(root, 'dxgi.dll'))) && !(await regular(path.join(root, 'd3d9.dll')))) return;
  const ini = parseIni(await fs.readFile(file, 'utf8'));
  if (ini.get('install.basepath')) return;
  const shaders = path.join(root, 'reshade-shaders', 'Shaders');
  if (
    !(await regular(path.join(shaders, 'ReShade.fxh'))) ||
    (!(await regular(path.join(shaders, 'SweetFX', 'CAS.fx'))) &&
      !(await regular(path.join(shaders, 'CAS.fx'))))
  )
    throw Error('Brakuje CAS.fx lub ReShade.fxh.');

  let proxy;
  if (/^(?:1|true)$/i.test(ini.get('proxy.enableproxylibrary'))) {
    proxy = (ini.get('proxy.proxylibrary') || '').replace(/^\.\\/, '');
    if (!/^[a-z0-9_-]+\.dll$/i.test(proxy) || !(await regular(path.join(root, proxy))))
      throw Error('Nie rozpoznano biblioteki proxy ReShade.');
  }
  await writeProfile(root, streamConfig(ini, proxy));
  env.RESHADE_BASE_PATH_OVERRIDE = '.\\' + directory;
  return directory;
}

module.exports = { prepareStreamReShade };
