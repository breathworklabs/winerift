const { app, BrowserWindow, ipcMain, dialog, shell, Menu } = require('electron');
app.setDesktopName('wine-game-manager.desktop');
const fs = require('node:fs/promises');
const path = require('node:path');
// XWayland lets us verify the exact output before a streamed game is allowed to start.
if (
  process.platform === 'linux' &&
  require('node:fs').existsSync(path.join(app.getPath('userData'), 'sunshine.json'))
)
  app.commandLine.appendSwitch('ozone-platform', 'x11');
const { gameBinary } = require('./unreal-exe.cjs');

let steamMetadata;
async function getSteamMetadata() {
  if (!steamMetadata) steamMetadata = import('../src/metadata.ts');
  return steamMetadata;
}

const running = new Map();
const modStore = require('./mods.cjs').storeFor(app.getPath('userData'), app.getPath('home'));
const wizardSessions = require('./wizard-sessions.cjs').createWizardSessions(
  path.join(app.getPath('userData'), 'wizard-installations.json')
);
let uiLanguage = 'pl';
ipcMain.on('ui:set-language', (_event, language) => {
  if (language === 'pl' || language === 'en') uiLanguage = language;
});
const uiText = (pl, en) => (uiLanguage === 'en' ? en : pl);
const { readLibrary, writeLibraryUnlocked, serializeLibrary, DATA_FILE } =
  require('./library.cjs').registerLibrary({
    app,
    ipcMain,
    async beforeEdit(previous, next) {
      if (!next && (playtime.pending(previous.id) || running.has(previous.id)))
        throw Error(
          uiText(
            'Zakończ grę i zapisz czas gry przed usunięciem.',
            'Stop the game and save its playtime before removal.'
          )
        );
      await saves.ensureReady(previous.id);
    },
  });
const build = require('../package.json');
const policy = require('./integrations.cjs').integrations(
  app.getPath('userData'),
  globalThis.fetch,
  400,
  build.libraryIntegrations === false,
  build.accountIntegrations
);
const steamLibrary = require('./steam-ipc.cjs').registerSteam({
  app,
  ipcMain,
  shell,
  dialog,
  safeStorage: require('electron').safeStorage,
  onChanged: () => {
    if (desktopWindow && !desktopWindow.isDestroyed())
      desktopWindow.webContents.send('steam-library:changed');
  },
  onStreamChanged: () => onSessionsChanged(),
  onIdle: () => {
    if (!BrowserWindow.getAllWindows().length) onSessionsChanged();
  },
  guardLaunch: (work) => gate.launch(work)(),
  policy,
  uiText,
});
ipcMain.handle('privacy:get', () => ({ ...policy.get(), root: require('./wizard-runtime.cjs').defaultRoot }));
ipcMain.handle('privacy:save', async (_event, prefs) => {
  const hadCache = policy.get().cache;
  const result = policy.save(prefs);
  if (hadCache && !result.cache)
    await Promise.all([policy.clearLookups(), steamLibrary.clear(), stores.clear({ artwork: false })]);
  if (!result.hltb && steamMetadata) (await steamMetadata).resetMetadataSession();
  return result;
});
ipcMain.handle('privacy:clear', async () => {
  await policy.clear();
  await stores.clear();
  await steamLibrary.clear();
});
require('./image-cache-ipc.cjs').registerImageCacheIpc(ipcMain, policy);
const { registerReshadeIpc } = require('./reshade-ipc.cjs');
const { graphicsGate, registerGraphics } = require('./graphics.cjs');
const gate = graphicsGate();
async function verifyGameStopped() {
  const status = await require('./reshade-process-guard.cjs').inspectWineActivity();
  if (status.uncertain)
    throw new Error(
      uiText('Nie udało się sprawdzić aktywnych procesów.', 'Unable to verify running processes.')
    );
  if (status.active || running.size || steamLibrary.busy()) {
    const processes = status.processes.slice(0, 8).map((p) => p.comm + ' (PID ' + p.pid + ')');
    if (!processes.length) processes.push(...[...running.values()].map((s) => 'PID ' + s.pid));
    throw new Error(
      uiText('Zamknij aktywne procesy gry', 'Close active game processes') + ' — ' + processes.join(', ')
    );
  }
  return true;
}
require('./wizard-runtime.cjs').loadRoot?.(app.getPath('userData'), app.getPath('home'));
require('./runtime-manager.cjs').registerRuntimes({
  app,
  ipcMain,
  dialog,
  shell,
  gate,
  uiText,
  verifyGameStopped,
});
const saves = require('./save-backups.cjs').createSaveStore(app.getPath('userData'), app.getPath('home'));
require('./mod-ipc.cjs').registerMods({
  app,
  ipcMain,
  dialog,
  shell,
  gate,
  store: modStore,
  saves,
  readLibrary,
  verifyGameStopped,
  uiText,
});
registerReshadeIpc(ipcMain, {
  steamLibrary,
  presetLibrary: path.join(app.getPath('userData'), 'presets'),
  verifyGameStopped,
  guardWrite: gate.write,
});
registerGraphics(ipcMain, {
  app,
  readLibrary,
  verifyGameStopped,
  gate,
  presetLibrary: path.join(app.getPath('userData'), 'presets'),
});

