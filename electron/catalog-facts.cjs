const fs = require('node:fs/promises');
const path = require('node:path');
const { digest } = require('./store-tools.cjs');
const { scriptFile, inspectLaunchScript } = require('./script-profile.cjs');
const { gameBinary } = require('./unreal-exe.cjs');

function stamp(stat) {
  return [stat.dev, stat.ino, stat.mode, stat.size, stat.mtimeNs, stat.ctimeNs].join(':');
}

async function effectStamp(exe) {
  const dir = path.dirname(exe);
  // These are the files that determine inspectReShade().installed, including
  // both possible proxies and the managed installation marker.
  const files = [exe, 'dxgi.dll', 'd3d9.dll', 'ReShade.ini', '.steam-reshade-backup/installed'];
  const stamps = await Promise.all(
    files.map(async (name) => {
      try {
        const stat = await fs.lstat(path.resolve(dir, name), { bigint: true });
        if (!stat.isFile()) return null;
        return stamp(stat);
      } catch (error) {
        if (error.code === 'ENOENT') return '-';
        throw error;
      }
    })
  );
  if (stamps[0] === '-' || stamps.includes(null)) return;
  return digest(JSON.stringify([exe, stamps]));
}

// Display hints only. Launch, editing and every ReShade write resolve live files.
function catalogFacts({
  readLibrary,
  home,
  policy,
  modStore,
  inspect = async (file) => (await import('../src/main/reshade.ts')).inspectReShade(file),
  parse = inspectLaunchScript,
}) {
  async function profile(game, cache, generation) {
    const { script, stat } = await scriptFile(game.launchScript, home);
    const key = ['catalog-script-v1', game.id];
    const version = digest(JSON.stringify([script, stamp(stat)]));
    const saved = await cache?.get(key);
    const validPath = (v) =>
      v === undefined || (typeof v === 'string' && path.isAbsolute(v) && !v.includes('\0'));
    if (
      saved?.version === version &&
      ['wine', 'proton', 'unknown'].includes(saved.runtime) &&
      validPath(saved.gameHome) &&
      validPath(saved.executablePathHint)
    )
      return saved;
    const { runtime, executablePathHint, gameHome } = parse(await fs.readFile(script, 'utf8'));
    const result = { version, runtime, executablePathHint, gameHome };
    await cache?.put(key, result, generation);
    return result;
  }
  async function effect(game, exe, cache, generation) {
    const file = await gameBinary(exe);
    const key = ['catalog-reshade-v1', game.id];
    const version = cache && (await effectStamp(file).catch(() => undefined));
    if (version) {
      const saved = await cache.get(key);
      if (saved?.version === version && typeof saved.installed === 'boolean') return saved.installed;
    }
    const { installed } = await inspect(file);
    if (version) await cache.put(key, { version, installed }, generation);
    return installed;
  }
  return async (requests) => {
    if (
      !Array.isArray(requests) ||
      requests.length > 32 ||
      requests.some(
        (r) => typeof r?.id !== 'string' || r.id.length > 200 || typeof r.offline !== 'boolean'
      ) ||
      new Set(requests.map((r) => r.id)).size !== requests.length
    )
      throw Error('Invalid catalog request');
    const cache = policy.gameCache;
    const generation = cache?.generation;
    const library = new Map((await readLibrary()).games.map((g) => [g.id, g]));
    const result = [];
    async function read({ id, offline }) {
      const game = library.get(id);
      if (!game) return { incomplete: true };
      const fact = {};
      const unavailable = () => {
        fact.incomplete = true;
      };
      const hint = game.launchScript ? await profile(game, cache, generation).catch(unavailable) : null;
      const exe = game.executable || hint?.executablePathHint;
      fact.runtime = hint?.runtime;
      fact.directory = exe || hint?.gameHome;
      if (!offline && exe && path.isAbsolute(exe) && /\.exe$/i.test(exe))
        fact.reshade = await effect(game, exe, cache, generation).catch(unavailable);
      if (!offline && game.wizardManaged && !game.launchScript && game.firejail?.enabled) {
        // The filter only needs the enabled flag, not a full mod conflict and save scan.
        fact.mods = await modStore
          .read(id)
          .then(({ mods }) => mods.some((m) => m.enabled))
          .catch(unavailable);
      }
      return fact;
    }
    for (let i = 0; i < requests.length; i += 4)
      result.push(...(await Promise.all(requests.slice(i, i + 4).map(read))));
    return result;
  };
}
module.exports = { catalogFacts };
