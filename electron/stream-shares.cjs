const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

// A Steam key cannot double as a local game ID. Never send the EXE or the
// per-configuration binding over the network.
const steamId = (id) =>
  typeof id === 'string' && /^steam:[1-9]\d{0,9}$/.test(id) && Number(id.slice(6)) <= 0xffffffff;
const localId = (id) => typeof id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,199}$/.test(id);
const startable = (g) => localId(g.id) && (g.launchScript || g.executable);
function androidKey(game) {
  if (steamId(game.id)) return game.id.replace(':', '-');
  if (path.basename(game.executable || '').toLowerCase() === 'davethediver.exe') return 'dave';
  return game.id
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .slice(0, 64);
}

function shareStore(dir, readLibrary, serializeLibrary, steam) {
  const file = path.join(dir, 'streaming.json');
  async function selected() {
    try {
      const current = JSON.parse(await fs.readFile(file, 'utf8'));
      if (
        current.version !== 1 ||
        !Array.isArray(current.ids) ||
        current.ids.length > 64 ||
        !current.ids.every(
          (id) =>
            localId(id) ||
            (steamId(id) &&
              typeof current.bindings?.[id] === 'string' &&
              /^[a-f0-9-]{36}$/.test(current.bindings[id]))
        )
      )
        throw Error('Nieprawidłowa lista udostępnionych gier.');
      return new Map(current.ids.map((id) => [id, steamId(id) ? current.bindings[id] : null]));
    } catch (e) {
      if (e.code === 'ENOENT') return new Map();
      throw e;
    }
  }
  async function save(ids) {
    const tmp = file + '.' + randomUUID();
    try {
      const bindings = Object.fromEntries([...ids].filter(([id]) => steamId(id)));
      await fs.mkdir(dir, { recursive: true, mode: 0o700 });
      await fs.writeFile(tmp, JSON.stringify({ version: 1, ids: [...ids.keys()], bindings }) + '\n', {
        mode: 0o600,
        flag: 'wx',
        flush: true,
      });
      await fs.rename(tmp, file);
    } finally {
      await fs.rm(tmp, { force: true }).catch(() => {});
    }
  }
  async function shared() {
    const ids = await selected();
    if (!ids.size) return [];
    const games = (await readLibrary()).games;
    const published = games.filter((g) => ids.has(g.id) && startable(g));
    const steamIds = [...ids.keys()].filter(steamId);
    if (steam && steamIds.length) {
      const extra = await steam.entries(steamIds);
      for (const g of extra) {
        if (
          steamId(g.id) &&
          ids.get(g.id) === g.binding &&
          !games.some((other) => androidKey(other) === androidKey(g))
        )
          published.push(g);
      }
    }
    return published;
  }
  function update(id, enable) {
    return serializeLibrary(async () => {
      const ids = await selected();
      const { games } = await readLibrary();
      const next = new Map(
        [...ids].filter(([key]) => steamId(key) || games.some((g) => g.id === key && startable(g)))
      );
      // A changed EXE/runtime invalidates its original grant. An offline drive
      // retains the choice but is excluded from publication until it returns.
      const steamIds = [...next.keys()].filter(steamId);
      if (steamIds.length && steam) {
        const bindings = await steam.bindings();
        for (const key of steamIds) if (bindings.get(key) !== next.get(key)) next.delete(key);
      }
      if (id !== undefined) {
        if (typeof enable !== 'boolean' || !(localId(id) || steamId(id)))
          throw Error('Nieprawidłowy wybór gry.');
        if (!enable && ids.has(id)) next.delete(id);
        else {
          const game = steamId(id)
            ? (await steam?.entries([id]))?.find((g) => g.id === id)
            : games.find((g) => g.id === id);
          if (!game) throw Error('Nieprawidłowy wybór gry.');
          if (enable) {
            if (!startable(game) && !(steamId(id) && game.binding)) throw Error('Brak pliku startowego gry.');
            if (
              androidKey(game) === 'probe' ||
              games.some((g) => g.id !== id && androidKey(g) === androidKey(game)) ||
              [...next.keys()].some(
                (key) => steamId(key) && key !== id && androidKey({ id: key }) === androidKey(game)
              )
            )
              throw Error('Identyfikator gry na Androidzie nie jest unikalny.');
            next.set(id, steamId(id) ? game.binding : null);
            if (next.size > 64) throw Error('Możesz udostępnić do 64 gier.');
          }
        }
      }
      if (next.size !== ids.size || [...next].some(([key, binding]) => ids.get(key) !== binding))
        await save(next);
      return [...next.keys()];
    });
  }
  return {
    shared,
    list: () => update(),
    set(id, enable) {
      if (typeof id !== 'string') return Promise.reject(Error('Nieprawidłowy wybór gry.'));
      return update(id, enable);
    },
  };
}

module.exports = { shareStore, androidKey, steamId };
