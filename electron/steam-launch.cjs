const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { steamDesktop, nativeCommand, steamBackground } = require('./steam-background.cjs');
const { playStore } = require('./steam-play-store.cjs');
const { discoverRuntimes } = require('./wizard-runtime.cjs');
const { buildProtonLaunchSpec } = require('./proton-wizard.cjs');
const { validId } = require('./steam-local.cjs');
const { location } = require('./steam-native.cjs');
const { linuxExecutable, linuxOptions } = require('./steam-linux.cjs');
const { gameProgram } = require('./steam-process.cjs');

async function installation(game) {
  if (
    !game?.install ||
    !validId(game.appId) ||
    !['installed', 'update'].includes(game.state) ||
    !path.isAbsolute(game.install) ||
    !(game.native
      ? game.install === location(game.library, game.appId).install
      : path.dirname(game.install) === path.join(game.library, 'steamapps', 'common')) ||
    (await fs.realpath(game.install)) !== game.install ||
    !(await fs.lstat(game.install)).isDirectory()
  )
    throw Error('Invalid Steam installation');
  return game.install;
}

async function checkedProgram(game, relative, enable = false) {
  const root = await installation(game);
  const linux = game.native === 'linux';
  if (
    typeof relative !== 'string' ||
    relative.length > 4096 ||
    (!linux && !/\.exe$/i.test(relative)) ||
    path.isAbsolute(relative) ||
    /[\\\x00-\x1f]/.test(relative) ||
    relative.split('/').some((p) => !p || p === '.' || p === '..')
  )
    throw Error('Invalid Steam game file');
  const file = path.join(root, relative);
  if (!file.startsWith(root + '/') || (await fs.realpath(file)) !== file || !(await fs.lstat(file)).isFile())
    throw Error('Invalid Steam game path');
  if (linux) return { file, arch: await linuxExecutable(file, enable) };
  // Don't run renamed scripts.
  if (!(await (await import('../src/main/reshade.ts')).binaryBits(file)))
    throw Error('Not a Windows program');
  return { file };
}

async function gameExe(game, relative) {
  return (await checkedProgram(game, relative)).file;
}