const snapshots = require('./library-history.cjs');
ipcMain.handle('library:history', () => snapshots.history(DATA_FILE()));
ipcMain.handle(
  'library:restore',
  gate.write(async (_, id) =>
    serializeLibrary(async () => {
      const file = DATA_FILE();
      const data = await snapshots.snapshot(file, id);
      let preview;
      try {
        const before = await readLibrary();
        const { added, removed, changed } = snapshots.compare(before, data);
        preview = [
          [uiText('Dodane', 'Added'), added],
          [uiText('Usunięte', 'Removed'), removed],
          [uiText('Zmienione', 'Changed'), changed],
        ]
          .map(
            ([title, names]) =>
              title +
              ' (' +
              names.length +
              ')  ' +
              names.slice(0, 8).join(', ') +
              (names.length > 8 ? ' …' : '')
          )
          .join('\n');
      } catch {
        preview = uiText('Nie można porównać uszkodzonej biblioteki.', 'Cannot compare the damaged library.');
      }
      const answer = await dialog.showMessageBox({
        type: 'warning',
        defaultId: 1,
        cancelId: 1,
        message: uiText('Przywrócić bibliotekę?', 'Restore the library?'),
        detail:
          new Date(Number(id.slice(0, 16))).toLocaleString() +
          ' · ' +
          data.games.length +
          uiText(
            ' gier. Zmieni to wpisy, ustawienia i czas gry. Pliki gier pozostaną na dysku.',
            ' games. Entries, settings and playtime will change. Game files will stay on disk.'
          ) +
          '\n\n' +
          preview,
        buttons: [uiText('Przywróć', 'Restore'), uiText('Anuluj', 'Cancel')],
      });
      if (answer.response !== 0) return false;
      if (!(await verifyGameStopped()))
        throw new Error('Zamknij gry, Wine, Proton i Firejail przed zmianą zapisów.');
      if (playtime.outstanding().length)
        throw new Error(uiText('Najpierw ponów zapis czasu gry.', 'Retry saving playtime first.'));
      await saves.ensureReady();
      await snapshots.saveLibraryFile(file, data, { restore: true });
      return true;
    })
  )
);
const services = {
  app,
  ipcMain,
  dialog,
  shell,
  BrowserWindow,
  gate,
  uiText,
  running,
  readLibrary,
  writeLibraryUnlocked,
  serializeLibrary,
  wizardSessions,
};
const stores = require('./store-ipc.cjs').registerStores({
  ...services,
  policy,
  safeStorage: require('electron').safeStorage,
  verifyGameStopped,
  notify(library, jobs) {
    if (desktopWindow && !desktopWindow.isDestroyed())
      desktopWindow.webContents.send('stores:changed', library, jobs);
  },
});
services.stores = stores;
require('./installation-ipc.cjs').registerInstallations(services);
require('./storage.cjs').registerStorage({ ...services, modStore, saves, verifyGameStopped });
require('./save-ipc.cjs').registerSaves({
  modStore,
  ...services,
  saves,
  verifyGameStopped,
  pendingPlaytime: (id) => playtime.pending(id),
});
const { recoverGames, playtime, launchStream } = require('./launch-ipc.cjs').registerLaunch({
  ...services,
  onSessionsChanged,
  saves,
  modStore,
  DATA_FILE,
  inspectLaunch,
});
let desktopWindow;
const streaming = require('./streaming.cjs').registerStreaming({
  ...services,
  launchStream,
  steam: steamLibrary.stream,
  desktop: () => desktopWindow,
});
require('./retroid.cjs').registerRetroid({
  ...services,
  saves,
  verifyGameStopped,
  DATA_FILE,
  playtime,
  streaming,
});
async function sourceReShade(game) {
  let exe = game.executable;
  if (!exe && game.launchScript) {
    const scriptsDir = await fs.realpath(path.join(app.getPath('home'), '.local/bin'));
    const script = await fs.realpath(game.launchScript);
    if (!script.startsWith(scriptsDir + path.sep) || (await fs.stat(script)).size > 256000) return null;
    exe = require('./script-profile.cjs').inspectLaunchScript(
      await fs.readFile(script, 'utf8')
    ).executablePathHint;
  }
  if (!exe) return null;
  exe = await gameBinary(exe);
  const api = await import('../src/main/reshade.ts');
  const status = await api.inspectReShade(exe);
  if (!status.installed) return null;
  const dir = path.dirname(exe),
    ini = await fs.readFile(path.join(dir, 'ReShade.ini'), 'utf8');
  const match = ini.match(/^\s*CurrentPresetPath\s*=\s*(.*?)\s*$/im);
  const presetName = (match?.[1] || 'ReShadePreset.ini').replace(/^\.\\/, '');
  if (
    !presetName ||
    presetName.includes('/') ||
    presetName.includes('\\') ||
    path.extname(presetName).toLowerCase() !== '.ini'
  )
    return null;
  const preset = path.join(dir, presetName),
    dll = path.join(dir, status.proxy),
    shaders = path.join(dir, 'reshade-shaders');
  for (const file of [preset, dll, path.join(shaders, 'Shaders'), path.join(shaders, 'Textures')])
    await fs.access(file);
  return { preset, dll, shaders };
}
const { isSteamTarget } = require('./steam-effects.cjs');
async function reshadeGame(games, id, write = false) {
  return isSteamTarget(id) ? steamLibrary.effects.resolve(id, write) : games.find((g) => g.id === id);
}
ipcMain.handle('reshade:source-games', async (_event, targetId) => {
  const library = await readLibrary(),
    results = [];
  const target = await reshadeGame(library.games, targetId);
  const { binaryBits } = await import('../src/main/reshade.ts');
  if (!target?.executable) return [];
  const bits = await binaryBits(await gameBinary(target.executable));
  if (!bits) return [];
  const candidates = [...library.games];
  if (isSteamTarget(targetId)) candidates.push(...(await steamLibrary.effectsSources(target.appId)));
  for (const game of candidates) {
    if (game.id === targetId) continue;
    try {
      const source = await sourceReShade(game);
      if (
        source &&
        path.dirname(source.dll) !== path.dirname(target.executable) &&
        (await binaryBits(source.dll, true)) === bits
      )
        results.push({ id: game.id, name: game.name });
    } catch {}
  }
  return results;
});
ipcMain.handle(
  'reshade:copy-from-game',
  gate.write(async (_event, targetId, sourceId, proxy) =>
    serializeLibrary(async () => {
      const library = await readLibrary(),
        target = await reshadeGame(library.games, targetId, true),
        source = await reshadeGame(library.games, sourceId);
      if (!target || !source || target.id === source.id || !target.executable || target.launchScript)
        throw new Error(
          'Automatyczna instalacja wymaga gry uruchamianej bezpośrednio przez Wine i innej gry źródłowej.'
        );
      const assets = await sourceReShade(source);
      if (!assets)
        throw new Error('Nie znaleziono kompletnej instalacji ReShade i aktywnego presetu w grze źródłowej.');
      const api = await import('../src/main/reshade.ts');
      const targetExe = await gameBinary(target.executable);
      if ((await api.inspectReShade(targetExe)).installed)
        throw new Error('ReShade jest już wykryty w tej grze.');
      for (const name of ['ReShade.ini', 'ReShadePreset.ini'])
        if (
          await fs
            .access(path.join(path.dirname(targetExe), name))
            .then(() => true)
            .catch(() => false)
        )
          throw new Error(`Istnieje już ${name}. Użyj instalacji ręcznej, aby zachować obecną konfigurację.`);
      await api.installReShade(
        targetExe,
        assets.dll,
        assets.shaders,
        { verifyGameStopped },
        assets.preset,
        proxy
      );
      if (isSteamTarget(targetId)) steamLibrary.effectsChanged(target.appId);
      return { source: source.name };
    })
  )
);
ipcMain.handle('reshade:choose-file', async (_event, kind) => {
  if (!['preset', 'dll', 'shaders'].includes(kind)) throw new Error('Nieprawidłowy rodzaj pliku.');
  const options =
    kind === 'shaders'
      ? { properties: ['openDirectory'] }
      : {
          properties: ['openFile'],
          filters:
            kind === 'dll'
              ? [{ name: uiText('Biblioteka DLL', 'DLL library'), extensions: ['dll'] }]
              : [{ name: 'Preset INI', extensions: ['ini'] }],
        };
  const result = await dialog.showOpenDialog(options);
  return result.canceled ? null : (result.filePaths[0] ?? null);
});
ipcMain.handle('game:choose-executable', async () => {
  const result = await dialog.showOpenDialog({
    title: uiText('Wybierz plik EXE gry', 'Choose game EXE'),
    properties: ['openFile'],
    filters: [{ name: uiText('Program Windows', 'Windows program'), extensions: ['exe'] }],
  });
  return result.canceled ? null : (result.filePaths[0] ?? null);
});
ipcMain.handle('game:detect-versions', (_event, ids) =>
  require('./game-version.cjs').detectVersions(ids, readLibrary, app.getPath('home'), policy.gameCache)
);
ipcMain.handle('game:detect-version', async (_event, id, refresh) => {
  const library = await readLibrary();
  const game = library.games.find((item) => item.id === id);
  if (!game) throw new Error('Nie znaleziono gry.');
  return require('./game-version.cjs').detectLibraryVersion(
    game,
    app.getPath('home'),
    refresh === true ? undefined : policy.gameCache
  );
});
if (process.env.FLATPAK_ID === 'io.github.breathworklabs.WineRift') {
  const portable = require('./flatpak.cjs');
  const data = process.env.XDG_DATA_HOME;
  ipcMain.handle('portable:list', () => portable.discover(data));
  ipcMain.handle(
    'portable:add',
    gate.write((_, file) =>
      serializeLibrary(async () => {
        const library = await readLibrary();
        const game = await portable.prepare(data, file, library.games);
        library.games.push(game);
        await writeLibraryUnlocked(library, library.revision);
      })
    )
  );
}
function steamArtwork(appId) {
  if (!Number.isSafeInteger(appId) || appId <= 0) throw Error('Invalid Steam AppID');
  return policy.lookup('images', ['artwork', appId], async (request) =>
    (await getSteamMetadata()).getSteamArtwork(appId, undefined, request)
  );
}
ipcMain.handle('images:artwork', (_event, appId) => steamArtwork(appId));
const searchKey = (query) => ['search', query.normalize('NFKC').trim().toLowerCase()];
ipcMain.handle('metadata:steam-search', async (_event, query) => {
  if (typeof query !== 'string' || query.length > 200) throw new Error('Nieprawidłowa fraza wyszukiwania.');
  return policy.lookup('metadata', searchKey(query), async (request) =>
    (await getSteamMetadata()).searchSteamGames(query, undefined, request)
  );
});
ipcMain.handle('metadata:steam-details', async (_event, appId) => {
  if (!Number.isSafeInteger(appId) || appId <= 0) throw new Error('Nieprawidłowy Steam AppID.');
  const details = await policy.lookup('metadata', ['details', appId], async (request) =>
    (await getSteamMetadata()).getSteamGame(appId, undefined, request, false)
  );
  if (!details || !policy.get().images) return details;
  return { ...details, ...(await steamArtwork(appId)) };
});
ipcMain.handle('metadata:steam-news', async (_event, appId) => {
  if (!Number.isSafeInteger(appId) || appId <= 0) throw new Error('Nieprawidłowy Steam AppID.');
  return policy.run('news', appId, async (request) =>
    (await import('../src/updates.ts')).fetchSteamNews(appId, undefined, request)
  );
});
ipcMain.handle('metadata:hltb-search', (_event, query) => {
  if (typeof query !== 'string' || query.length > 200) throw Error('Invalid query');
  return policy.lookup('hltb', searchKey(query), async (request) =>
    (await getSteamMetadata()).searchHowLongToBeat(query, undefined, request)
  );
});
ipcMain.handle('link:open', async (_event, rawUrl) => {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error('Nieprawidłowy link.');
  }
  if (
    url.protocol !== 'https:' ||
    ![
      'store.steampowered.com',
      'steamdb.info',
      'steamcommunity.com',
      'steamstore-a.akamaihd.net',
      'howlongtobeat.com',
    ].includes(url.hostname)
  )
    throw new Error('Ten adres nie jest obsługiwany.');
  await shell.openExternal(url.toString());
});

