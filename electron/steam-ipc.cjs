const { scanSteam, validId, localArt } = require('./steam-local.cjs');
const { createSteamLaunch, backgroundClient, installation } = require('./steam-launch.cjs');
const { createSteamSessions } = require('./steam-sessions.cjs');
const { steamEffects } = require('./steam-effects.cjs');
const { createSteamUsage, createSteamSizeHistory } = require('./steam-usage.cjs');
const { accountStore } = require('./steam-auth.cjs');
const { steamNative } = require('./steam-native.cjs');
const { steamEstimates } = require('./steam-estimates.cjs');
const { downloadLogin } = require('./steam-download-login.cjs');
const path = require('node:path');
const fs = require('node:fs/promises');
const schemes = {
  play: 'rungameid',
  install: 'install',
  uninstall: 'uninstall',
  details: 'nav/games/details',
  // Hand off to the game's Steam page. Running or installing could also start the game.
  update: 'nav/games/details',
};
function combine(local, owned, connected = owned.length > 0) {
  const entries = new Map(owned.map((g) => [g.appId, { ...g, state: 'available' }]));
  for (const localGame of local) {
    const g = { ...localGame };
    delete g.install;
    if (!connected && !owned.length && g.localPlaytimeSeconds !== undefined)
      g.playtimeSeconds = g.localPlaytimeSeconds;
    delete g.localPlaytimeSeconds;
    const account = entries.get(g.appId);
    entries.set(g.appId, {
      ...account,
      ...g,
      name: g.name === 'Steam #' + g.appId && account ? account.name : g.name,
      lastPlayed: Math.max(g.lastPlayed || 0, account?.lastPlayed || 0),
    });
  }
  return [...entries.values()];
}
function registerSteam({
  app,
  ipcMain,
  shell,
  safeStorage,
  policy,
  dialog,
  uiText,
  scan = scanSteam,
  account,
  resolveHandler,
  playClient = backgroundClient,
  launchOptions,
  nativeOptions,
  sessionOptions,
  streamOptions,
  onStreamChanged = () => {},
  onChanged = () => {},
  onIdle = () => {},
  guardLaunch = (work) => work(),
}) {
  const directory = app.getPath('userData');
  const installSizes = createSteamSizeHistory(policy);
  const estimates = steamEstimates(policy);
  const portable = process.env.FLATPAK_ID === 'io.github.breathworklabs.WineRift';
  const store =
    account ||
    accountStore({
      dir: directory,
      open: (url) => shell.openExternal(url),
      safeStorage,
      policy,
      address: portable ? '' : require('../package.json').steamService || process.env.WINERIFT_STEAM_SERVICE,
    });
  let initialized,
    clientAvailable,
    scanning,
    current = { games: [], offline: [], failed: [], clients: [] },
    index = new Map(),
    revision = 0;
  const launch = createSteamLaunch({
    directory,
    home: app.getPath('home'),
    uiText,
    dialog,
    ...launchOptions,
  });
  const nativeAllowed = () =>
    !portable && process.platform === 'linux' && process.arch === 'x64' && !policy?.get?.()?.restricted;
  const login = downloadLogin({
    directory,
    safeStorage,
    accountId: () => store.snapshot().account.id,
    changed: () => {
      revision++;
      onChanged();
    },
  });
  const native = steamNative({
    directory,
    dialog,
    shell,
    uiText,
    launch,
    login,
    ...nativeOptions,
    changed: () => {
      revision++;
      onChanged();
      if (!native.busy()) onIdle();
    },
  });
  const sessions = createSteamSessions({
    directory,
    uiText,
    ...sessionOptions,
    changed: () => {
      revision++;
      onChanged();
    },
    idle: () => {
      stream.settle();
      onIdle();
    },
  });
  const configuring = new Set();
  let playerReady;
  const hasEffects = new Set();
  const effects = steamEffects({
    directory,
    uiText,
    directExe: launch.directExe,
    pick: (game) => launch.choose(game, false),
    getGame: async (id, write) => {
      if (portable || !index.has(id) || !validId(id) || !playerReady) throw Error('Unknown Steam game');
      await playerReady;
      await refresh();
      const game = current.games.find((g) => g.appId === id);
      if (write && (game?.playing || game?.state !== 'installed' || busy(id) || configuring.has(id)))
        throw Error(
          uiText(
            'Zamknij grę i zakończ aktualizacje w Steam.',
            'Close the game and finish updating it in Steam.'
          )
        );
      return game;
    },
    changed: effectsChanged,
  });
  function effectsChanged(id) {
    effects.invalidate(id);
    usage.invalidate(id);
    revision++;
    onChanged();
  }
  async function preparePlayer() {
    await refresh();
    playerReady ??= Promise.all([launch.ready(current.games), sessions.recover(current.games)]);
    await playerReady;
  }
  const stream = require('./steam-stream.cjs').steamStream({
    launch,
    sessions,
    guardLaunch,
    configuring,
    ...streamOptions,
    changed: () => {
      revision++;
      onChanged();
      onStreamChanged();
    },
    load: async () => {
      if (portable) throw Error('Steam unavailable');
      await preparePlayer();
      return current;
    },
  });
  function busy(id) {
    return (
      native.busy(id) ||
      sessions.busy(id) ||
      (id === undefined ? stream.running.size > 0 : stream.running.has('steam:' + id))
    );
  }
  async function scanEffects() {
    const active = current.games.filter((game) => game.install);
    for (let i = 0; i < active.length; i += 4) {
      await Promise.all(
        active.slice(i, i + 4).map(async (game) => {
          const detected = !!(await effects.detect(game))?.installed;
          if (hasEffects.has(game.appId) === detected) return;
          if (detected) hasEffects.add(game.appId);
          else hasEffects.delete(game.appId);
          revision++;
        })
      );
    }
  }
  function snapshot(issue) {
    const { account, owned } = store.snapshot();
    const games = combine(current.games, owned, !!account.id);
    const canInstall = nativeAllowed() && !!account.id;
    const nativeEntries = new Map(current.games.filter((g) => g.native).map((g) => [g.appId, g]));
    for (const game of games) {
      if (canInstall && game.state === 'available') game.canNative = true;
      if (game.native) {
        game.canNative = canInstall && owned.some((g) => g.appId === game.appId);
        if (game.state === 'installed') {
          game.needsSetup = !launch.nativeConfigured(nativeEntries.get(game.appId));
          if (launch.withSteam(nativeEntries.get(game.appId))) game.withSteam = true;
          game.direct = true;
        }
      }
      if (game.state === 'available') game.previousInstall = installSizes.previous(game.appId);
      if (game.canNative && (game.state === 'available' || game.transfer?.paused))
        game.installSizes = estimates.get(game.appId);
      const timer = sessions.state(game.appId);
      Object.assign(game, timer);
      if (stream.running.has('steam:' + game.appId)) {
        game.streaming = true;
        game.tracking ||= 'running';
      }
      if (timer.tracking === 'running') game.playing = true;
      if (game.runtime !== 'linux' && launch.mode(game.appId) === 'direct') game.direct = true;
      if (hasEffects.has(game.appId) && ['installed', 'update', 'updating'].includes(game.state))
        game.reshade = true;
      const last = timer.playSessions?.at(-1)?.startedAt;
      if (last) game.lastPlayed = Math.max(game.lastPlayed || 0, last);
    }
    index = new Map(games.map((g) => [g.appId, g]));
    return {
      revision,
      account,
      games,
      offline: current.offline,
      failed: current.failed.length,
      issue,
      nativeJob: native.active(),
      downloadLogin: nativeAllowed() ? login.status() : undefined,
      clientAvailable,
    };
  }
  async function refresh() {
    if (portable) return;
    if (!scanning)
      scanning = scan(
        app.getPath('home'),
        current.games.filter((g) => !g.native)
      )
        .then((result) => (nativeAllowed() ? native.scan(result) : result))
        .then(async (result) => {
          await installSizes.observe(result.games);
          if (JSON.stringify(result) !== JSON.stringify(current)) {
            current = result;
            revision++;
          }
        })
        .finally(() => {
          scanning = undefined;
        });
    return scanning;
  }
  async function loadEstimates() {
    if (!nativeAllowed()) return;
    const { account, owned } = store.snapshot();
    if (account.id && owned.length && (await estimates.observe(current.clients, owned))) revision++;
  }
  ipcMain.handle('steam-library:list', async (_, last) => {
    initialized ??= Promise.all([
      store.initialize(),
      nativeAllowed() && login.initialize(),
      hasClient()
        .then((found) => {
          clientAvailable = found;
        })
        .catch(() => {}),
    ]);
    await Promise.all([initialized, !portable && preparePlayer()]);
    if (!portable) await Promise.all([scanEffects(), loadEstimates()]);
    if (last === revision) return null;
    return snapshot();
  });
  ipcMain.handle('steam-library:account', async (_, action) => {
    if (!['sync', 'connect', 'cancel', 'disconnect', 'forget-download'].includes(action))
      throw Error('Invalid Steam action');
    if (['connect', 'disconnect', 'forget-download'].includes(action) && native.busy())
      throw Error(
        uiText(
          'Poczekaj na zakończenie instalacji lub ją anuluj.',
          'Finish or cancel the installation first.'
        )
      );
    if (action === 'forget-download' && !nativeAllowed()) throw Error('Invalid Steam action');
    // Preview and source builds share a profile, even when only one can download directly.
    const canForget = nativeAllowed() || (!portable && policy.accountsEnabled === true);
    if (action === 'forget-download' || (action === 'disconnect' && canForget)) {
      await login.forget();
      if (action === 'forget-download') return snapshot();
    }
    const before = store.snapshot().account.id;
    const result = await store.update(action);
    if (action !== 'disconnect' && canForget && before && before !== store.snapshot().account.id)
      await login.forget();
    if (action === 'disconnect') estimates.clear();
    else if (action !== 'cancel') await loadEstimates();
    revision++;
    return snapshot(result.issue);
  });
  ipcMain.handle('steam-library:estimate', async (_, id) => {
    const game = index.get(id);
    const { account, owned } = store.snapshot();
    if (
      !nativeAllowed() ||
      !validId(id) ||
      !game?.canNative ||
      !account.id ||
      !owned.some((g) => g.appId === id) ||
      !(game.state === 'available' || (game.native && game.transfer?.paused)) ||
      busy(id) ||
      !policy?.get?.().metadata
    )
      return false;
    if (!(await estimates.lookup(id))) return false;
    revision++;
    onChanged();
    return true;
  });
  ipcMain.handle('steam-library:cover', (_, id, kind) => {
    if (!index.has(id)) return null;
    return localArt(current.clients, id, kind);
  });
  ipcMain.handle('steam-library:launch', async (_, id, action, value) => {
    if (
      portable ||
      !validId(id) ||
      !index.has(id) ||
      !playerReady ||
      !['options', 'choose', 'save'].includes(action)
    )
      throw Error('Invalid Steam launch settings');
    await playerReady;
    await refresh();
    const game = current.games.find((g) => g.appId === id);
    if (
      !game?.install ||
      (!game.native && game.runtime === 'linux') ||
      !['installed', 'update'].includes(game.state)
    )
      throw Error(uiText('Odśwież bibliotekę Steam.', 'Refresh your Steam library.'));
    if (action === 'options') return launch.options(game);
    if (game.playing || busy(id) || configuring.has(id))
      throw Error(
        uiText(
          'Poczekaj na zakończenie gry lub zapisu zmian.',
          'Wait for the game to exit or the changes to be saved.'
        )
      );
    configuring.add(id);
    try {
      if (action === 'choose') return await launch.choose(game);
      await launch.save(game, value);
      effects.invalidate(id);
      revision++;
      onChanged();
      return snapshot();
    } finally {
      configuring.delete(id);
    }
  });
  ipcMain.handle('steam-library:effects', (_, id, action) => {
    if (!['info', 'choose'].includes(action)) throw Error('Invalid Steam ReShade request');
    return effects.info(id, action === 'choose');
  });
  const usage = createSteamUsage(directory);
  ipcMain.handle('steam-library:usage', async (_, id, mode) => {
    if (portable || !validId(id) || !index.has(id) || ![true, false, 'cached'].includes(mode))
      throw Error('Invalid Steam measurement');
    if (mode !== 'cached') await refresh();
    const game = current.games.find((g) => g.appId === id);
    try {
      return await usage(
        game && { ...game, playing: game.playing || sessions.state(id).tracking === 'running' },
        mode
      );
    } catch {
      throw Error(uiText('Nie udało się zmierzyć plików gry Steam.', 'Could not measure Steam game files.'));
    }
  });
  async function hasClient() {
    return !!(resolveHandler ? await resolveHandler() : app.getApplicationNameForProtocol?.('steam://'));
  }
  async function requireClient() {
    if (!(await hasClient()))
      throw Error(
        uiText('Brak klienta Steam obsługującego ten link.', 'No Steam client is registered for this link.')
      );
  }
  const mayRemove = (id) => !sessions.busy(id) && !configuring.has(id) && !stream.running.has('steam:' + id);
  ipcMain.handle('steam-library:native', async (_, id, action, value, remember = false) => {
    if (!nativeAllowed() || !validId(id) || !index.has(id) || !playerReady)
      throw Error('Unknown Steam entry');
    if (action === 'status') return native.status(id);
    if (action === 'cancel') return native.cancel(id);
    await playerReady;
    await refresh();
    const { account, owned } = store.snapshot();
    const remote = account.id && owned.find((g) => g.appId === id);
    const local = current.games.find((g) => g.appId === id);
    const partial = local?.native && local.state === 'installing' && local.transfer?.paused;
    if ((local && !partial) || busy(id) || configuring.has(id))
      throw Error(
        uiText('Stan gry się zmienił. Odśwież bibliotekę.', 'Game state changed. Refresh the library.')
      );
    if (action === 'discard' && partial) return native.remove(id, () => mayRemove(id));
    if (action === 'options' && (remote || partial) && typeof value === 'boolean') {
      const options = await native.options(id, value);
      const client = await hasClient().catch(() => false);
      if (clientAvailable !== client) {
        clientAvailable = client;
        revision++;
        onChanged();
      }
      return { ...options, client };
    }
    if (
      action !== 'start' ||
      !remote ||
      typeof remember !== 'boolean' ||
      !['windows', 'linux'].includes(value)
    )
      throw Error(
        uiText('Odśwież bibliotekę połączonego konta Steam.', 'Refresh the connected Steam library.')
      );
    if (native.busy())
      throw Error(uiText('Inna instalacja jest w toku.', 'Another installation is running.'));
    const result = await native.start(remote, value, remember);
    effects.invalidate(id);
    usage.invalidate(id);
    await refresh();
    return result;
  });
  ipcMain.handle('steam-library:action', async (_, id, action) => {
    const queue = action === 'downloads';
    if (portable || (!(queue && id === null) && (!validId(id) || !index.has(id))))
      throw Error('Unknown Steam entry');
    if (queue) {
      if (id !== null && index.get(id)?.native) throw Error('Use the WineRift download panel');
      await requireClient();
      await shell.openExternal('steam://open/downloads');
      return true;
    }
    await refresh();
    const game = combine(current.games, store.snapshot().owned).find((g) => g.appId === id);
    if (!game) throw Error(uiText('Odśwież bibliotekę Steam.', 'Refresh your Steam library.'));
    if (action === 'folder') {
      const entry = current.games.find((g) => g.appId === id);
      if (entry?.native) await installation(entry);
      else if (
        !entry?.install ||
        (await fs.realpath(entry.install)) !== entry.install ||
        path.dirname(entry.install) !== path.join(entry.library, 'steamapps', 'common')
      )
        throw Error('Invalid installation');
      if (await shell.openPath(entry.install))
        throw Error(uiText('Nie udało się otworzyć folderu.', 'Could not open folder.'));
      return true;
    }
    if (typeof action !== 'string' || !Object.hasOwn(schemes, action)) throw Error('Invalid Steam action');
    if (
      (['play', 'uninstall', 'update', 'install'].includes(action) && (busy(id) || configuring.has(id))) ||
      (action === 'update' && (game.state !== 'update' || game.playing)) ||
      (action === 'play' && (game.state !== 'installed' || game.playing)) ||
      (action === 'install' && game.state !== 'available') ||
      (action === 'uninstall' && (!['installed', 'update'].includes(game.state) || game.playing))
    )
      throw Error(
        uiText('Stan gry się zmienił. Odśwież bibliotekę.', 'Game state changed. Refresh the library.')
      );
    const uri = 'steam://' + schemes[action] + '/' + id;
    if (game.native && action === 'uninstall') {
      const removed = await native.remove(id, () => mayRemove(id));
      if (removed) {
        effects.invalidate(id);
        usage.invalidate(id);
        await refresh();
      }
      return removed ? 'removed' : false;
    }
    if (action === 'play') {
      if (!playerReady) throw Error('Steam library not ready');
      await playerReady;
      const entry = current.games.find((g) => g.appId === id);
      await installation(entry);
      if (configuring.has(id) || native.busy(id))
        throw Error(uiText('Poczekaj na zapis zmian.', 'Wait for settings to be saved.'));
      return guardLaunch(() =>
        sessions.start(entry, async () => {
          if (entry.native || (entry.runtime !== 'linux' && launch.mode(id) === 'direct'))
            return launch.direct(entry, current.clients);
          await requireClient();
          return playClient(id, uri, (url) => shell.openExternal(url));
        })
      );
    }
    await requireClient();
    if (action === 'uninstall') {
      const result = await dialog.showMessageBox({
        type: 'warning',
        defaultId: 1,
        cancelId: 1,
        buttons: [uiText('Odinstaluj przez Steam', 'Uninstall via Steam'), uiText('Anuluj', 'Cancel')],
        message: game.name,
        detail: uiText(
          'Przekazać Steamowi prośbę o odinstalowanie gry ze wspólnego dysku?',
          'Ask Steam to uninstall this game from the shared drive?'
        ),
      });
      if (result.response !== 0) return false;
      await refresh();
      const latest = current.games.find((g) => g.appId === id);
      if (
        busy(id) ||
        configuring.has(id) ||
        latest?.playing ||
        !['installed', 'update'].includes(latest?.state)
      )
        throw Error(
          uiText('Stan gry się zmienił. Odśwież bibliotekę.', 'Game state changed. Refresh the library.')
        );
    }
    await shell.openExternal(uri);
    return true;
  });
  return {
    effects,
    effectsChanged,
    async effectsSources(excluding) {
      const sources = [];
      for (const game of current.games) {
        if (
          game.appId === excluding ||
          game.playing ||
          sessions.busy(game.appId) ||
          game.state !== 'installed'
        )
          continue;
        const status = await effects.detect(game);
        if (!status?.installed || !status.exe) continue;
        const target = effects.bind(game, status.exe);
        sources.push({ id: target.key, name: game.name + ' · Steam', executable: status.exe });
      }
      return sources;
    },
    busy,
    installing: native.busy,
    stream,
    cancel: () => {
      native.cancel();
      sessions.stop();
      store.cancel();
    },
    async clear() {
      installSizes.clear();
      estimates.clear();
      const result = await store.update('clear');
      revision++;
      return snapshot(result.issue);
    },
  };
}
module.exports = { registerSteam, combine };
