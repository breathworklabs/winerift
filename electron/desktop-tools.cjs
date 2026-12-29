const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const run = require('node:util').promisify(require('node:child_process').execFile);
const { previewVersion, version, libraryIntegrations } = require('../package.json');
const displayVersion = version.endsWith('-dev') ? 'v' + version : previewVersion;
const owner = 'breathworklabs/winerift';
const token = (id) => createHash('sha256').update(id).digest('hex');
const tagPattern = /^v(\d+)\.(\d+)\.(\d+)(?:-beta\.(\d+))?$/;
function compare(a, b) {
  const parse = (v) =>
    tagPattern
      .exec(v)
      .slice(1)
      .map((n) => (n === undefined ? Infinity : Number(n)));
  const left = parse(a),
    right = parse(b);
  for (let i = 0; i < 4; i++) if (left[i] !== right[i]) return left[i] > right[i] ? 1 : -1;
  return 0;
}
async function checkUpdates(request = globalThis.fetch) {
  const res = await request('https://api.github.com/repos/' + owner + '/releases?per_page=30', {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'WineRift' },
    signal: AbortSignal.timeout(12000),
    redirect: 'error',
  });
  if (!res.ok) throw Error('GitHub HTTP ' + res.status);
  const list = await res.json();
  const tags = list
    .filter(
      (r) =>
        !r.draft &&
        typeof r.tag_name === 'string' &&
        tagPattern.test(r.tag_name) &&
        r.assets?.some((a) => a.name.endsWith('.AppImage') || a.name.endsWith('.deb'))
    )
    .map((r) => r.tag_name)
    .sort(compare);
  if (!tags.length) throw Error('GitHub — 0 releases');
  const latest = tags.at(-1);
  return { current: previewVersion, latest, newer: compare(latest, previewVersion) > 0 };
}
function updateSchedule(dir, check = checkUpdates, now = Date.now) {
  const disabled = path.join(dir, 'updates-disabled');
  const stamp = path.join(dir, 'last-update-check');
  const day = 24 * 60 * 60 * 1000;
  let lastCheck = null;
  let automatic = false,
    started = false,
    inFlight;
  async function init() {
    const stampTime = Number(await fs.readFile(stamp, 'utf8').catch(() => null));
    if (stampTime > 0 && Number.isFinite(new Date(stampTime).getTime())) lastCheck = stampTime;
    automatic = await fs.lstat(disabled).then(
      () => false,
      (error) => error.code === 'ENOENT'
    );
  }
  async function setAutomatic(value) {
    if (typeof value !== 'boolean') throw Error('Invalid preference');
    if (value) await fs.rm(disabled, { force: true });
    else await fs.writeFile(disabled, '', { mode: 0o600, flag: 'a' });
    automatic = value;
    return automatic;
  }
  async function request(startup) {
    const time = now();
    if (startup) {
      const last = await fs.readFile(stamp, 'utf8').catch((error) => {
        if (error.code === 'ENOENT') return null;
        throw error;
      });
      if (last !== null && time - Number(last) < day) return null;
    }
    // Count the attempt even on a timeout. Never delay a manual check on a disk error.
    try {
      await fs.writeFile(stamp, String(time), { mode: 0o600 });
    } catch (error) {
      if (startup) throw error;
    }
    if (startup && !automatic) return null;
    lastCheck = time;
    return check();
  }
  function run(startup = false) {
    if (startup) {
      if (started || !automatic) return Promise.resolve(null);
      started = true;
    }
    if (!inFlight)
      inFlight = request(startup).finally(() => {
        inFlight = undefined;
      });
    if (!startup) return inFlight.then((result) => result ?? run(false));
    // Background checks stay silent offline, including when disabled mid-request.
    return inFlight.then(
      (result) => (automatic ? result : null),
      () => null
    );
  }
  return {
    init,
    run,
    setAutomatic,
    get lastCheck() {
      return lastCheck;
    },
    get automatic() {
      return automatic;
    },
  };
}
async function space(dir) {
  if (typeof dir !== 'string' || !path.isAbsolute(dir) || dir.includes('\0')) return null;
  let folder = path.resolve(dir);
  for (let i = 0; i < 4; i++) {
    try {
      const s = await fs.statfs(folder);
      return s.bavail * s.bsize;
    } catch (e) {
      if (e.code !== 'ENOENT' || /^\/(media|mnt|run\/media)(\/[^/]+)?$/.test(folder)) return null;
      folder = path.dirname(folder);
    }
  }
  return null;
}
function quote(value) {
  if (/[\x00-\x1f]/.test(value)) throw Error('Invalid launcher path');
  return (
    '"' +
    value
      .replaceAll('%', '%%')
      .replace(/["$`\\]/g, (m) => '\\' + m)
      .replaceAll('\\', '\\\\') +
    '"'
  );
}
function shortcut(game, argv) {
  const name = game.name.replace(/[\x00-\x1f]/g, ' ').replaceAll('\\', '\\\\');
  return [
    '[Desktop Entry]',
    'Type=Application',
    'Name=' + name,
    'Icon=applications-games',
    'Categories=Game;',
    'Terminal=false',
    'Exec=' + argv.map(quote).join(' ') + ' --winerift-game=' + token(game.id),
    '',
  ].join('\n');
}
async function saveShortcut(app, game, place, confirmLegacy) {
  if (!['menu', 'desktop'].includes(place)) throw Error('Invalid location');
  const dir =
    place === 'desktop'
      ? app.getPath('desktop')
      : path.join(
          process.env.XDG_DATA_HOME || path.join(app.getPath('home'), '.local/share'),
          'applications'
        );
  if (!path.isAbsolute(dir) || dir === app.getPath('home')) throw Error('Invalid desktop directory');
  const launcher = app.isPackaged
    ? [process.env.APPIMAGE || process.execPath]
    : [process.execPath, app.getAppPath()];
  await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, 'winerift-' + token(game.id) + '.desktop');
  const entry = shortcut(game, launcher);
  const body = entry + 'X-WineRift-Checksum=' + token(entry) + '\n';
  try {
    await fs.writeFile(file, body, { mode: 0o755, flag: 'wx' });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const prior = await fs.lstat(file);
    if (!prior.isFile() || prior.nlink !== 1 || prior.uid !== process.getuid() || prior.size > 65536)
      throw error;
    const original = await fs.readFile(file, 'utf8');
    if (original === body) return file;
    const checksum = original.match(/X-WineRift-Checksum=([a-f0-9]{64})\n$/);
    const old = checksum ? original.slice(0, checksum.index) : original;
    // Only replace this game's own template. Unsigned beta shortcuts require confirmation.
    if (
      !/^\[Desktop Entry\]\nType=Application\nName=[^\n]*\nIcon=applications-games\nCategories=Game;\nTerminal=false\nExec="[^\n]+"/.test(
        old
      ) ||
      old.split('\n').length !== 8 ||
      !old.endsWith(' --winerift-game=' + token(game.id) + '\n') ||
      (checksum && checksum[1] !== token(old))
    )
      throw error;
    if (!checksum && old !== entry) {
      if (!confirmLegacy) throw error;
      if (!(await confirmLegacy(file))) return '';
    }
    const tmp = file + '.' + require('node:crypto').randomUUID();
    try {
      await fs.writeFile(tmp, body, { mode: 0o755, flag: 'wx' });
      const current = await fs.lstat(file);
      if (
        current.ino !== prior.ino ||
        current.ctimeMs !== prior.ctimeMs ||
        !current.isFile() ||
        (await fs.readFile(file, 'utf8')) !== original
      )
        throw error;
      await fs.rename(tmp, file);
    } finally {
      await fs.rm(tmp, { force: true });
    }
  }
  return file;
}
async function diagnostics(home) {
  const report = [];
  const command = async (binary, args) => {
    try {
      const { stdout, stderr } = await run(binary, args, { timeout: 6000, maxBuffer: 1024 * 1024 });
      return stdout || stderr;
    } catch {
      return '';
    }
  };
  await Promise.all(
    [
      ['Firejail', '/usr/bin/firejail'],
      ['Bubblewrap', '/usr/bin/bwrap'],
      ['MangoHud', '/usr/bin/mangohud'],
    ].map(async ([name, bin]) => {
      const output = await command(bin, ['--version']);
      report.push({ name, value: output.split('\n')[0].slice(0, 160) });
    })
  );
  const vk = await command('/usr/bin/vulkaninfo', ['--summary']);
  const gpu = await command('/usr/bin/lspci', ['-nnk']);
  report.push(
    {
      name: 'GPU',
      value:
        gpu
          .split('\n')
          .filter((l) => /VGA compatible|3D controller|Display controller/.test(l))
          .join('\n') ||
        vk.match(/deviceName\s*=\s*(.+)/)?.[1] ||
        '',
    },
    {
      name: 'Vulkan',
      value: vk
        .split('\n')
        .filter((l) => /Vulkan Instance Version|driverName|driverInfo|deviceName|driverVersion/.test(l))
        .map((l) => l.trim())
        .join('\n'),
    },
    {
      name: 'GPU · kernel',
      value: gpu
        .split(/\n(?=\S)/)
        .filter((l) => /VGA compatible|3D controller|Display controller/.test(l))
        .map((l) => l.match(/Kernel driver in use: (.+)/)?.[1])
        .filter(Boolean)
        .join(', '),
    }
  );
  const runtimes = await require('./wizard-runtime.cjs').discoverRuntimes({ home });
  for (const kind of ['wine', 'proton'])
    report.push({
      name: kind === 'wine' ? 'Wine' : 'Proton',
      value: runtimes
        .filter((r) => r.kind === kind)
        .map((r) => (r.label.endsWith(' · ' + r.path) ? r.label : r.label + ' · ' + r.path))
        .join('\n'),
    });
  return report;
}
async function profileFor(game, home) {
  if (!game.launchScript) return {};
  return require('./script-profile.cjs')
    .readScriptProfile(game.launchScript, home)
    .catch(() => ({}));
}
async function unavailable(games, home = require('node:os').homedir()) {
  const paths = new Map(),
    missing = [];
  async function check(game) {
    const profile = await profileFor(game, home);
    for (const file of [
      game.executable,
      game.launchScript,
      profile.gameHome,
      profile.executablePathHint,
      game.firejail?.privateDir,
      game.protonCompatDataPath,
      game.winePrefix,
      game.protonPath,
      game.wineBinary,
    ]) {
      if (typeof file !== 'string' || !path.isAbsolute(file)) continue;
      if (!paths.has(file))
        paths.set(
          file,
          fs.access(file).then(
            () => true,
            () => false
          )
        );
      if (!(await paths.get(file))) return { id: game.id, file };
    }
  }
  for (let i = 0; i < games.length; i += 12)
    missing.push(...(await Promise.all(games.slice(i, i + 12).map(check))).filter(Boolean));
  return missing;
}
async function gameFolders(game, kind, app, saves) {
  const profile = await profileFor(game, app.getPath('home'));
  const exe = game.executable || profile.executablePathHint;
  let dirs;
  switch (kind) {
    case 'gameDir':
      dirs = [exe ? path.dirname(exe) : game.installDir || profile.gameHome];
      break;
    case 'prefixDir':
      dirs = [
        game.protonCompatDataPath
          ? path.join(game.protonCompatDataPath, 'pfx')
          : game.winePrefix || profile.prefixHint,
      ];
      break;
    case 'saveDir': {
      const scan = await saves.scan(game);
      dirs = scan.folder
        ? [scan.folder]
        : [...new Set([...scan.saveDirs, ...scan.files.map((f) => path.dirname(f.path))])];
      break;
    }
    case 'logDir': {
      const log = path.join(app.getPath('userData'), 'logs');
      if (
        profile.log &&
        (await fs.access(profile.log).then(
          () => true,
          () => false
        ))
      )
        dirs = [path.dirname(profile.log)];
      else dirs = [log];
      break;
    }
    default:
      throw Error('Invalid folder');
  }
  const found = [];
  for (const dir of dirs) {
    if (!dir || !path.isAbsolute(dir) || path.resolve(dir) === '/') continue;
    const real = await fs.realpath(dir).catch(() => null);
    if (real && real !== '/' && (await fs.stat(real)).isDirectory() && !found.includes(real))
      found.push(real);
  }
  return found;
}
function registerDesktop({
  app,
  ipcMain,
  readLibrary,
  uiText,
  openWindow,
  running,
  playtime,
  shell,
  dialog,
  saves,
}) {
  const { Menu, Tray, nativeImage } = require('electron');
  let tray,
    requested,
    latest,
    enabled = false;
  const setting = path.join(app.getPath('userData'), 'tray-enabled');
  const updates = updateSchedule(app.getPath('userData'));
  function updateTray() {
    try {
      syncTray();
    } catch (error) {
      console.warn('Tray:', error.message);
    }
  }
  function syncTray() {
    if (!enabled || !running.size) {
      tray?.destroy();
      tray = null;
      return;
    }
    if (!tray) {
      const icon = nativeImage
        .createFromPath(path.join(__dirname, '../public/icon.png'))
        .resize({ width: 24, height: 24 });
      tray = new Tray(icon);
      tray.on('click', openWindow);
    }
    const title = 'WineRift · ' + uiText('Uruchomione gry', 'Games running') + ' ' + running.size;
    tray.setToolTip(title);
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: title, enabled: false },
        { label: uiText('Otwórz WineRift', 'Open WineRift'), click: openWindow },
      ])
    );
  }
  function requestGame(argv) {
    const key = argv.find((v) => /^--winerift-game=[a-f0-9]{64}$/.test(v));
    if (key) requested = key.split('=')[1];
  }
  ipcMain.handle('desktop:status', async () => {
    let open;
    if (requested) {
      const key = requested;
      requested = null;
      open = (await readLibrary()).games.find((g) => token(g.id) === key)?.id ?? null;
    }
    return {
      open,
      pending: playtime.outstanding().filter((e) => !running.has(e.id)),
      uncertain: [...running].filter(([, s]) => s.uncertain).map(([id]) => id),
      tray: enabled,
      automatic: updates.automatic,
      version: displayVersion,
      buildLabel: libraryIntegrations === false ? displayVersion.split('-')[1]?.toUpperCase() : 'DEV',
      lastCheck: updates.lastCheck,
    };
  });
  ipcMain.handle('desktop:tray', async (_, value) => {
    if (value === true) await fs.writeFile(setting, '', { mode: 0o600, flag: 'a' });
    else if (value === false) await fs.rm(setting, { force: true });
    else throw Error('Invalid preference');
    enabled = value;
    updateTray();
    return enabled;
  });
  ipcMain.handle('desktop:space', (_, dir) => space(dir || app.getPath('userData')));
  ipcMain.handle('desktop:availability', async () =>
    unavailable((await readLibrary()).games, app.getPath('home'))
  );
  ipcMain.handle('desktop:folder', async (_, id, kind) => {
    const game = (await readLibrary()).games.find((g) => g.id === id);
    if (!game) throw Error('Nie znaleziono gry.');
    const dirs = await gameFolders(game, kind, app, saves);
    if (!dirs.length)
      throw Error(uiText('Nie znaleziono dostępnego folderu.', 'No accessible folder found.'));
    let dir = dirs[0];
    if (dirs.length > 1) {
      const result = await dialog.showOpenDialog({
        title: uiText('Wybierz folder zapisów', 'Choose a save folder'),
        defaultPath: dir,
        properties: ['openDirectory'],
      });
      if (result.canceled) return;
      dir = result.filePaths[0];
      if (!dir || !(await fs.stat(dir)).isDirectory()) return;
    }
    if (kind === 'logDir') {
      const file = path.join(dir, token(id) + '.log');
      if (
        await fs.lstat(file).then(
          (s) => s.isFile(),
          () => false
        )
      )
        return shell.showItemInFolder(file);
    }
    const error = await shell.openPath(dir);
    if (error) throw Error(error);
  });
  ipcMain.handle('desktop:diagnostics', () => diagnostics(app.getPath('home')));
  ipcMain.handle('desktop:automatic', (_, value) => updates.setAutomatic(value));
  ipcMain.handle('desktop:updates', async (_, startup) => {
    const info = await updates.run(startup === true);
    if (info) latest = info.newer ? info.latest : undefined;
    return info;
  });
  ipcMain.handle('desktop:release', async () => {
    if (latest) await shell.openExternal('https://github.com/' + owner + '/releases/tag/' + latest);
  });
  ipcMain.handle('desktop:shortcut', async (_, id, place) => {
    const game = (await readLibrary()).games.find((g) => g.id === id);
    if (!game) throw Error('Nie znaleziono gry.');
    return saveShortcut(
      app,
      game,
      place,
      async (file) =>
        (
          await dialog.showMessageBox({
            type: 'question',
            message: uiText(
              'Zaktualizować stary skrót WineRift? Zastąpi to także ręczne zmiany.',
              'Update the old WineRift shortcut? This will replace any manual edits.'
            ),
            detail: file,
            buttons: [uiText('Zaktualizuj', 'Update'), uiText('Anuluj', 'Cancel')],
            cancelId: 1,
            defaultId: 1,
          })
        ).response === 0
    );
  });
  return {
    requestGame,
    updateTray,
    async init() {
      await updates.init();
      enabled = await fs.access(setting).then(
        () => true,
        () => false
      );
      updateTray();
    },
  };
}
module.exports = {
  updateSchedule,
  registerDesktop,
  compare,
  checkUpdates,
  shortcut,
  saveShortcut,
  space,
  unavailable,
  gameFolders,
};