async function inspectLaunch(game) {
  return require('./game-preflight.cjs').inspectGame(game);
}

ipcMain.handle(
  'game:install-dependency',
  gate.write(async (_, id, key) =>
    serializeLibrary(async () => {
      const game = (await readLibrary()).games.find((item) => item.id === id);
      if (!game) throw new Error('Nie znaleziono zapisanej gry.');
      return require('./dependency-install.cjs').install(game, key, {
        verifyStopped: verifyGameStopped,
        confirm: async (name, prefix) => {
          const answer = await dialog.showMessageBox({
            type: 'question',
            message: game.name + ' — ' + name,
            detail:
              uiText(
                'Pobrać pakiet z Microsoft i uruchomić Winetricks w zapisanym prefixie gry? Zmiana jest natychmiastowa. Anulowanie edycji profilu jej nie cofnie.',
                'Download from Microsoft and run Winetricks in the saved game prefix? Changes apply immediately and cancelling profile edits will not undo them.'
              ) +
              '\n\n' +
              prefix,
            buttons: [uiText('Zainstaluj', 'Install'), uiText('Anuluj', 'Cancel')],
            defaultId: 1,
            cancelId: 1,
          });
          return answer.response === 0;
        },
      });
    })
  )
);

ipcMain.handle('game:dependencies', async (_event, id) => {
  const game = (await readLibrary()).games.find((item) => item.id === id);
  if (!game) throw new Error('Nie znaleziono zapisanej gry.');
  return require('./profile-dependencies.cjs').checkDependencies(game);
});

