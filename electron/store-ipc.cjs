const fs = require('node:fs/promises');
const path = require('node:path');
const { provider, loginUrls, loginCode, save, read, digest } = require('./store-tools.cjs');
const { identity, epicLibrary, gogLibrary, inspect } = require('./store-catalog.cjs');
const { install, verifyTarget } = require('./store-install.cjs');
const names = ['gog', 'epic'];
function registerStores(services) {
  const { app, ipcMain, shell, policy, safeStorage, gate, readLibrary, verifyGameStopped, notify, uiText } =
    services;
  const root = path.join(app.getPath('userData'), 'stores');
  const disabled = policy.get().restricted || process.env.FLATPAK_ID === 'io.github.breathworklabs.WineRift';
  const make = services.provider || provider;
  const cleanup = new Map();
  const clients = Object.fromEntries(names.map((k) => [k, make(root, k, safeStorage)]));
  const catalog = { epic: [], gog: [] },
    accounts = { epic: {}, gog: {} },
    busy = new Set();
  const cacheFile = (k) => path.join(root, k, 'owned.json');
  const archive = (id) => path.join(root, 'profiles', digest(id) + '.json');
  const queueFile = path.join(root, 'queue.json');
  const find = (id) => catalog.epic.find((g) => g.id === id) || catalog.gog.find((g) => g.id === id);
  let jobs = [],
    active,
    controller,
    ready,
    revision = 0,
    changing = Promise.resolve();
  const unavailable = () => {
    throw Error(
      uiText('Połącz konto i odśwież bibliotekę.', 'Connect your account and refresh the library.')
    );
  };
  function check(k) {
    if (disabled || !names.includes(k)) unavailable();
  }
  function publicJobs() {
    return jobs.map(({ entry, action, state, progress, error }) => ({
      id: entry.id,
      name: entry.name,
      action,
      state,
      progress,
      error,
    }));
  }
  function snapshot() {
    return {
      enabled: !disabled,
      revision,
      accounts,
      games: [...catalog.gog, ...catalog.epic],
      jobs: publicJobs(),
    };
  }
  function change(library = false) {
    revision++;
    notify(library);
  }
  // One CLI per store owns the temporary session. User actions take priority over estimates.
  const estimates = new Map();
  async function interrupt(k) {
    const task = estimates.get(k);
    if (task) {
      task.controller.abort();
      await task.done.catch(() => {});
    }
  }
  async function exclusive(k, fn) {
    check(k);
    if (busy.has(k))
      throw Error(
        uiText('Poczekaj na zakończenie operacji sklepu.', 'Wait for the store operation to finish.')
      );
    busy.add(k);
    try {
      await interrupt(k);
      return await fn(clients[k]);
    } finally {
      busy.delete(k);
    }
  }
  const userKey = (k) => clients[k].user?.account_id || clients[k].user?.user_id;
  function account(k) {
    const c = clients[k],
      u = c.user;
    return {
      name: u?.displayName || u?.username || String(userKey(k) || ''),
      connected: !!userKey(k),
      remembered: c.remembered,
    };
  }
  async function load() {
    if (disabled) return;
    for (const k of names) {
      const client = clients[k];
      await client.restore().catch(() => {
        accounts[k].error = true;
      });
      Object.assign(accounts[k], account(k));
      if (!policy.get().cache) {
        await clear(k);
        continue;
      }
      const cache = await read(cacheFile(k), null).catch(() => null);
      if (cache?.owner && cache.owner === userKey(k) && Array.isArray(cache.games)) {
        catalog[k] = cache.games.filter((g) => g.store === k && g.id === identity(k, g.key).id);
        accounts[k].synced = cache.synced;
      }
    }
    const data = await read(queueFile, []);
    jobs = data.map((j) => {
      const e = j.entry;
      if (e.id !== identity(e.store, e.key).id || !['install', 'update', 'repair'].includes(j.action))
        throw Error('Invalid download queue');
      return { ...j, state: 'paused' };
    });
  }
  function init() {
    return (ready ??= load());
  }
  async function clear(k) {
    await fs.rm(cacheFile(k), { force: true });
    if (!busy.has(k) && !estimates.has(k)) await clients[k].clearCache();
  }
  function parseOutput(raw) {
    try {
      return JSON.parse(raw);
    } catch {
      throw Error('Invalid store response');
    }
  }
  async function sync(k, client) {
    if (!userKey(k)) unavailable();
    try {
      const rows =
        k === 'epic'
          ? epicLibrary(parseOutput(await client.run(['list', '--third-party', '--json'])))
          : await gogLibrary(parseOutput(await client.run(['auth'])), catalog.gog);
      const entries = new Map(rows.map((row) => [row.id, row]));
      if (k === 'gog')
        for (const game of (await readLibrary()).games) {
          const entry = entries.get(game.id);
          if (!entry) continue;
          try {
            entry.version = (await inspect(client, entry)).version;
          } catch {
            /* unknown is not an update */
          }
        }
      catalog[k] = [...entries.values()];
      accounts[k] = { ...account(k), synced: Date.now() };
      if (policy.get().cache)
        await save(
          cacheFile(k),
          JSON.stringify({ owner: userKey(k), games: catalog[k], synced: accounts[k].synced })
        );
      else await fs.rm(cacheFile(k), { force: true });
    } catch (e) {
      accounts[k] = { ...accounts[k], ...account(k), error: true };
      throw e;
    }
  }
  async function accountAction(k, action, input) {
    return exclusive(k, async (client) => {
      try {
        if (action === 'disconnect') {
          await client.forget();
          await clear(k);
          catalog[k] = [];
          accounts[k] = {};
          return;
        }
        if (action === 'open') {
          await client.run(['--version'], { download: true });
          await shell.openExternal(loginUrls[k]);
          return;
        }
        if (action === 'login') {
          if (userKey(k)) throw Error('Disconnect the current account first');
          await client.run(['auth'], { code: loginCode(k, input) });
        } else if (action !== 'sync') unavailable();
        await sync(k, client);
      } finally {
        change();
      }
    });
  }
  function persist() {
    const data = JSON.stringify(jobs);
    changing = changing.catch(() => {}).then(() => save(queueFile, data));
    return changing;
  }
  async function pump() {
    if (active) return;
    const job = jobs.find((j) => j.state === 'queued');
    if (!job) return;
    active = job;
    controller = new AbortController();
    const { signal } = controller;
    job.state = 'running';
    job.error = undefined;
    change();
    try {
      const { store, id } = job.entry;
      if (!find(id) || job.owner !== userKey(store)) unavailable();
      await exclusive(store, (client) =>
        gate.write(async () => {
          await verifyGameStopped();
          const report = (patch) => {
            job.progress = { ...job.progress, ...patch };
            notify(false, publicJobs());
          };
          await (services.install || install)({
            job,
            client,
            signal,
            report,
            persist,
            services,
            archive: archive(id),
          });
        })()
      );
      jobs = jobs.filter((j) => j !== job);
    } catch (err) {
      job.state = signal.aborted ? 'paused' : 'failed';
      job.error = signal.aborted ? undefined : err.message;
    } finally {
      active = null;
      controller = null;
      try {
        await persist();
      } catch {
        job.error = 'Queue write failed';
      }
      change(true);
      void pump();
    }
  }
  async function command(id, action, options) {
    const job = jobs.find((j) => j.entry.id === id);
    if (job) {
      if (action === 'pause') {
        if (active === job) controller.abort();
        else job.state = 'paused';
      } else if (action === 'cancel' && active !== job) jobs = jobs.filter((j) => j !== job);
      else if (action === 'resume' && active !== job) job.state = 'queued';
      else throw Error('Invalid queue operation');
    } else {
      const entry = find(id);
      if (
        !entry ||
        entry.unsupported ||
        !userKey(entry.store) ||
        !['install', 'update', 'repair'].includes(action)
      )
        unavailable();
      const { root: base, runtime, dlcs, language, network, favorite } = options || {};
      jobs.push({
        entry,
        action,
        owner: userKey(entry.store),
        options: { root: base, runtime, dlcs, language, network, favorite: favorite === true },
        state: 'queued',
      });
    }
    await persist();
    change();
    void pump();
  }
  const artwork = require('./store-art.cjs').storeArt(root, find, readLibrary);
  function sizePath(game) {
    return path.join(root, game.store, 'sizes', game.id + '.json');
  }
  async function rememberSize(game, info) {
    const data = {
      disk: info.disk,
      download: info.download,
      languagesSize: info.languagesSize,
      languages: info.languages,
      version: info.version,
      checked: Date.now(),
    };
    await save(sizePath(game), JSON.stringify(data)).catch(() => {});
    return data;
  }
  async function estimate(id) {
    const owned = find(id);
    const game = owned || (await readLibrary()).games.find((g) => g.id === id)?.store;
    if (!game || game.unsupported || game.id !== identity(game.store, game.key).id) return null;
    const k = game.store;
    const saved = await read(sizePath(game), null).catch(() => null);
    if (
      saved &&
      saved.checked > Date.now() - 7 * 86400000 &&
      (!game.version || saved.version === game.version)
    )
      return saved;
    if (!owned || !userKey(k) || find(id) !== game) return null;
    if (busy.has(k) || estimates.has(k)) return { deferred: true };
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]);
    const done = inspect(clients[k], game, signal)
      .then((info) => rememberSize(game, info))
      .catch(() => (controller.signal.aborted ? { deferred: true } : null))
      .finally(() => estimates.delete(k));
    estimates.set(k, { controller, done });
    return done;
  }
  const handlers = {
    estimate,
    list: () => snapshot(),
    account: accountAction,
    command,
    cover: artwork.cover,
    info: async (id) => {
      const game = find(id);
      if (!game) unavailable();
      if (active?.entry.store === game.store) return { version: game.version, dlcs: 0, deferred: true };
      const info = await exclusive(game.store, async (c) => {
        const result = await inspect(c, game);
        await rememberSize(game, result);
        return result;
      });
      game.version = info.version;
      change();
      return info;
    },
  };
  for (const [action, handler] of Object.entries(handlers))
    ipcMain.handle('stores:' + action, async (_event, ...args) => {
      if (disabled && action !== 'list') unavailable();
      await init();
      return handler(...args);
    });
  async function launch(game) {
    await init();
    const { store: k, key, language } = game.store;
    check(k);
    await verifyTarget(game);
    if (jobs.some((j) => j.entry.id === game.id)) throw Error('Dokończ pobieranie gry.');
    if (k === 'gog') return [];
    const online = !!game.firejail?.network;
    return exclusive(k, async (client) => {
      if (online && (!client.user || !find(game.id))) unavailable();
      if (!online && !client.user) return [];
      const result = parseOutput(
        await client.run([
          'launch',
          key,
          '--json',
          '--no-wine',
          '--language',
          language,
          ...(online ? [] : ['--offline']),
        ])
      );
      if (path.resolve(result.game_directory) !== game.installDir) throw Error('Invalid Epic path');
      if (
        !game.executable.startsWith(game.installDir + path.sep) ||
        (await fs.realpath(game.executable)) !== game.executable
      )
        throw Error('Invalid Epic executable');
      const args = [...result.game_parameters, ...result.egl_parameters];
      for (const [index, arg] of args.entries()) {
        if (!arg.startsWith('-epicovt=')) continue;
        const file = arg.slice(9);
        if (
          path.dirname(file) !== path.join(client.config, 'tmp') ||
          !file.endsWith('.ovt') ||
          (await fs.realpath(file)) !== file
        )
          throw Error('Invalid Epic ownership file');
        const name = '.winerift-' + require('node:crypto').randomUUID() + '.ovt';
        const target = path.join(game.firejail.privateDir, name);
        try {
          await fs.copyFile(file, target, fs.constants.COPYFILE_EXCL);
          cleanup.set(game.id, target);
          await fs.chmod(target, 0o600);
        } finally {
          await fs.rm(file, { force: true });
        }
        args[index] =
          '-epicovt=' +
          path.join(game.firejail.enabled ? app.getPath('home') : game.firejail.privateDir, name);
      }
      return args;
    });
  }
  async function removing(game, reuse) {
    await init();
    await verifyTarget(game);
    const { store, key } = game.store;
    if (busy.has(store) || jobs.some((j) => j.entry.id === game.id)) throw Error('Dokończ pobieranie gry.');
    await save(archive(game.id), JSON.stringify({ ...game, store: { ...game.store, reuse } }));
    return async () => {
      if (store === 'epic')
        await exclusive(store, (c) => c.run(['-y', 'uninstall', key, '--keep-files', '--skip-uninstaller']));
      else await fs.rm(path.join(clients.gog.config, 'heroic_gogdl', 'manifests', key), { force: true });
    };
  }
  return {
    launch,
    async release(id) {
      const file = cleanup.get(id);
      if (file) {
        cleanup.delete(id);
        await fs.rm(file, { force: true }).catch(() => {});
      }
    },
    removing,
    clear: ({ artwork: removeArt = true } = {}) =>
      Promise.all([
        ...names.map(clear),
        removeArt && artwork.clear(),
        ...(removeArt
          ? names.map(async (k) => {
              await interrupt(k);
              await fs.rm(path.join(root, k, 'sizes'), { recursive: true, force: true });
            })
          : []),
      ]),
    stop: () => {
      controller?.abort();
      for (const task of estimates.values()) task.controller.abort();
    },
    busy: () => !!active || busy.size > 0,
  };
}
module.exports = { registerStores };
