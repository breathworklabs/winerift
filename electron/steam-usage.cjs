const fs = require('node:fs/promises');
const path = require('node:path');
const { directPath } = require('./steam-launch.cjs');
const { measure } = require('./game-usage.cjs');
const { validId } = require('./steam-local.cjs');

// Only accept a locally discovered installation. Never accept paths from the renderer.
async function measureSteam(game, directory) {
  const root = path.join(game.library, 'steamapps');
  const id = String(game.appId);
  if (
    !validId(game.appId) ||
    !path.isAbsolute(root) ||
    path.dirname(game.install) !== path.join(root, 'common') ||
    (await fs.realpath(game.install)) !== game.install ||
    !(await fs.lstat(game.install)).isDirectory()
  )
    throw Error('Invalid installation');

  const locations = new Map([[game.install, 'installation']]);
  let partial = false;
  for (const [kind, dir] of [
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
module.exports = { createSteamUsage };