ipcMain.handle('game:preflight', async (_event, id) => {
  const game = (await readLibrary()).games.find((item) => item.id === id);
  if (!game) throw new Error('Nie znaleziono zapisanej gry.');
  return inspectLaunch(game);
});

ipcMain.handle('game:repair-exe', async (_event, id) => {
  const result = await dialog.showOpenDialog({
    title: uiText('Wybierz plik EXE gry', 'Choose game EXE'),
    properties: ['openFile'],
    filters: [{ name: uiText('Program Windows', 'Windows program'), extensions: ['exe'] }],
  });
  if (result.canceled || !result.filePaths[0]) return null;
  return serializeLibrary(async () => {
    const library = await readLibrary();
    const game = library.games.find((item) => item.id === id);
    if (!game?.wizardManaged || game.launchScript) throw new Error('Nie znaleziono zapisanej gry.');
    if (running.has(id)) throw new Error('Ta gra jest już śledzona jako uruchomiona.');
    const executable = await fs.realpath(result.filePaths[0]);
    if (game.installDir && !executable.startsWith((await fs.realpath(game.installDir)) + path.sep)) {
      throw new Error('Wybierz plik EXE z katalogu tej instalacji.');
    }
    const updated = { ...game, executable, workingDir: path.dirname(executable) };
    const checks = await inspectLaunch(updated);
    if (!checks.find((item) => item.key === 'exe')?.ok || path.extname(executable).toLowerCase() !== '.exe') {
      throw new Error('Wybrany plik nie jest plikiem EXE.');
    }
    Object.assign(game, updated);
    await writeLibraryUnlocked(library, library.revision);
    return readLibrary();
  });
});

