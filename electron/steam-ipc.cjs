const { scanSteam, validId, localArt } = require('./steam-local.cjs');
const { createSteamLaunch, backgroundClient, installation } = require('./steam-launch.cjs');
const { createSteamSessions } = require('./steam-sessions.cjs');
const { steamEffects } = require('./steam-effects.cjs');
const { createSteamUsage } = require('./steam-usage.cjs');
const { accountStore } = require('./steam-auth.cjs');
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
  sessionOptions,
  streamOptions,
  onStreamChanged = () => {},
  onChanged = () => {},
  onIdle = () => {},
  guardLaunch = (work) => work(),
}) {
  const directory = app.getPath('userData');
  const portable = process.env.FLATPAK_ID === 'io.github.breathworklabs.WineRift';
  const store =
    account ||
    accountStore({
      dir: directory,
      open: (url) => shell.openExternal(url),
      safeStorage,
      policy,
      address: portable ? '' : process.env.WINERIFT_STEAM_SERVICE || require('../package.json').steamService,
    });
  let initialized,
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
    playerReady ??= Promise.all([launch.ready(), sessions.recover(current.games)]);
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
      sessions.busy(id) || (id === undefined ? stream.running.size > 0 : stream.running.has('steam:' + id))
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
    for (const game of games) {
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
    return { revision, account, games, offline: current.offline, failed: current.failed.length, issue };
  }
  async function refresh() {
    if (portable) return;
    if (!scanning)
      scanning = scan(app.getPath('home'), current.games)
        .then((result) => {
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
  ipcMain.handle('steam-library:list', async (_, last) => {
    initialized ??= store.initialize();
    await Promise.all([initialized, !portable && preparePlayer()]);
    if (!portable) await scanEffects();
    if (last === revision) return null;
    return snapshot();
  });
  ipcMain.handle('steam-library:account', async (_, action) => {
    if (!['sync', 'connect', 'cancel', 'disconnect'].includes(action)) throw Error('Invalid Steam action');
    const result = await store.update(action);
    revision++;
    return snapshot(result.issue);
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
    if (!game?.install || game.runtime === 'linux' || !['installed', 'update'].includes(game.state))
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
  async function requireClient() {
    const handler = resolveHandler ? await resolveHandler() : app.getApplicationNameForProtocol('steam://');
    if (!handler)
      throw Error(
        uiText('Brak klienta Steam obsługującego ten link.', 'No Steam client is registered for this link.')
      );
  }
  ipcMain.handle('steam-library:action', async (_, id, action) => {
    const queue = action === 'downloads';
    if (portable || (!(queue && id === null) && (!validId(id) || !index.has(id))))
      throw Error('Unknown Steam entry');
    if (queue) {
      await requireClient();
      await shell.openExternal('steam://open/downloads');
      return true;
    }
    await refresh();
    const game = combine(current.games, store.snapshot().owned).find((g) => g.appId === id);
    if (!game) throw Error(uiText('Odśwież bibliotekę Steam.', 'Refresh your Steam library.'));
    if (action === 'folder') {
      const entry = current.games.find((g) => g.appId === id);
      if (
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
      (['play', 'uninstall', 'update'].includes(action) && (busy(id) || configuring.has(id))) ||
      (action === 'update' && (game.state !== 'update' || game.playing)) ||
      (action === 'play' && (game.state !== 'installed' || game.playing)) ||
      (action === 'install' && game.state !== 'available') ||
      (action === 'uninstall' && (!['installed', 'update'].includes(game.state) || game.playing))
    )
      throw Error(
        uiText('Stan gry się zmienił. Odśwież bibliotekę.', 'Game state changed. Refresh the library.')
      );
    const uri = 'steam://' + schemes[action] + '/' + id;
    if (action === 'play') {
      if (!playerReady) throw Error('Steam library not ready');
      await playerReady;
      const entry = current.games.find((g) => g.appId === id);
      await installation(entry);
      if (configuring.has(id))
        throw Error(uiText('Poczekaj na zapis zmian.', 'Wait for settings to be saved.'));
      return guardLaunch(() =>
        sessions.start(entry, async () => {
          if (entry.runtime !== 'linux' && launch.mode(id) === 'direct')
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
    stream,
    cancel: () => {
      sessions.stop();
      store.cancel();
    },
    async clear() {
      const result = await store.update('clear');
      revision++;
      return snapshot(result.issue);
    },
  };
}
module.exports = { registerSteam, combine };
