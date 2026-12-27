const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn, execFile } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { promisify } = require('node:util');
const { playStore } = require('./steam-play-store.cjs');
const { discoverRuntimes } = require('./wizard-runtime.cjs');
const { buildProtonLaunchSpec } = require('./proton-wizard.cjs');
const { validId } = require('./steam-local.cjs');

async function installation(game) {
  if (
    !game?.install ||
    !validId(game.appId) ||
    !['installed', 'update'].includes(game.state) ||
    !path.isAbsolute(game.install) ||
    path.dirname(game.install) !== path.join(game.library, 'steamapps', 'common') ||
    (await fs.realpath(game.install)) !== game.install ||
    !(await fs.lstat(game.install)).isDirectory()
  )
    throw Error('Invalid Steam installation');
  return game.install;
}

async function gameExe(game, relative) {
  const root = await installation(game);
  if (
    typeof relative !== 'string' ||
    relative.length > 4096 ||
    !/\.exe$/i.test(relative) ||
    path.isAbsolute(relative) ||
    /[\\\x00-\x1f]/.test(relative) ||
    relative.split('/').some((p) => !p || p === '.' || p === '..')
  )
    throw Error('Invalid Steam game file');
  const file = path.join(root, relative);
  if (!file.startsWith(root + '/') || (await fs.realpath(file)) !== file || !(await fs.lstat(file)).isFile())
    throw Error('Invalid Steam game path');
  // The native picker is restricted to Windows programs. Don't run renamed scripts.
  if (!(await (await import('../src/main/reshade.ts')).binaryBits(file)))
    throw Error('Not a Windows program');
  return file;
}

function spawnProgram(program, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(program, args, { ...options, shell: false, detached: true, stdio: 'ignore' });
    child.once('error', reject);
    child.once('spawn', () => {
      child.unref();
      resolve();
    });
  });
}

async function backgroundClient(id, uri, open, run = spawnProgram, desktop) {
  if (!validId(id)) throw Error('Invalid Steam app');
  // Never replace a Flatpak, Snap or custom protocol handler with a second installation.
  if (desktop === undefined) {
    const result = await promisify(execFile)(
      '/usr/bin/xdg-mime',
      ['query', 'default', 'x-scheme-handler/steam'],
      { timeout: 2500 }
    ).catch(() => null);
    desktop = result?.stdout.trim();
  }
  if (
    desktop === 'steam.desktop' &&
    (await fs.access('/usr/bin/steam', fs.constants.X_OK).then(
      () => true,
      () => false
    ))
  ) {
    await run('/usr/bin/steam', ['-silent', uri]);
    return 'background';
  }
  await open(uri);
  return 'client';
}

const directPath = (directory, id) => path.join(directory, 'steam-direct', String(id));
async function prefix(directory, id) {
  const base = directPath(directory, id);
  for (const folder of [path.dirname(base), base]) {
    await fs.mkdir(folder, { mode: 0o700 }).catch((e) => {
      if (e.code !== 'EEXIST') throw e;
    });
    if ((await fs.realpath(folder)) !== folder || !(await fs.lstat(folder)).isDirectory())
      throw Error('Invalid direct launch folder');
  }
  const pfx = await fs.lstat(path.join(base, 'pfx')).catch((e) => {
    if (e.code !== 'ENOENT') throw e;
  });
  if (pfx && !pfx.isDirectory()) throw Error('Invalid direct prefix');
  return base;
}

