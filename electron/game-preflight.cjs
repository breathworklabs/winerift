const fs = require('node:fs/promises');
const path = require('node:path');

async function inspectFile(value, executable = false) {
  if (typeof value !== 'string' || !path.isAbsolute(value) || value.includes('\0')) return false;
  try {
    const real = await fs.realpath(value);
    const stat = await fs.stat(real);
    if (!stat.isFile()) return false;
    await fs.access(real, executable ? fs.constants.X_OK : fs.constants.R_OK);
    return true;
  } catch {
    return false;
  }
}

async function inspectDirectory(value) {
  if (typeof value !== 'string' || !path.isAbsolute(value) || value.includes('\0')) return false;
  try {
    const real = await fs.realpath(value);
    if (!(await fs.stat(real)).isDirectory()) return false;
    await fs.access(real, fs.constants.R_OK | fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function isWithin(parent, child) {
  const relative = path.relative(parent, child);
  return (
    relative !== '' &&
    !path.isAbsolute(relative) &&
    relative !== '..' &&
    !relative.startsWith('..' + path.sep)
  );
}

async function inspectGame(game, { firejailPath = '/usr/bin/firejail' } = {}) {
  if (!game || !game.wizardManaged || game.launchScript) return [];
  const checks = [];
  const add = (key, value, ok) =>
    checks.push({ key, path: typeof value === 'string' ? value : '', ok: !!ok });
  const exe = game.executable;
  add('exe', exe, (await inspectFile(exe)) && path.extname(exe).toLowerCase() === '.exe');
  const cwd = game.workingDir || (typeof exe === 'string' ? path.dirname(exe) : '');
  add('cwd', cwd, await inspectDirectory(cwd));

  const runtimeKind = game.runtimeKind === 'proton' ? 'proton' : 'wine';
  if (runtimeKind === 'wine') add('wine', game.wineBinary, await inspectFile(game.wineBinary, true));
  else if (runtimeKind === 'proton') add('proton', game.protonPath, await inspectFile(game.protonPath, true));

  if (!game.firejail?.enabled && runtimeKind === 'wine') {
    add('prefix', game.winePrefix, await inspectDirectory(game.winePrefix));
    return checks;
  }
  const privateDir = game.firejail?.privateDir;
  const privateOk = game.firejail?.enabled && (await inspectDirectory(privateDir));
  add('private', privateDir, privateOk);

  if (runtimeKind === 'wine' || runtimeKind === 'proton') {
    const prefix = runtimeKind === 'proton' ? game.protonCompatDataPath : game.winePrefix;
    let prefixOk = await inspectDirectory(prefix);
    if (prefixOk && privateOk) {
      try {
        const root = await fs.realpath(privateDir);
        const actual = await fs.realpath(prefix);
        prefixOk =
          isWithin(root, actual) &&
          (runtimeKind === 'proton'
            ? actual === path.join(root, 'proton-prefix')
            : isWithin(privateDir, prefix));
      } catch {
        prefixOk = false;
      }
    } else prefixOk = false;
    add('prefix', prefix, prefixOk);
  }
  if (runtimeKind === 'proton') {
    const client = path.join(typeof privateDir === 'string' ? privateDir : '', 'proton-client');
    const clientOk =
      privateOk &&
      (await inspectDirectory(client)) &&
      (await fs.realpath(client)) === path.join(await fs.realpath(privateDir), 'proton-client');
    add('client', client, clientOk);
  }
  add('firejail', firejailPath, await inspectFile(firejailPath, true));
  return checks;
}

module.exports = { inspectGame, isWithin };
