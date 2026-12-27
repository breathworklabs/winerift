const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const exec = require('node:util').promisify(require('node:child_process').execFile);
const { readScriptProfile } = require('./script-profile.cjs');
const hash = (value) => createHash('sha256').update(value).digest('hex');
const inside = (root, file) => !!root && !!file && (file === root || file.startsWith(root + '/'));
const invalid = () => new Error('Nie można bezpiecznie wyznaczyć katalogu gry.');
const kinds = new Set(['installation', 'bundle', 'exe', 'prefix', 'mods', 'session', 'dxvk', 'save']);

async function mounts() {
  const info = await fs.readFile('/proc/self/mountinfo', 'utf8').catch(() => '');
  return info
    .trim()
    .split('\n')
    .map((line) =>
      (line.split(' ')[4] || '').replace(/\\([0-7]{3})/g, (_, s) => String.fromCharCode(parseInt(s, 8)))
    )
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
}
async function measure(locations) {
  // GNU du counts a directory only once across all operands. Give the most
  // specific locations (e.g. DXVK snapshots inside a game) priority.
  const paths = [...locations.keys()].sort((a, b) => b.length - a.length);
  if (!paths.length) return { rows: [] };
  const { stdout } = await exec('/usr/bin/du', ['-sx', '-B1', '--null', '--', ...paths], {
    timeout: 60000,
    maxBuffer: 4 * 1024 * 1024,
  });
  const totals = new Map(),
    volumes = new Map(),
    points = await mounts();
  for (const record of stdout.split('\0')) {
    if (!record) continue;
    const tab = record.indexOf('\t');
    const kind = locations.get(record.slice(tab + 1)),
      bytes = Number(record.slice(0, tab));
    if (!kind || !Number.isSafeInteger(bytes) || bytes < 0) throw invalid();
    const mount = points.find((p) => p === '/' || inside(p, record.slice(tab + 1))) || '';
    volumes.set(mount, (volumes.get(mount) || 0) + bytes);
    totals.set(kind, (totals.get(kind) || 0) + bytes);
  }
  return {
    volumes: [...volumes].map(([mount, bytes]) => ({ mount, bytes })),
    rows: [...totals].map(([kind, bytes]) => ({ kind, bytes })).sort((a, b) => b.bytes - a.bytes),
  };
}
async function locate(game, games, home, data, folders, saves) {
  const locations = new Map();
  async function add(kind, file, optional = false) {
    if (!file) return;
    if (
      !path.isAbsolute(file) ||
      path.resolve(file) !== file ||
      path.dirname(file) === '/' ||
      inside(file, home) ||
      inside(file, data)
    )
      throw invalid();
    if (!['mods', 'save', 'session', 'dxvk'].includes(kind)) {
      if (
        inside(data, file) ||
        games.some(
          (other) =>
            other.id !== game.id &&
            [
              other.installDir,
              other.executable,
              other.winePrefix,
              other.protonCompatDataPath,
              other.firejail?.privateDir,
            ].some((p) => typeof p === 'string' && inside(file, p))
        )
      )
        throw invalid();
    }
    const stat = await fs.lstat(file).catch((error) => {
      if (optional && error.code === 'ENOENT') return null;
      throw error;
    });
    if (!stat) return;
    if (!stat.isDirectory() || (await fs.realpath(file)) !== file) throw invalid();
    if (!locations.has(file)) locations.set(file, kind);
  }
  let root = game.installDir;
  if (!root && game.launchScript) {
    const profile = await readScriptProfile(game.launchScript, home);
    root = profile.gameHome;
    if (root) await add('bundle', root);
  }
  const prefix = game.protonCompatDataPath || game.winePrefix;
  const exe = game.executable;
  const inPrefix = inside(prefix, exe);
  if (root && !locations.has(root)) await add(inPrefix ? 'bundle' : 'installation', root);
  if (prefix && !(inPrefix && inside(root, prefix))) await add(inPrefix ? 'bundle' : 'prefix', prefix);
  if (exe && !inside(root, exe) && !inPrefix) await add('exe', path.dirname(exe));
  for (const { kind, file } of await folders(game)) await add(kind, file, true);
  for (const backup of await saves.history(game.id)) {
    if (backup.gameId === game.id && backup.reason !== 'damaged')
      await add('save', saves.location(backup.id));
  }
  return locations;
}
function cacheKey(game) {
  const id = game.id;
  return hash(
    JSON.stringify([
      1,
      id,
      game.installDir,
      game.executable,
      game.launchScript,
      game.winePrefix,
      game.protonCompatDataPath,
      game.firejail?.privateDir,
      game.wizardManaged,
    ])
  );
}
async function markUsageDirty(app, id) {
  if (!app || !id) return;
  try {
    const dir = path.join(app.getPath('userData'), 'disk-usage');
    if ((await fs.realpath(dir)) !== dir) throw invalid();
    const file = path.join(dir, hash(id) + '.dirty');
    const tmp = file + '.' + randomUUID();
    try {
      await fs.writeFile(tmp, randomUUID(), { flag: 'wx', mode: 0o600 });
      await fs.rename(tmp, file);
    } finally {
      await fs.rm(tmp, { force: true });
    }
  } catch (e) {
    if (e.code !== 'ENOENT') console.warn('Disk usage:', e.message);
  }
}
async function marker(dir, id) {
  return fs.readFile(path.join(dir, hash(id) + '.dirty'), 'utf8').catch((e) => {
    if (e.code !== 'ENOENT') throw e;
    return '';
  });
}
function createGameUsage({ app, readLibrary, folders, saves }) {
  const pending = new Map();
  async function load(game, games, key, refresh, cachedOnly = false) {
    const data = app.getPath('userData'),
      home = app.getPath('home');
    const dir = path.join(data, 'disk-usage');
    const file = path.join(dir, hash(game.id) + '.json');
    if (!refresh) {
      try {
        const result = JSON.parse(await fs.readFile(file, 'utf8'));
        if (
          result?.key === key &&
          Number.isSafeInteger(result.measuredAt) &&
          Number.isFinite(new Date(result.measuredAt).getTime()) &&
          Array.isArray(result.rows) &&
          result.rows.length > 0 &&
          result.rows.every(
            (row) => kinds.has(row?.kind) && Number.isSafeInteger(row.bytes) && row.bytes >= 0
          )
        ) {
          const total = result.rows.reduce((n, row) => n + row.bytes, 0);
          const volumes =
            Array.isArray(result.volumes) &&
            result.volumes.every(
              (v) => typeof v?.mount === 'string' && Number.isSafeInteger(v.bytes) && v.bytes >= 0
            ) &&
            result.volumes.reduce((n, v) => n + v.bytes, 0) === total
              ? result.volumes
              : [{ mount: '', bytes: total }];
          return {
            rows: result.rows,
            measuredAt: result.measuredAt,
            volumes,
            dirty: (result.marker ?? '') !== (await marker(dir, game.id)),
          };
        }
      } catch (error) {
        if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
      }
    }
    if (cachedOnly) return null;
    await fs.mkdir(dir, { recursive: true, mode: 0o700 });
    if ((await fs.realpath(dir)) !== dir) throw invalid();
    const stamp = await marker(dir, game.id);
    const locations = await locate(game, games, home, data, folders, saves);
    const { rows, volumes } = await measure(locations);
    if (!rows.length) return null;
    const result = { rows, volumes, measuredAt: Date.now(), dirty: stamp !== (await marker(dir, game.id)) };
    const tmp = file + '.' + randomUUID();
    try {
      await fs.writeFile(tmp, JSON.stringify({ key, marker: stamp, ...result }), { flag: 'wx', mode: 0o600 });
      await fs.rename(tmp, file);
    } finally {
      await fs.rm(tmp, { force: true });
    }
    return result;
  }
  const usage = async (id, refresh = false) => {
    const { games } = await readLibrary();
    const game = games.find((g) => g.id === id);
    if (!game) throw new Error('Nie znaleziono gry.');
    const key = cacheKey(game);
    if (refresh === 'cached') return load(game, games, key, false, true);
    if (refresh && pending.has(key)) await pending.get(key).catch(() => {});
    if (!pending.has(key)) {
      pending.set(
        key,
        load(game, games, key, refresh).finally(() => pending.delete(key))
      );
    }
    return pending.get(key);
  };
  usage.summary = async () => {
    const { games } = await readLibrary();
    const rows = [];
    for (let i = 0; i < games.length; i += 24) {
      rows.push(
        ...(await Promise.all(
          games.slice(i, i + 24).map(async (game) => {
            const result = await load(game, games, cacheKey(game), false, true).catch(() => null);
            return {
              id: game.id,
              name: game.name,
              bytes: result ? result.rows.reduce((sum, row) => sum + row.bytes, 0) : null,
              volumes: result?.volumes ?? [],
              dirty: !!result?.dirty,
              measuredAt: result?.measuredAt,
            };
          })
        ))
      );
    }
    return rows.sort((a, b) => (b.bytes ?? -1) - (a.bytes ?? -1));
  };
  return usage;
}
module.exports = { createGameUsage, markUsageDirty, measure };