function createSteamLaunch({
  directory,
  home,
  uiText,
  dialog,
  discover = discoverRuntimes,
  run = spawnProgram,
}) {
  const saved = playStore(directory, 'steam-launch.json');
  const choices = new Map();
  const invalidFile = () =>
    Error(uiText('Wybierz plik EXE z folderu tej gry.', 'Choose an EXE from this game’s folder.'));
  const invalidProton = () =>
    Error(uiText('Wybierz dostępną wersję Protona.', 'Choose an available Proton version.'));
  const runtimeList = async () =>
    (await discover({ home, standaloneProton: true })).filter((r) => r.kind === 'proton');
  const mode = (id) => (saved.get(id)?.mode === 'direct' ? 'direct' : 'steam');

  async function options(game) {
    const root = await installation(game);
    const old = saved.get(game.appId);
    const runtimes = await runtimeList();
    const matches = old?.install === root;
    const file = matches && old.exe && (await gameExe(game, old.exe).catch(() => null));
    return {
      mode: mode(game.appId),
      exe: file ? old.exe : '',
      proton: matches && runtimes.some((r) => r.path === old.proton) ? old.proton : '',
      runtimes: runtimes.map(({ label, path }) => ({ label, path })),
    };
  }
  async function choose(game, remember = true) {
    const folder = await installation(game);
    const picked = await dialog.showOpenDialog({
      title: uiText('Wybierz plik uruchamiający grę', 'Choose the game executable'),
      defaultPath: folder,
      properties: ['openFile'],
      filters: [{ name: uiText('Program Windows', 'Windows program'), extensions: ['exe', 'EXE'] }],
    });
    if (picked.canceled || !picked.filePaths.length) return null;
    const relative = path.relative(folder, picked.filePaths[0]);
    await gameExe(game, relative).catch(() => {
      throw invalidFile();
    });
    if (remember) choices.set(game.appId, { folder, relative });
    return relative;
  }
  async function save(game, value) {
    const root = await installation(game);
    const id = game.appId;
    const old = saved.get(id);
    if (value?.mode === 'steam' && !value.configureStream) {
      await saved.update(id, () => ({ ...old, mode: 'steam' }));
    } else {
      if (!['direct', 'steam'].includes(value?.mode)) throw Error('Invalid launch mode');
      const picked = choices.get(id);
      if (!(
        (old?.install === root && old.exe === value.exe) ||
        (picked?.folder === root && picked.relative === value.exe)
      ))
        throw invalidFile();
      await gameExe(game, value.exe).catch(() => {
        throw invalidFile();
      });
      const proton = (await runtimeList()).find((r) => r.path === value.proton);
      if (!proton) throw invalidProton();
      const unchanged = old?.exe === value.exe && old.install === root && old.proton === proton.path;
      await saved.update(id, () => ({
        mode: value.mode,
        exe: value.exe,
        install: root,
        proton: proton.path,
        binding: (unchanged && old.binding) || randomUUID(),
      }));
    }
    choices.delete(id);
  }
  function directExe(game) {
    const config = saved.get(game.appId);
    return config?.mode === 'direct' && config.install === game.install ? config.exe : undefined;
  }
  async function bindings() {
    await saved.ready();
    return new Map(saved.ids().map((id) => ['steam:' + id, saved.get(id)?.binding]));
  }
  function streamProfile(game) {
    const profile = saved.get(game.appId);
    if (
      game.runtime === 'linux' ||
      game.state !== 'installed' ||
      !profile?.binding ||
      profile.install !== game.install
    )
      return;
    return profile;
  }
  async function directSpec(game, clients, binding) {
    const config = saved.get(game.appId);
    if (
      !config ||
      config.install !== game.install ||
      (binding ? streamProfile(game)?.binding !== binding : config.mode !== 'direct')
    )
      throw invalidFile();
    const executable = await gameExe(game, config.exe).catch(() => {
      throw invalidFile();
    });
    const tool = (await runtimeList()).find((r) => r.path === config.proton);
    if (!tool) throw invalidProton();
    const client = clients.find((p) => p === game.library) || clients[0];
    if (!client || !path.isAbsolute(client))
      throw Error(uiText('Nie znaleziono katalogu klienta Steam.', 'Steam client folder not found.'));
    const launch = buildProtonLaunchSpec({
      protonPath: tool.path,
      compatDataPath: await prefix(directory, game.appId),
      steamClientPath: client,
      executable,
    });
    const env = { ...process.env, ...launch.env, STEAM_COMPAT_INSTALL_PATH: game.install };
    for (const key of [
      'SteamAppId',
      'SteamGameId',
      'STEAM_COMPAT_APP_ID',
      'WINEPREFIX',
      'WINESERVER',
      'WINELOADER',
    ])
      delete env[key];
    // Use the selected Windows binary, including Unreal's actual Win64 program.
    const binary = await require('./unreal-exe.cjs').gameBinary(executable);
    const effects = await (await import('../src/main/reshade.ts')).inspectReShade(binary);
    const marker = path.join(path.dirname(binary), '.steam-reshade-backup', 'installed');
    // The separate steam-reshade script leaves an empty, regular marker.
    // Never enable a DLL override from an unrelated or linked backup directory.
    const stamp = await fs.lstat(marker).catch(() => null);
    const external =
      stamp?.isFile() && stamp.size === 0 && (await fs.realpath(marker).catch(() => null)) === marker;
    if (effects.installed && (effects.managed || external))
      env.WINEDLLOVERRIDES = require('./graphics.cjs').dxgiOverride(
        env.WINEDLLOVERRIDES,
        path.parse(effects.proxy).name
      );
    return {
      command: launch.command,
      args: launch.args,
      options: { env, cwd: path.dirname(executable) },
      executable,
    };
  }
  async function direct(game, clients) {
    const spec = await directSpec(game, clients);
    await run(spec.command, spec.args, spec.options);
    return 'direct';
  }
  return {
    ready: saved.ready,
    mode,
    options,
    choose,
    save,
    direct,
    directSpec,
    directExe,
    streamProfile,
    bindings,
  };
}
module.exports = { createSteamLaunch, backgroundClient, directPath, installation, gameExe };