const inspectCatalog = require('./catalog-facts.cjs').catalogFacts({
  readLibrary,
  home: app.getPath('home'),
  policy,
  modStore,
});
ipcMain.handle('library:catalog-facts', (_event, requests) => inspectCatalog(requests));
ipcMain.handle('game:script-profile', async (_event, id) => {
  const game = (await readLibrary()).games.find((item) => item.id === id);
  if (!game?.launchScript) throw new Error('Gra nie ma skryptu uruchamiającego.');
  return require('./script-profile.cjs').readScriptProfile(game.launchScript, app.getPath('home'));
});
function onSessionsChanged() {
  tools.updateTray();
  streaming.sessionsChanged();
  if (!running.size && !steamLibrary.busy() && !BrowserWindow.getAllWindows().length && app.isReady()) {
    if (playtime.outstanding().some((e) => e.volatile)) openWindow();
    else if (!gate.busy()) app.quit();
  }
}
function openWindow() {
  const win = desktopWindow;
  if (!win) {
    createWindow();
    return;
  }
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}
const tools = require('./desktop-tools.cjs').registerDesktop({ ...services, playtime, openWindow, saves });
function createWindow() {
  const state = require('./window-state.cjs').windowState(app, require('electron').screen);
  const win = new BrowserWindow({
    ...state.bounds,
    icon: path.join(__dirname, '../public/icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      // Paired console commands and desktop shortcuts must still work while minimized.
      // With throttling off, document.hidden alone doesn't reflect the native window.
      backgroundThrottling: false,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  desktopWindow = win;
  const publishVisibility = () => {
    if (!win.isDestroyed()) win.webContents.send('ui:visibility', win.isVisible() && !win.isMinimized());
  };
  win.webContents.on('did-finish-load', publishVisibility);
  for (const event of ['hide', 'show', 'minimize', 'restore']) win.on(event, publishVisibility);
  win.on('closed', () => {
    if (desktopWindow === win) desktopWindow = undefined;
  });
  state.track(win);
  win.on('close', (event) => {
    if (gate.busy() || stores.busy() || steamLibrary.installing()) {
      event.preventDefault();
      dialog.showMessageBoxSync(win, {
        type: 'warning',
        message: uiText(
          'Trwa instalacja, kopiowanie lub zmiana plików. Poczekaj na zakończenie albo anuluj operację w aplikacji.',
          'Installation, copying or file changes are in progress. Wait for completion or cancel inside the app.'
        ),
      });
    } else if (playtime.outstanding().some((e) => e.volatile)) {
      const answer = dialog.showMessageBoxSync(win, {
        type: 'warning',
        defaultId: 0,
        cancelId: 0,
        buttons: [uiText('Wróć', 'Go back'), uiText('Zamknij mimo to', 'Close anyway')],
        message: uiText(
          'Czas gry jest tylko w pamięci. Zamknięcie spowoduje jego utratę.',
          'Unsaved playtime is only in memory. Closing will lose it.'
        ),
      });
      if (answer !== 1) event.preventDefault();
    }
  });
  // External links go through the allowlisted IPC handler, never the privileged UI.
  win.webContents.on('will-prevent-unload', (event) => {
    const answer = dialog.showMessageBoxSync(win, {
      type: 'warning',
      defaultId: 0,
      cancelId: 0,
      message: uiText(
        'Masz niezapisane zmiany. Zamknąć okno i je odrzucić?',
        'Discard unsaved changes and close the window?'
      ),
      buttons: [uiText('Wróć', 'Go back'), uiText('Odrzuć i zamknij', 'Discard and close')],
    });
    if (answer === 1) event.preventDefault();
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  win.webContents.session.setPermissionRequestHandler((_contents, _permission, respond) => respond(false));
  require('./mouse-back.cjs').bindElectronMouseBack(win);
  if (!app.isPackaged && process.env.VITE_DEV_SERVER_URL) win.loadURL(process.env.VITE_DEV_SERVER_URL);
  else win.loadFile(path.join(__dirname, '../dist/index.html'));
}
app.whenReady().then(async () => {
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }
  app.on('before-quit', steamLibrary.cancel);
  app.on('before-quit', stores.stop);
  app.on('second-instance', (_, argv) => {
    if (streaming.handle(argv)) return;
    openWindow();
    tools.requestGame(argv);
  });
  tools.requestGame(process.argv);
  app.on('window-all-closed', () => {
    if (!running.size && !steamLibrary.busy()) app.quit();
  });
  Menu.setApplicationMenu(null);
  const presetDir = path.join(app.getPath('userData'), 'presets');
  await fs.mkdir(presetDir, { recursive: true });
  for (const [name, file] of Object.entries({
    Domyślny: 'default-preset',
    Vivid: 'default-preset',
    Natural: 'natural',
    Balanced: 'balanced',
    Sharp: 'sharp',
  })) {
    try {
      await fs.copyFile(
        path.join(__dirname, '../assets', file + '.ini'),
        path.join(presetDir, name + '.ini'),
        fs.constants.COPYFILE_EXCL
      );
    } catch (error) {
      if (error.code !== 'EEXIST') console.error('Nie można przygotować presetu:', name, error);
    }
  }
  try {
    await wizardSessions.recover();
  } catch (error) {
    console.error('Nie można odzyskać sesji kreatora:', error);
  }
  await recoverGames();
  await tools.init();
  try {
    const library = await readLibrary();
    const interrupted = await saves.pendingGames(library.games);
    const stopped = await verifyGameStopped().catch(() => false);
    for (const game of library.games) {
      if (interrupted.has(game.id)) {
        try {
          if (stopped && (await saves.recover(game)))
            await require('./game-usage.cjs').markUsageDirty(app, game.id);
          await saves.ensureReady(game.id);
        } catch (error) {
          console.warn(error.message);
          dialog.showErrorBox(
            game.name,
            uiText(
              'Nie ukończono przywracania zapisów. Zamknij gry i uruchom ponownie WineRift. Jeśli problem się powtórzy, sprawdź pliki zapisów.',
              'Save recovery incomplete. Close games and restart WineRift. If this persists, inspect your save files.'
            )
          );
          continue;
        }
      }
      if (stopped && game.wizardManaged)
        await modStore.recover(game).catch((error) => console.warn(error.message));
    }
  } catch (e) {
    console.warn(e.message);
  }
  if (!streaming.handle(process.argv)) createWindow();
});
