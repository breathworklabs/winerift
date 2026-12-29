const fs = require('node:fs/promises');
const path = require('node:path');
const { directPath } = require('./steam-launch.cjs');
const { measure } = require('./game-usage.cjs');
const { validId } = require('./steam-local.cjs');
const { location } = require('./steam-native.cjs');

// Only accept a locally discovered installation. Never accept paths from the renderer.
async function measureSteam(game, directory) {
  const root = path.join(game.library, 'steamapps');
  const id = String(game.appId);
  if (
    !validId(game.appId) ||
    !path.isAbsolute(root) ||
    !(game.native
      ? game.install === location(game.library, game.appId).install
      : path.dirname(game.install) === path.join(root, 'common')) ||
    (await fs.realpath(game.install)) !== game.install ||
    !(await fs.lstat(game.install)).isDirectory()
  )
    throw Error('Invalid installation');

  const locations = new Map([[game.install, 'installation']]);
  let partial = false;
  for (const [kind, dir] of game.native
    ? []
    : [
        ['compatdata', 'compatdata'],
        ['shadercache', 'shadercache'],
        ['workshop', 'workshop/content'],
      ]) {
    const folder = path.join(root, dir, id);
    try {
      const stat = await fs.lstat(folder);
      if (stat.isDirectory() && (await fs.realpath(folder)) === folder) locations.set(folder, kind);
      else partial = true;
    } catch (error) {
      if (error.code !== 'ENOENT') partial = true;
    }
  }
  if (directory) {
    const direct = directPath(directory, game.appId);
    try {
      if ((await fs.lstat(direct)).isDirectory() && (await fs.realpath(direct)) === direct)
        locations.set(direct, 'direct');
      else partial = true;
    } catch (e) {
      if (e.code !== 'ENOENT') partial = true;
    }
  }
  const { rows } = await measure(locations);
  if (!rows.some((row) => row.kind === 'installation')) throw Error('Missing installation');
  return { rows, partial, dirty: game.state === 'updating' || !!game.playing, measuredAt: Date.now() };
}

// Unlike the Wine library, Steam changes files outside of the app. Keep results in
// this process only and expire them on manifest changes or after a short interval.
function createSteamUsage(directory) {
  const cache = new Map();
  const read = async (game, mode) => {
    if (!game?.install || !['installed', 'update', 'updating'].includes(game.state)) return null;
    const { appId, install, bytes, state, buildId, lastUpdated, lastPlayed, playing } = game;
    const key = JSON.stringify([install, bytes, state, buildId, lastUpdated, lastPlayed, playing]);
    const previous = cache.get(appId);
    if (previous?.key === key) {
      if (previous.pending) return previous.pending;
      if (mode !== true && Date.now() - previous.result.measuredAt < 5 * 60 * 1000) return previous.result;
    }
    if (mode === 'cached') return null;
    const entry = { key, pending: measureSteam(game, directory) };
    cache.set(appId, entry);
    try {
      entry.result = await entry.pending;
      return entry.result;
    } catch (error) {
      if (cache.get(appId) === entry) cache.delete(appId);
      throw error;
    } finally {
      delete entry.pending;
    }
  };
  read.invalidate = (id) => cache.delete(id);
  return read;
}
// Steam's ownership list has no package sizes. Keep completed local manifests
// separate from live disk usage and download progress.
function createSteamSizeHistory(policy) {
  const key = ['steam-install-sizes'];
  const day = 86400000;
  const rows = new Map();
  let loaded;
  const fresh = (time) => Number.isSafeInteger(time) && time <= Date.now() && Date.now() - time < 7 * day;
  const validBytes = (bytes) => Number.isSafeInteger(bytes) && bytes > 0;
  async function observe(games) {
    const cache = policy?.gameCache;
    if (!cache) return;
    const { generation } = cache;
    if (loaded !== generation) {
      const saved = await cache.get(key);
      if (cache !== policy.gameCache || cache.generation !== generation) return;
      rows.clear();
      if (Array.isArray(saved))
        for (const row of saved) {
          if (!validId(row?.appId) || !validBytes(row.bytes) || !fresh(row.checked)) continue;
          rows.set(row.appId, { bytes: row.bytes, checked: row.checked });
        }
      loaded = generation;
    }
    let changed = false;
    const now = Date.now();
    for (const { appId, bytes, state } of games) {
      if (state !== 'installed' || !validId(appId) || !validBytes(bytes)) continue;
      const old = rows.get(appId);
      if (old?.bytes === bytes && now - old.checked < day) continue;
      rows.set(appId, { bytes, checked: now });
      changed = true;
    }
    if (changed) {
      for (const [id, row] of rows) if (!fresh(row.checked)) rows.delete(id);
      await cache.put(
        key,
        Array.from(rows, ([appId, row]) => ({ appId, ...row })),
        generation
      );
    }
  }
  function previous(appId) {
    const row = rows.get(appId);
    if (loaded === policy?.gameCache?.generation && fresh(row?.checked)) return row;
  }
  function clear() {
    rows.clear();
    loaded = undefined;
  }
  return { observe, previous, clear };
}
module.exports = { createSteamUsage, createSteamSizeHistory };
