const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const digest = (raw) => createHash('sha256').update(raw).digest('hex');
const folder = (file) => path.join(path.dirname(file), 'library-history');
const invalid = () => new Error('Kopia jest niekompletna lub uszkodzona.');
function validateGames(data) {
  const ids = new Set();
  for (const game of data.games) {
    if (
      !game ||
      typeof game.id !== 'string' ||
      !game.id ||
      game.id.length > 200 ||
      ids.has(game.id) ||
      typeof game.name !== 'string' ||
      !game.name.trim() ||
      game.name.length > 300
    )
      throw new Error('Nieprawidłowy lub powtórzony wpis gry.');
    ids.add(game.id);
    if (
      game.launchScript != null &&
      (typeof game.launchScript !== 'string' || !path.isAbsolute(game.launchScript))
    )
      throw new Error('Nieprawidłowa ścieżka skryptu.');
    for (const field of [
      'executable',
      'workingDir',
      'winePrefix',
      'installDir',
      'wineBinary',
      'protonPath',
      'protonCompatDataPath',
    ])
      if (game[field] != null && (typeof game[field] !== 'string' || game[field].includes('\0')))
        throw new Error(`Nieprawidłowe pole ${field}.`);
    if (
      game.args != null &&
      (!Array.isArray(game.args) || game.args.some((arg) => typeof arg !== 'string' || arg.includes('\0')))
    )
      throw new Error('Nieprawidłowe argumenty gry.');
  }
}
function decode(raw) {
  const data = JSON.parse(raw);
  if (
    data?.version !== 1 ||
    !Array.isArray(data.games) ||
    data.games.length > 2000 ||
    data.games.some(
      (g) =>
        typeof g?.id !== 'string' ||
        !g.id ||
        (g.name != null && (typeof g.name !== 'string' || !g.name.trim()))
    ) ||
    new Set(data.games.map((g) => g.id)).size !== data.games.length
  )
    throw invalid();
  return data;
}
async function entries(file) {
  const dir = folder(file);
  const names = await fs.readdir(dir, { withFileTypes: true }).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
    return [];
  });
  return names
    .filter((x) => x.isFile() && /^\d{16}-[a-f0-9]{64}\.json$/.test(x.name))
    .map((x) => x.name)
    .sort()
    .reverse();
}
async function atomic(file, raw) {
  const temp = file + '.' + randomUUID();
  try {
    await fs.writeFile(temp, raw, { mode: 0o600, flag: 'wx', flush: true });
    await fs.rename(temp, file);
  } finally {
    await fs.rm(temp, { force: true });
  }
}
async function saveLibraryFile(file, data, { restore = false } = {}) {
  const raw = JSON.stringify(data, null, 2);
  decode(raw);
  const current = await fs.readFile(file, 'utf8').catch((e) => {
    if (e.code !== 'ENOENT') throw e;
    return null;
  });
  if (raw === current) return;
  if (current !== null) {
    let valid = true;
    try {
      const original = decode(current);
      if (restore) validateGames(original);
    } catch (e) {
      if (!restore) throw e;
      valid = false;
    }
    const dir = folder(file);
    await fs.mkdir(dir, { recursive: true, mode: 0o700 });
    if ((await fs.realpath(dir)) !== dir) throw invalid();
    const names = await entries(file);
    const stamp = Math.max(Date.now(), Number(names[0]?.slice(0, 16) || 0) + 1);
    const name =
      (valid ? String(stamp).padStart(16, '0') : 'damaged-' + randomUUID()) + '-' + digest(current) + '.json';
    await atomic(path.join(dir, name), current);
  }
  await atomic(file, raw);
  if (current !== null)
    for (const name of (await entries(file)).slice(5)) {
      await fs.unlink(path.join(folder(file), name)).catch((e) => console.warn(e.message));
    }
}
async function snapshot(file, id) {
  if (!(await entries(file)).includes(id)) throw invalid();
  const target = path.join(folder(file), id);
  if ((await fs.realpath(target)) !== target) throw invalid();
  const raw = await fs.readFile(target, 'utf8');
  if (!id.endsWith('-' + digest(raw) + '.json')) throw invalid();
  const data = decode(raw);
  validateGames(data);
  return data;
}
async function history(file) {
  const result = [];
  for (const id of await entries(file)) {
    try {
      const data = await snapshot(file, id);
      result.push({ id, created: Number(id.slice(0, 16)), count: data.games.length });
    } catch (e) {
      console.warn(e.message);
    }
  }
  return result;
}
function compare(current, target) {
  const before = new Map(current.games.map((g) => [g.id, g])),
    after = new Map(target.games.map((g) => [g.id, g]));
  return {
    added: target.games.filter((g) => !before.has(g.id)).map((g) => g.name),
    removed: current.games.filter((g) => !after.has(g.id)).map((g) => g.name),
    changed: target.games
      .filter((g) => before.has(g.id) && !require('node:util').isDeepStrictEqual(g, before.get(g.id)))
      .map((g) => (before.get(g.id).name === g.name ? g.name : before.get(g.id).name + ' → ' + g.name)),
  };
}
module.exports = { compare, saveLibraryFile, snapshot, history, validateGames };
