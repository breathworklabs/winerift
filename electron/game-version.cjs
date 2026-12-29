const fs = require('node:fs/promises');
const path = require('node:path');

// Read static hints only. Never execute imported launchers to discover a version.
async function detectLibraryVersion(game, home, cache) {
  if (!game.launchScript) return detectGameVersion(game.executable, game, cache);
  try {
    const scripts = await fs.realpath(path.join(home, '.local/bin'));
    const file = await fs.realpath(game.launchScript);
    const stat = await fs.stat(file);
    if (!file.startsWith(scripts + path.sep) || !stat.isFile() || stat.size > 256000) return null;
    const script = await fs.readFile(file, 'utf8');
    const { gameHome, executablePathHint, executableHints } =
      require('./script-profile.cjs').inspectLaunchScript(script);
    if (!gameHome || !script.includes('--private="$game_home"') || executableHints.length !== 1) return null;
    const prefix = path.join(gameHome, 'prefix');
    let exe = executablePathHint;
    if (!exe && executableHints[0] === 'Disciples_Domination.exe' && script.includes('cd "$HOME/game"'))
      exe = path.join(gameHome, 'game', executableHints[0]);
    if (!exe && script.includes('WINEPREFIX="$HOME/prefix"')) {
      const dirs = [...script.matchAll(/^\s*cd "\$WINEPREFIX\/drive_c\/([^"$`\\\n]+)"\s*$/gm)];
      const hint = executableHints[0].replace(/^\.\//, '');
      const allowed = [
        'Elliot.exe',
        'Endless Legend 2.exe',
        'AoE2DE_s.exe',
        'bg3_dx11.exe',
        'bg3.exe',
        'DawnOfWar4/DawnOfWar4.exe',
      ];
      if (
        dirs.length === 1 &&
        allowed.includes(hint) &&
        dirs[0][1].split('/').every((part) => part && part !== '.' && part !== '..')
      )
        exe = path.join(prefix, 'drive_c', dirs[0][1], hint);
    }
    if (!exe) return null;
    const resolved = await fs.realpath(exe);
    if (
      !resolved.startsWith((await fs.realpath(gameHome)) + path.sep) ||
      path.basename(resolved) !== path.basename(exe)
    )
      return null;
    return detectGameVersion(resolved, { winePrefix: prefix }, cache);
  } catch {
    return null;
  }
}

// Avoid starting the PE reader again when the executable has not changed.
async function product(file, cache) {
  const { readProduct } = require('./product-version.cjs');
  if (!cache) return readProduct(file);
  const { generation } = cache;
  const stat = await fs.lstat(file, { bigint: true }).catch(() => null);
  if (!stat?.isFile() || (await fs.realpath(file).catch(() => null)) !== file) return null;
  const stamp = [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(':');
  const key = ['exe-version', file];
  const saved = await cache.get(key);
  if (saved?.stamp === stamp && typeof saved.version === 'string' && typeof saved.source === 'string')
    return { version: saved.version, source: saved.source };
  const result = await readProduct(file);
  if (result) await cache.put(key, { ...result, stamp }, generation);
  return result;
}
async function detectGameVersion(executable, game = {}, cache) {
  if (typeof executable !== 'string') return null;
  const name = path.basename(executable).toLowerCase();
  if (['elliot.exe', 'ffrs.exe'].includes(name)) {
    const binary = await require('./unreal-exe.cjs').gameBinary(executable);
    return binary === executable ? null : product(binary, cache);
  }
  if (
    [
      'raymanlegendsretold.exe',
      'raymanlegendsretold_plus.exe',
      'ffrs-win64-shipping.exe',
      'elliot-win64-shipping.exe',
      'aoe2de_s.exe',
      'bg3.exe',
      'bg3_dx11.exe',
      'frostpunk2.exe',
      'frostpunk2-win64-shipping.exe',
    ].includes(name)
  )
    return product(executable, cache);
  const files = {
    'manorlords-win64-shipping.exe': '../../Content/Movies/Version.txt',
    'disciples_domination.exe': 'Disciples_Domination_Data/StreamingAssets/version.txt',
  };
  if (Object.hasOwn(files, name)) {
    const file = path.resolve(path.dirname(executable), files[name]);
    try {
      const stat = await fs.lstat(file);
      if (!stat.isFile() || stat.size > 128 || (await fs.realpath(file)) !== file) return null;
      const version = (await fs.readFile(file, 'utf8')).trim();
      return /^\d+\.\d+\.\d+$/.test(version) ? { version, source: files[name].replace('../../', '') } : null;
    } catch {
      return null;
    }
  }
  const endless = name === 'endless legend 2.exe';
  const dawn = name === 'dawnofwar4.exe';
  if (dawn || endless || name === 'davethediver.exe') {
    const proton = game.runtimeKind === 'proton';
    const prefix =
      proton && game.protonCompatDataPath ? path.join(game.protonCompatDataPath, 'pfx') : game.winePrefix;
    if (!prefix || !path.isAbsolute(prefix)) return null;
    const user = proton ? 'steamuser' : require('node:os').userInfo().username;
    const file = path.join(
      prefix,
      'drive_c',
      'users',
      user,
      'AppData',
      'LocalLow',
      dawn
        ? 'KingArt GmbH/DawnOfWar4'
        : endless
          ? 'Amplitude Studios/Endless Legend 2'
          : 'nexon/DAVE THE DIVER',
      'Player.log'
    );
    let handle;
    try {
      if (
        !(await fs.lstat(file)).isFile() ||
        !(await fs.realpath(file)).startsWith((await fs.realpath(prefix)) + path.sep)
      )
        return null;
      handle = await fs.open(file, 'r');
      const buffer = Buffer.alloc(dawn ? 2 * 1024 * 1024 : 256 * 1024);
      const { bytesRead } = await handle.read(buffer);
      const text = buffer.toString('utf8', 0, bytesRead);
      if (dawn) {
        const matches = [
          ...text.matchAll(
            /Initialization complete; Game Version: (\d+\.\d+\.\d+)\+(\d+\.\d+\.\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d); Game Branch: (\d{4}_\d{2}_delivery_release)\s*$/gm
          ),
        ];
        if (matches.length !== 1) return null;
        const [, version, build, branch] = matches[0];
        const metadata = path.resolve(path.dirname(executable), '../version.txt');
        const stat = await fs.lstat(metadata);
        if (!stat.isFile() || stat.size > 512 || (await fs.realpath(metadata)) !== metadata) return null;
        if ((await fs.readFile(metadata, 'utf8')).trim().replaceAll('\r', '') !== build + '\n' + branch)
          return null;
        return { version, source: 'Player.log + version.txt', loggedAt: (await handle.stat()).mtimeMs };
      }
      const match = endless
        ? text.match(
            /^\[Application\] Project: Endless Legend 2 (\d+\.\d+\.\d+)\+[a-f0-9]+ \(Update\d+\)\r?$/im
          )
        : text.match(/^Build Version[ \t]*:[ \t]*v(\d+\.\d+\.\d+\.\d+)\.steam[ \t]*\r?$/im);
      return match
        ? {
            version: match[1],
            source: endless ? 'Player.log' : 'Player.log (Steam)',
            loggedAt: (await handle.stat()).mtimeMs,
          }
        : null;
    } catch {
      return null;
    } finally {
      await handle?.close();
    }
  }
  if (typeof executable !== 'string' || path.basename(executable).toLowerCase() !== 'timberborn.exe')
    return null;
  const file = path.join(
    path.dirname(executable),
    'Timberborn_Data',
    'StreamingAssets',
    'VersionNumbers.json'
  );
  try {
    const stat = await fs.stat(file);
    if (!stat.isFile() || stat.size > 65536) return null;
    const value = JSON.parse(await fs.readFile(file, 'utf8')).CurrentVersion;
    return typeof value === 'string' && /^\d+(?:\.\d+){1,4}(?:[-+][\w.-]+)?$/.test(value)
      ? { version: value, source: 'Timberborn VersionNumbers.json' }
      : null;
  } catch {
    return null;
  }
}
async function setInitialVersion(game) {
  if (game.installedVersion || game.versionSource === 'manual') return;
  const result = await detectGameVersion(game.executable, game).catch(() => null);
  if (result)
    Object.assign(game, {
      installedVersion: result.version,
      versionSource: result.source,
      versionDate: result.loggedAt ?? Date.now(),
    });
}
// Library badges need only the version. Resolve all paths in the main process,
// using one library snapshot and the same two-reader limit as the grid.
async function detectVersions(ids, readLibrary, home, cache) {
  if (
    !Array.isArray(ids) ||
    ids.length > 16 ||
    ids.some((id) => typeof id !== 'string' || !id.length || id.length > 200) ||
    new Set(ids).size !== ids.length
  )
    throw Error('Invalid version request');
  if (!ids.length) return [];
  const games = new Map((await readLibrary()).games.map((g) => [g.id, g]));
  const versions = [];
  async function version(id) {
    const game = games.get(id);
    if (!game) return null;
    const data = await detectLibraryVersion(game, home, cache).catch(() => null);
    return data?.version || null;
  }
  for (let i = 0; i < ids.length; i += 2)
    versions.push(...(await Promise.all(ids.slice(i, i + 2).map(version))));
  return versions;
}
module.exports = { detectGameVersion, detectLibraryVersion, detectVersions, setInitialVersion };