// Prefer an unambiguous program. A launcher, helper, installer, library or
// ambiguous set of binaries should leave the final choice to the player.
async function detectProgram(game) {
  const root = await installation(game);
  const pending = [root];
  let selected;
  for (let i = 0; i < pending.length && i < 120; i++) {
    const dir = pending[i];
    if ((await fs.realpath(dir)) !== dir) continue;
    for (const item of await fs.readdir(dir, { withFileTypes: true })) {
      const name = item.name;
      if (
        name.startsWith('.') ||
        /^(?:redist|_commonredist|support|lib(?:32|64)?|engine|data|resources|.*_data|prerequisites|extras)$/i.test(
          name
        )
      )
        continue;
      const full = path.join(dir, name);
      if (item.isDirectory() && pending.length < 120) pending.push(full);
      if (
        !item.isFile() ||
        !gameProgram(root, full) ||
        /(?:unins|helper|installer|launcher|crash|\.so(?:\.|$)|\.dll$)/i.test(name)
      )
        continue;
      if (
        game.native === 'linux'
          ? /\.[a-z]+$/i.test(name) && !/\.(?:bin|x86|x86_64|amd64|linux)$/i.test(name)
          : !/\.exe$/i.test(name)
      )
        continue;
      const relative = path.relative(root, full);
      if (!(await gameExe(game, relative).catch(() => null))) continue;
      if (selected) return '';
      selected = relative;
    }
  }
  return selected || '';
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
  const binary = await nativeCommand(desktop === undefined ? await steamDesktop() : desktop);
  if (binary) {
    await run(binary, ['-silent', uri]);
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
  background = steamBackground({ home, uiText, run }),
}) {
  const saved = playStore(directory, 'steam-launch.json');
  const choices = new Map();
  const invalidFile = () =>
    Error(uiText('Wybierz plik EXE z folderu tej gry.', 'Choose an EXE from this game’s folder.'));
  const invalidProgram = (game) =>
    game.native === 'linux'
      ? Error(
          uiText(
            'Wybierz wykonywalny plik Linux z folderu gry.',
            'Choose a Linux executable from the game folder.'
          )
        )
      : invalidFile();
  const invalidProton = () =>
    Error(uiText('Wybierz dostępną wersję Protona.', 'Choose an available Proton version.'));
  const runtimeList = async () =>
    (await discover({ home, standaloneProton: true })).filter((r) => r.kind === 'proton');
  const mode = (id) => (saved.get(id)?.mode === 'direct' && !saved.get(id)?.native ? 'direct' : 'steam');
  function withSteam(game) {
    const record = saved.get(game.appId);
    return (
      !!game.native &&
      record?.native === game.native &&
      record.install === game.install &&
      record.withSteam === true
    );
  }
  const nativeConfigured = (game) => {
    const config = saved.get(game.appId);
    return !!(
      config?.native === game.native &&
      config.install === game.install &&
      config.exe &&
      (game.native === 'linux' || config.proton)
    );
  };
  async function setupNative(game) {
    const exe = await detectProgram(game);
    const proton = game.native === 'linux' ? '' : (await runtimeList())[0]?.path || '';
    await saved.update(game.appId, () => ({
      native: game.native,
      checkedLinux: game.native === 'linux' && !exe ? true : undefined,
      mode: 'direct',
      install: game.install,
      exe,
      proton,
      binding: exe && proton ? randomUUID() : undefined,
    }));
  }

  async function ready(games = []) {
    await saved.ready();
    // Recheck only earlier, unconfigured native Linux downloads once.
    for (const game of games) {
      if (game.native !== 'linux' || game.state !== 'installed') continue;
      const profile = saved.get(game.appId);
      if (
        profile?.native === 'linux' &&
        profile.install === game.install &&
        !profile.exe &&
        !profile.checkedLinux
      )
        await setupNative(game).catch(() => {});
    }
  }

  async function options(game) {
    const root = await installation(game);
    const old = saved.get(game.appId);
    const runtimes = game.native === 'linux' ? [] : await runtimeList();
    const matches = old?.install === root;
    const file = matches && old.exe && (await gameExe(game, old.exe).catch(() => null));
    return {
      mode: game.native ? 'direct' : mode(game.appId),
      ...(game.native ? { withSteam: withSteam(game) } : {}),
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
      filters:
        game.native === 'linux'
          ? []
          : [{ name: uiText('Program Windows', 'Windows program'), extensions: ['exe', 'EXE'] }],
    });
    if (picked.canceled || !picked.filePaths.length) return null;
    const relative = path.relative(folder, picked.filePaths[0]);
    await gameExe(game, relative).catch(() => {
      throw invalidProgram(game);
    });
    if (remember) choices.set(game.appId, { folder, relative });
    return relative;
  }
  async function save(game, value) {
    const root = await installation(game);
    const id = game.appId;
    const old = saved.get(id);
    if (game.native && value?.mode !== 'direct') throw Error('Invalid native mode');
    if (value?.withSteam !== undefined && (!game.native || typeof value.withSteam !== 'boolean'))
      throw Error('Invalid Steam client option');
    if (value?.mode === 'steam' && !value.configureStream) {
      await saved.update(id, () => ({ ...old, mode: 'steam' }));
    } else {
      if (!['direct', 'steam'].includes(value?.mode)) throw Error('Invalid launch mode');
      const picked = choices.get(id);
      if (!(
        (old?.install === root && old.exe === value.exe) ||
        (picked?.folder === root && picked.relative === value.exe)
      ))
        throw invalidProgram(game);
      await gameExe(game, value.exe).catch(() => {
        throw invalidProgram(game);
      });
      const proton =
        game.native === 'linux' ? { path: '' } : (await runtimeList()).find((r) => r.path === value.proton);
      if (!proton) throw invalidProton();
      const unchanged = old?.exe === value.exe && old.install === root && old.proton === proton.path;
      await saved.update(id, () => ({
        mode: value.mode,
        native: game.native,
        withSteam:
          (game.native && (value.configureStream ? withSteam(game) : (value.withSteam ?? withSteam(game)))) ||
          undefined,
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
      config.native !== game.native ||
      config.install !== game.install ||
      (binding ? streamProfile(game)?.binding !== binding : config.mode !== 'direct')
    )
      throw invalidProgram(game);
    const { file: executable, arch } = await checkedProgram(game, config.exe, true).catch(() => {
      throw invalidProgram(game);
    });
    const useClient = !binding && withSteam(game);
    const appId = useClient ? game.appId : undefined;
    if (game.native === 'linux') {
      const options = await linuxOptions(directory, game.install, arch);
      if (useClient) {
        await background.ensure();
        await checkedProgram(game, config.exe);
        options.env = {
          ...(options.env || process.env),
          SteamAppId: String(appId),
          SteamGameId: String(appId),
        };
      }
      return {
        command: executable,
        args: [],
        options,
        executable,
      };
    }
    const tool = (await runtimeList()).find((r) => r.path === config.proton);
    if (!tool) throw invalidProton();
    const compat = await prefix(directory, game.appId);
    // Standalone Proton requires an absolute path even without a Steam installation.
    const client = useClient
      ? await background.ensure()
      : game.native
        ? compat
        : clients.find((p) => p === game.library) || clients[0];
    if (useClient) await checkedProgram(game, config.exe);
    if (!client || !path.isAbsolute(client))
      throw Error(uiText('Nie znaleziono katalogu klienta Steam.', 'Steam client folder not found.'));
    const launch = buildProtonLaunchSpec({
      protonPath: tool.path,
      compatDataPath: compat,
      steamClientPath: client,
      executable,
      appId,
    });
    const env = { ...process.env, ...launch.env, STEAM_COMPAT_INSTALL_PATH: game.install };
    for (const key of [
      ...(!useClient ? ['SteamAppId', 'SteamGameId', 'STEAM_COMPAT_APP_ID'] : []),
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
    return withSteam(game) ? 'native-steam' : game.native === 'linux' ? 'linux' : 'direct';
  }
  return {
    ready,
    setupNative,
    nativeConfigured,
    withSteam,
    protonAvailable: async () => (await runtimeList()).length > 0,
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
