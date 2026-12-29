const { contextBridge, ipcRenderer, webUtils } = require('electron');

let visible = true;
const visibilityListeners = new Set();
ipcRenderer.on('ui:visibility', (_event, next) => {
  visible = next;
  for (const listener of visibilityListeners) listener(next);
});

contextBridge.exposeInMainWorld('gameManager', {
  onWindowVisibility(callback) {
    visibilityListeners.add(callback);
    callback(visible);
    return () => visibilityListeners.delete(callback);
  },
  stores: {
    list: () => ipcRenderer.invoke('stores:list'),
    account: (store, action, code) => ipcRenderer.invoke('stores:account', store, action, code),
    info: (id, refresh) => ipcRenderer.invoke('stores:info', id, refresh === true),
    estimate: (id) => ipcRenderer.invoke('stores:estimate', id),
    command: (id, action, options) => ipcRenderer.invoke('stores:command', id, action, options),
    cover: (id, kind) => ipcRenderer.invoke('stores:cover', id, kind),
    onChange(callback) {
      const notify = (_, library, jobs) => callback(library, jobs);
      ipcRenderer.on('stores:changed', notify);
      return () => ipcRenderer.removeListener('stores:changed', notify);
    },
  },
  steamLibrary:
    process.env.FLATPAK_ID === 'io.github.breathworklabs.WineRift'
      ? undefined
      : {
          list: (revision) => ipcRenderer.invoke('steam-library:list', revision),
          account: (action) => ipcRenderer.invoke('steam-library:account', action),
          cover: (id, kind) => ipcRenderer.invoke('steam-library:cover', id, kind),
          usage: (id, mode) => ipcRenderer.invoke('steam-library:usage', id, mode),
          estimate: (id) => ipcRenderer.invoke('steam-library:estimate', id),
          action: (id, action) => ipcRenderer.invoke('steam-library:action', id, action),
          installOptions: (id, pick) => ipcRenderer.invoke('steam-library:native', id, 'options', pick),
          installNative: (id, platform, remember = false) =>
            ipcRenderer.invoke('steam-library:native', id, 'start', platform, remember),
          installStatus: (id) => ipcRenderer.invoke('steam-library:native', id, 'status'),
          cancelInstall: (id) => ipcRenderer.invoke('steam-library:native', id, 'cancel'),
          discardInstall: (id) => ipcRenderer.invoke('steam-library:native', id, 'discard'),
          effects: (id, action) => ipcRenderer.invoke('steam-library:effects', id, action),
          launchOptions: (id) => ipcRenderer.invoke('steam-library:launch', id, 'options'),
          chooseProgram: (id) => ipcRenderer.invoke('steam-library:launch', id, 'choose'),
          saveLaunch: (id, options) => ipcRenderer.invoke('steam-library:launch', id, 'save', options),
          onChange(callback) {
            const notify = () => callback();
            ipcRenderer.on('steam-library:changed', notify);
            return () => ipcRenderer.removeListener('steam-library:changed', notify);
          },
        },
  sharing: {
    configured: () => ipcRenderer.invoke('stream:configured'),
    receivers: () => ipcRenderer.invoke('stream:receivers'),
    list: () => ipcRenderer.invoke('stream:shares'),
    set: (id, enabled) => ipcRenderer.invoke('stream:set', id, enabled),
    onStarted(callback) {
      const notify = (_event, id) => callback(id);
      ipcRenderer.on('stream:started', notify);
      return () => ipcRenderer.removeListener('stream:started', notify);
    },
  },
  retroid: {
    status: () => ipcRenderer.invoke('retroid:status'),
    installApk: (token) => ipcRenderer.invoke('retroid:install-apk', token),
    pair: () => ipcRenderer.invoke('retroid:pair'),
    forget: () => ipcRenderer.invoke('retroid:forget'),
    inspect: (id, transport) => ipcRenderer.invoke('retroid:inspect', id, transport),
    plan: (id, transport) => ipcRenderer.invoke('retroid:plan', id, transport),
    report: (id) => ipcRenderer.invoke('retroid:report', id),
    reveal: (id, session) => ipcRenderer.invoke('retroid:reveal', id, session),
    sync: (id, request) => ipcRenderer.invoke('retroid:sync', id, request),
    finish: (id, storage) => ipcRenderer.invoke('retroid:finish', id, { storage }),
    transfer: async (id, request, onProgress) => {
      const receive = (_, gameId, value) => {
        if (gameId === id && onProgress) onProgress(value);
      };
      ipcRenderer.on('retroid:progress', receive);
      try {
        return await ipcRenderer.invoke('retroid:transfer', id, request);
      } finally {
        ipcRenderer.removeListener('retroid:progress', receive);
      }
    },
  },
  tools: {
    folder: (id, kind) => ipcRenderer.invoke('desktop:folder', id, kind),
    status: () => ipcRenderer.invoke('desktop:status'),
    tray: (enabled) => ipcRenderer.invoke('desktop:tray', enabled),
    availability: () => ipcRenderer.invoke('desktop:availability'),
    space: (dir) => ipcRenderer.invoke('desktop:space', dir),
    updates: () => ipcRenderer.invoke('desktop:updates'),
    startupUpdate: () => ipcRenderer.invoke('desktop:updates', true),
    automatic: (enabled) => ipcRenderer.invoke('desktop:automatic', enabled),
    release: () => ipcRenderer.invoke('desktop:release'),
    diagnostics: () => ipcRenderer.invoke('desktop:diagnostics'),
    shortcut: (id, place) => ipcRenderer.invoke('desktop:shortcut', id, place),
    retry: (id) => ipcRenderer.invoke('game:retry-save', id),
  },
  portable:
    process.env.FLATPAK_ID === 'io.github.breathworklabs.WineRift'
      ? {
          list: () => ipcRenderer.invoke('portable:list'),
          add: (file) => ipcRenderer.invoke('portable:add', file),
        }
      : undefined,
  setLanguage: (language) => ipcRenderer.send('ui:set-language', language),
  mods: {
    list: (id) => ipcRenderer.invoke('mods:list', id),
    map: (id, strip, target) => ipcRenderer.invoke('mods:map', id, strip, target),
    drop: (id, file) => ipcRenderer.invoke('mods:change', id, 'drop', webUtils.getPathForFile(file)),
    change: (id, action, arg) => ipcRenderer.invoke('mods:change', id, action, arg),
  },
  reshade: {
    checkDxvk: (id) => ipcRenderer.invoke('graphics:dxvk-update', id),
    report: (id) => ipcRenderer.invoke('graphics:report', id),
    change: async (id, request, onProgress) => {
      const receive = (_, gameId, value) => {
        if (gameId === id) onProgress(value);
      };
      if (onProgress) ipcRenderer.on('graphics:progress', receive);
      try {
        return await ipcRenderer.invoke('graphics:change', id, request);
      } finally {
        ipcRenderer.removeListener('graphics:progress', receive);
      }
    },
    sourceGames: (id) => ipcRenderer.invoke('reshade:source-games', id),
    copyFromGame: (targetId, sourceId, proxy) =>
      ipcRenderer.invoke('reshade:copy-from-game', targetId, sourceId, proxy),
    inspect: (exe) => ipcRenderer.invoke('reshade:inspect', exe),
    list: () => ipcRenderer.invoke('reshade:presets:list'),
    importPreset: (file, name) => ipcRenderer.invoke('reshade:presets:import', file, name),
    savePreset: (exe, name) => ipcRenderer.invoke('reshade:presets:save', exe, name),
    applyPreset: (exe, file) => ipcRenderer.invoke('reshade:presets:apply', exe, file),
    chooseFile: () => ipcRenderer.invoke('reshade:choose-file', 'preset'),
    chooseDll: () => ipcRenderer.invoke('reshade:choose-file', 'dll'),
    chooseShaderDirectory: () => ipcRenderer.invoke('reshade:choose-file', 'shaders'),
    remove: (exe, confirmed) => ipcRenderer.invoke('reshade:remove', exe, confirmed),
    install: (exe, dll, shaders, confirmed, proxy) =>
      ipcRenderer.invoke('reshade:install', exe, dll, shaders, confirmed, proxy),
  },
  onMouseNavigation: (callback) => {
    const listener = (_event, direction) => callback(direction);
    ipcRenderer.on('navigation:mouse', listener);
    return () => ipcRenderer.removeListener('navigation:mouse', listener);
  },
  onMouseBack: (callback) => {
    const listener = (_event, direction) => {
      if (direction === 'back') callback();
    };
    ipcRenderer.on('navigation:mouse', listener);
    return () => ipcRenderer.removeListener('navigation:mouse', listener);
  },
  getSteamArtwork: (id) => ipcRenderer.invoke('images:artwork', id),
  localArtwork: (id) => ipcRenderer.invoke('artwork:local', id),
  cacheSteamImage: (url, kind) => ipcRenderer.invoke('image-cache:steam', url, kind),
  chooseExecutable: () => ipcRenderer.invoke('game:choose-executable'),
  chooseWizardDirectory: () => ipcRenderer.invoke('wizard:choose-directory'),
  prepareExistingGame: (request) => ipcRenderer.invoke('wizard:prepare-existing', request),
  stopInstaller: () => ipcRenderer.invoke('wizard:stop-installer'),
  showInstaller: () => ipcRenderer.invoke('wizard:show-installer'),
  prepareInstallerGame: (request) => ipcRenderer.invoke('wizard:prepare-installer', request),
  onInstallerStage: (callback) => {
    const listener = (_event, stage) => callback(stage);
    ipcRenderer.on('wizard:installer-stage', listener);
    return () => ipcRenderer.removeListener('wizard:installer-stage', listener);
  },
  listInstallations: () => ipcRenderer.invoke('wizard:list-installations'),
  discardInstallation: (id) => ipcRenderer.invoke('wizard:discard-installation', id),
  openInstallLog: (id) => ipcRenderer.invoke('wizard:open-install-log', id),
  finishInstallerGame: (request) => ipcRenderer.invoke('wizard:finish-installer', request),
  runtimes: {
    list: () => ipcRenderer.invoke('runtime:list'),
    catalog: () => ipcRenderer.invoke('runtime:catalog'),
    change: (action, key) => ipcRenderer.invoke('runtime:change', action, key),
  },
  detectRuntimes: () => ipcRenderer.invoke('wizard:detect-runtimes'),
  detectGameVersion: (id, refresh) => ipcRenderer.invoke('game:detect-version', id, refresh === true),
  detectGameVersions: (ids) => ipcRenderer.invoke('game:detect-versions', ids),
  getLibrary: () => ipcRenderer.invoke('library:get'),
  saveLibrary: (library) => ipcRenderer.invoke('library:save', library),
  importLegacyMenu: () => ipcRenderer.invoke('library:import-legacy'),
  installDependency: (id, key) => ipcRenderer.invoke('game:install-dependency', id, key),
  checkDependencies: (id) => ipcRenderer.invoke('game:dependencies', id),
  inspectLaunch: (id) => ipcRenderer.invoke('game:preflight', id),
  repairExe: (id) => ipcRenderer.invoke('game:repair-exe', id),
  lastLaunches: () => ipcRenderer.invoke('library:last-launches'),
  runningGames: (details) => ipcRenderer.invoke('game:running', details),
  launchGame: (game) => ipcRenderer.invoke('game:launch', game),
  setPlaytime: (id, seconds) => ipcRenderer.invoke('game:playtime:set', id, seconds),
  getScriptProfile: (id) => ipcRenderer.invoke('game:script-profile', id),
  inspectCatalog: (requests) => ipcRenderer.invoke('library:catalog-facts', requests),
  diagnose: (id) => ipcRenderer.invoke('game:diagnose', id),
  getDiagnostics: (id) => ipcRenderer.invoke('game:diagnostics', id),
  forceStop: (id) => ipcRenderer.invoke('game:force-stop', id),
  stopPlaytime: (id) => ipcRenderer.invoke('game:playtime:stop', id),
  onPlaytimeEnded: (callback) => {
    const listener = (_event, result) => callback(result);
    ipcRenderer.on('game:playtime-ended', listener);
    return () => ipcRenderer.removeListener('game:playtime-ended', listener);
  },
  storage: {
    summary: () => ipcRenderer.invoke('storage:summary'),
    game: (id, refresh) => ipcRenderer.invoke('storage:game', id, refresh),
    list: () => ipcRenderer.invoke('storage:list'),
    trash: (id) => ipcRenderer.invoke('storage:trash', id),
    history: () => ipcRenderer.invoke('library:history'),
    restore: (id) => ipcRenderer.invoke('library:restore', id),
  },
  saves: {
    verify: (id) => ipcRenderer.invoke('saves:verify', id),
    history: (id) => ipcRenderer.invoke('saves:history', id),
    scan: (id) => ipcRenderer.invoke('saves:scan', id),
    open: (id) => ipcRenderer.invoke('saves:open', id),
    change: (id, action, backupId) => ipcRenderer.invoke('saves:change', id, action, backupId),
  },
  deleteGame: (request) => ipcRenderer.invoke('game:delete', request),
  searchSteamGames: (query) => ipcRenderer.invoke('metadata:steam-search', query),
  getSteamNews: (appId) => ipcRenderer.invoke('metadata:steam-news', appId),
  searchHltb: (query) => ipcRenderer.invoke('metadata:hltb-search', query),
  privacy: {
    get: () => ipcRenderer.invoke('privacy:get'),
    save: (prefs) => ipcRenderer.invoke('privacy:save', prefs),
    clear: () => ipcRenderer.invoke('privacy:clear'),
  },
  getSteamGame: (appId) => ipcRenderer.invoke('metadata:steam-details', appId),
  openExternalLink: (url) => ipcRenderer.invoke('link:open', url),
  onLaunchError: (callback) => {
    const listener = (_event, error) => callback(error);
    ipcRenderer.on('game:launch-error', listener);
    return () => ipcRenderer.removeListener('game:launch-error', listener);
  },
});
