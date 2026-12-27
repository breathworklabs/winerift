const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { inspectLaunchScript, readScript } = require('./script-profile.cjs');

const safePart = (part) => !!part && !['.', '..'].includes(part) && !/[\x00-\x1f:"$\\\x60]/.test(part);

// Only read literal Firejail layouts. A launcher is never run, sourced or copied.
function scriptPaths(text) {
  const { gameHome, prefixHint, executableHints, executablePathHint } = inspectLaunchScript(text);
  const dirs = [...text.matchAll(/^[ \t]*cd[ \t]+(.+)$/gm)];
  if (
    !gameHome ||
    !prefixHint ||
    path.resolve(gameHome) !== gameHome ||
    [...text.matchAll(/^[ \t]*game_home=/gm)].length !== 1 ||
    dirs.length !== 1 ||
    executableHints.length !== 1
  )
    return;
  const dir = dirs[0][1].trim();
  const home = dir.match(/^"\$HOME\/game(?:\/([^"]+))?"$/);
  const drive = dir.match(/^"\$WINEPREFIX\/drive_c\/(Games|Program Files(?: \(x86\))?)\/([^"]+)"$/);
  if (!home && !drive) return;
  if (
    drive &&
    (!/^[ \t]*(?:export )?WINEPREFIX="\$HOME\/prefix"(?:[ \t]|$)/m.test(text) ||
      [...text.matchAll(/\bWINEPREFIX=/g)].length !== 1)
  )
    return;

  const subdirs = drive ? drive[2].split('/') : (home[1]?.split('/') ?? []);
  if (!subdirs.every(safePart)) return;
  const root = drive
    ? path.join(gameHome, 'prefix', 'drive_c', drive[1], subdirs.shift())
    : path.join(gameHome, 'game');
  let executable = executablePathHint;
  if (!executable) {
    const lines = [
      ...text.matchAll(
        /^[ \t]*(?:exec[ \t]+)?wine[ \t]+(?:"\.\/([^"]+\.exe)"|\.\/([^\s"'\\]+\.exe))(?:[ \t]+(?:[A-Za-z0-9_./:=,+-]+|"\$@"))*[ \t]*$/gim
      ),
    ];
    if (lines.length !== 1) return;
    const name = lines[0][1] || lines[0][2];
    if (name !== executableHints[0].replace(/^\.\//, '') || !name.split('/').every(safePart)) return;
    executable = path.join(root, ...subdirs, name);
  }
  if (!executable.startsWith(root + path.sep) || !path.relative(root, executable).split('/').every(safePart))
    return;
  return { gameHome, executable, workingDir: root };
}

async function scriptSource(game, home, uiText) {
  const paths = scriptPaths(await readScript(game.launchScript, home));
  if (
    paths &&
    paths.gameHome !== '/' &&
    paths.gameHome !== home &&
    (await fs.realpath(paths.executable).catch(() => null)) === paths.executable &&
    (await fs.lstat(paths.executable)).isFile()
  ) {
    return { executable: paths.executable, workingDir: paths.workingDir };
  }
  throw Error(
    uiText(
      'Nie udało się ustalić jednego katalogu gry i pliku EXE ze skryptu. Dodaj grę z pliku EXE lub użyj opcji „Graj z PC”.',
      'Could not identify a single game folder and EXE in the script. Add the game from its EXE or use Play from PC.'
    )
  );
}

async function isDirectory(dir) {
  return (await fs.lstat(dir).catch(() => null))?.isDirectory();
}

async function transferProfile(game, home, uiText) {
  let paths;
  if (game.launchScript && !game.executable) {
    paths = await scriptSource(game, home, uiText);
  } else if (game.launchScript && !game.workingDir) {
    const hints = await scriptSource(game, home, uiText).catch(() => null);
    if (hints?.executable === game.executable) paths = hints;
  }
  // A launcher's working directory can contain the program but none of the assets.
  // Expand only recognizable layouts. Preserve a separately configured game root.
  if (!paths && game.executable) {
    const exe = game.executable;
    const dir = path.dirname(exe);
    if (game.workingDir && game.workingDir !== dir) return;
    let root;
    if (/\/Binaries\/Win(?:32|64)$/i.test(dir)) {
      const project = path.resolve(dir, '../..');
      const folder = path.dirname(project);
      if (
        (await isDirectory(path.join(project, 'Content'))) &&
        (await isDirectory(path.join(folder, 'Engine')))
      )
        root = folder;
    } else if (path.basename(dir).toLowerCase() === 'bin') {
      const folder = path.dirname(dir);
      const normalized = (value) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
      const title = normalized(game.name);
      const matchesGame =
        folder === game.installDir || (title && title === normalized(path.basename(folder)));
      if (matchesGame && (await isDirectory(path.join(folder, 'data')))) root = folder;
    }
    if (
      root &&
      path.dirname(root) !== '/' &&
      root !== home &&
      !home.startsWith(root + path.sep) &&
      (await fs.realpath(exe).catch(() => null)) === exe
    )
      paths = { executable: exe, workingDir: root };
  }
  if (!paths) return;
  const {
    id,
    name,
    installedVersion,
    playtimeSeconds,
    playSessions,
    steam,
    winePrefix,
    protonCompatDataPath,
  } = game;
  return {
    id,
    name,
    installedVersion,
    playtimeSeconds,
    playSessions,
    steam,
    winePrefix,
    protonCompatDataPath,
    ...paths,
  };
}

function previewSource(game, state) {
  const folder = game.workingDir || path.dirname(game.executable);
  const exe = path.relative(folder, game.executable);
  // A changed source or a newly installed target needs a fresh preview before writing.
  const token = createHash('sha256')
    .update(JSON.stringify([game.id, folder, exe, state.installed, state.bytes, state.files]))
    .digest('hex');
  return { folder, exe, token };
}

// The CLI resolves games by ID and keeps artwork and sync data next to the library.
// Give it a private, single-entry view for imported games. Never edit library.json.
async function withTransferLibrary(file, game, run) {
  if (!game) return run(file);
  const temp = path.join(path.dirname(file), '.retroid-' + randomUUID() + '.json');
  const handle = await fs.open(temp, 'wx', 0o600);
  try {
    await handle.writeFile(JSON.stringify({ version: 1, games: [game] }));
    return await run(temp);
  } finally {
    await handle.close().finally(() => fs.unlink(temp));
  }
}

module.exports = { scriptSource, transferProfile, previewSource, withTransferLibrary };
