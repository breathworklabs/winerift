const path = require('node:path');
const { promisify } = require('node:util');
const runFile = promisify(require('node:child_process').execFile);
const { setTimeout: delay } = require('node:timers/promises');
const { androidKey, shareStore, steamId } = require('./stream-shares.cjs');
const { createCatalog } = require('./stream-catalog.cjs');
const { receiverDiscovery } = require('./stream-receivers.cjs');
const { streamControls } = require('./stream-controls.cjs');

function virtualBounds(displays, primary, monitors) {
  const match = /^\s*\d+: \+DP-1 1920\/\d+x1080\/\d+\+(\d+)\+(\d+)\s+DP-1\s*$/m.exec(monitors);
  const target =
    match &&
    displays.find(
      ({ id, bounds: b }) =>
        id !== primary &&
        b.x === Number(match[1]) &&
        b.y === Number(match[2]) &&
        b.width === 1920 &&
        b.height === 1080
    );
  if (!target || !Number(match[1])) throw Error('Brak wirtualnego ekranu Sunshine DP-1.');
  return target.bounds;
}

function registerStreaming({
  app,
  BrowserWindow,
  ipcMain,
  readLibrary,
  serializeLibrary,
  running: localRunning,
  steam,
  launchStream,
  desktop,
  execFile = runFile,
  getScreen = () => require('electron').screen,
}) {
  const dir = app.getPath('userData');
  const running = {
    get: (id) => (steamId(id) ? steam?.running.get(id) : localRunning.get(id)),
    has: (id) => (steamId(id) ? !!steam?.running.has(id) : localRunning.has(id)),
    get size() {
      return localRunning.size + (steam?.running.size || 0);
    },
  };
  const store = shareStore(dir, readLibrary, serializeLibrary, steam);
  const { snapshot } = createCatalog(dir, store);
  const controls = streamControls({ running, store, log });
  const monitor = path.join(app.getPath('home'), '.local/bin/winerift-monitor');
  let view,
    ready = false,
    pending,
    active,
    launching = false,
    restore = false;
  function log(error) {
    console.warn('WineRift Sunshine:', error.message);
  }
  async function publication() {
    const value = await snapshot();
    const session = !launching && !pending && controls.state();
    if (session && value?.catalog.games.some((game) => game.key === session.key)) {
      // Live controls are never part of the cached catalogue or the renderer's IPC result.
      return { ...value, session };
    }
    return value;
  }
  function control(request) {
    controls.control(request, () => !launching && !pending).catch(log);
  }
  async function bounds() {
    const screen = getScreen();
    const { stdout } = await execFile('/usr/bin/xrandr', ['--listmonitors'], { timeout: 2000 });
    return virtualBounds(screen.getAllDisplays(), screen.getPrimaryDisplay().id, stdout);
  }

  async function checkWindow(win) {
    if (!win || win.isDestroyed() || win !== view || !win.isVisible()) throw Error('Brak okna transmisji.');
    const { x, y, width, height } = await bounds();
    const id = String(win.getNativeWindowHandle().readUInt32LE(0));
    const { stdout } = await execFile('/usr/bin/xwininfo', ['-id', id], {
      timeout: 2000,
      env: { ...process.env, LC_ALL: 'C' },
    });
    const coords = ['Absolute upper-left X', 'Absolute upper-left Y', 'Width', 'Height'].map((name) =>
      Number(new RegExp(name + ':\\s+(-?\\d+)').exec(stdout)?.[1])
    );
    if ([x, y, width, height].some((value, i) => coords[i] !== value) || !stdout.includes('IsViewable'))
      throw Error('Okno WineRift nie znajduje się na DP-1 (' + coords.join(', ') + ').');
  }

  function send(channel, data) {
    if (ready && view && !view.isDestroyed()) view.webContents.send(channel, data);
  }
  async function refresh() {
    if (!ready) return;
    const value = await snapshot();
    if (!value) throw Error('Brak konfiguracji Sunshine.');
    send('stream:library', { games: value.catalog.games, active: active?.key || null });
  }
  function sessionsChanged() {
    if (active && !launching && !running.has(active.id)) {
      active = undefined;
      controls.ended();
      if (restore) restoreDisplay();
      else refresh().catch(log);
    }
  }

  async function play(key) {
    const win = view;
    if (!ready || launching || active || controls.ending()) return;
    launching = true;
    try {
      await checkWindow(win);
      await execFile('/usr/bin/python3', [path.join(__dirname, 'stream-game.py'), '--check'], {
        timeout: 4000,
      });
      // Resolve this key against the *current* allowlist, never against a renderer-supplied path.
      const matches = (await store.shared()).filter((game) => androidKey(game) === key);
      if (matches.length !== 1 || view !== win || !ready) throw Error('Gra nie jest już udostępniana.');
      const { id } = matches[0];
      active = { key, id };
      send('stream:starting', key);
      const sender = desktop()?.webContents || win.webContents;
      const result = steamId(id)
        ? await steam.start(matches[0], async () => {
            if (view !== win || !ready || !launching || active?.id !== id) return false;
            const current = (await store.shared()).filter((game) => androidKey(game) === key);
            return (
              view === win &&
              ready &&
              current.length === 1 &&
              current[0].id === id &&
              current[0].binding === matches[0].binding
            );
          })
        : await launchStream(sender, id);
      if (!result?.pid) throw Error('Uruchomienie wymaga sprawdzenia na PC.');
      controls.started(key, id, result.pid);
      if (!steamId(id)) desktop()?.webContents.send('stream:started', id);
    } catch (error) {
      log(error);
      active = undefined;
      send('stream:problem', 'Sprawdź na PC udostępnienie gry, ekran DP-1 i diagnostykę startu.');
    } finally {
      launching = false;
      sessionsChanged();
      if (restore && !active) restoreDisplay();
    }
  }
  function consume() {
    if (!ready || !pending) return;
    const request = pending;
    pending = undefined;
    if (request.until > Date.now()) void play(request.key);
  }
  // An authenticated, acknowledged tap is held in memory only. A plain Moonlight start shows the menu.
  function queue(key) {
    if (active || launching || controls.ending() || !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(key)) return;
    const request = { key, until: Date.now() + 25000 };
    pending = request;
    consume();
    if (pending === request) {
      // If the Moonlight shortcut could not open a session, release only our temporary monitor.
      setTimeout(() => {
        if (pending !== request) return;
        pending = undefined;
        if (!view && !launching && !active) restoreDisplay();
      }, 25000).unref();
    }
  }
  function restoreDisplay() {
    restore = false;
    execFile(monitor, ['restore'], { timeout: 6000 }).catch(log);
  }
  function stop() {
    pending = undefined;
    ready = false;
    if (active || launching) restore = true;
    else restoreDisplay();
    if (view && !view.isDestroyed()) view.close();
    if (!desktop() && !view && !running.size) app.quit();
  }
  async function open() {
    if (view && !view.isDestroyed()) {
      consume();
      return;
    }
    restore = false;
    await execFile(monitor, ['check'], { timeout: 3000 });
    const target = await bounds();
    if (view) return;
    // Keep the entire unmaximized frame inside DP-1 until Mutter confirms fullscreen.
    const inset = { x: target.x + 160, y: target.y + 90, width: 1600, height: 900 };
    const win = (view = new BrowserWindow({
      ...inset,
      show: false,
      frame: false,
      hasShadow: false,
      skipTaskbar: true,
      autoHideMenuBar: true,
      backgroundColor: '#0f171f',
      title: 'WineRift · Sunshine',
      webPreferences: {
        preload: path.join(__dirname, 'stream-preload.cjs'),
        partition: 'winerift-stream',
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        devTools: false,
        backgroundThrottling: false,
      },
    }));
    win.on('closed', () => {
      if (view === win) {
        view = undefined;
        ready = false;
      }
    });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event) => event.preventDefault());
    win.webContents.session.setPermissionRequestHandler((_contents, _permission, respond) => respond(false));
    await win.loadFile(path.join(__dirname, '../assets/stream/index.html'));
    if (win.isDestroyed()) return;
    win.setBounds(inset);
    win.show();
    win.setFullScreen(true);
    for (let i = 0; i < 15; i++) {
      await delay(100);
      if (win.isDestroyed()) return;
      try {
        await checkWindow(win);
        break;
      } catch (error) {
        if (i === 14) throw error;
      }
    }
    ready = true;
    await refresh();
    consume();
  }
  function handle(argv) {
    if (
      (argv.includes('--winerift-stream') || argv.includes('--winerift-stream-stop')) &&
      steam &&
      !require('node:fs').existsSync(path.join(dir, 'sunshine.json'))
    ) {
      // An unconfigured profile must never claim or restore a Sunshine display.
      if (!desktop() && !view && !running.size) app.quit();
      return true;
    }
    const tile = argv.find((arg) => arg.startsWith('--winerift-session='))?.split('=')[1];
    if (argv.includes('--winerift-stream-stop')) {
      if (controls.leave(tile)) stop();
      return true;
    }
    if (!argv.includes('--winerift-stream')) return false;
    controls.open(tile);
    restore = false;
    open().catch((error) => {
      log(error);
      stop();
    });
    return true;
  }
  ipcMain.handle('stream:configured', async () => !!(await snapshot()));
  ipcMain.handle(
    'stream:receivers',
    receiverDiscovery({
      dir,
      home: app.getPath('home'),
      configHome: app.getPath('appData'),
    })
  );
  ipcMain.handle('stream:shares', () => store.list());
  ipcMain.handle('stream:set', async (_event, id, enabled) => {
    if (enabled === true && !steamId(id) && !(await snapshot()))
      throw Error('Skonfiguruj Sunshine na tym komputerze przed udostępnieniem gry.');
    const ids = await store.set(id, enabled);
    if (!enabled && pending) {
      pending = undefined;
      if (!view && !launching && !active) restoreDisplay();
    }
    refresh().catch(log);
    return ids;
  });
  ipcMain.on('stream:play', (event, key) => {
    if (view && event.sender === view.webContents && typeof key === 'string') void play(key);
  });
  return { handle, snapshot: publication, queue, control, sessionsChanged };
}
module.exports = { registerStreaming, virtualBounds };
