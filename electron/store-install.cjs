const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const wizard = require('./wizard-runtime.cjs');
const prefix = require('./wizard-prefix.cjs');
const { read } = require('./store-tools.cjs');
const { identity, inspect } = require('./store-catalog.cjs');
const fail = () => {
  throw Error('Sprawdź katalog instalacji i podłączenie dysku.');
};
const validLanguage = (s) => typeof s === 'string' && /^[a-zA-Z]{2,3}([-_][a-zA-Z0-9]{2,8})?$/.test(s);
async function canonical(file) {
  if (!path.isAbsolute(file) || (await fs.realpath(file)) !== file) fail();
  return file;
}
async function inside(root, relative) {
  const file = path.resolve(root, relative.replaceAll('\\', '/'));
  if (!file.startsWith(root + path.sep) && file !== root) fail();
  return canonical(file);
}
async function program(client, entry, dir, dialog) {
  let relative,
    working,
    args = [],
    version;
  if (entry.store === 'epic') {
    const item = (await read(path.join(client.config, 'installed.json'), {}))[entry.key];
    if (!item || path.resolve(item.install_path) !== dir) fail();
    relative = item.executable;
    version = item.version;
  } else {
    const file = path.join(dir, 'goggame-' + entry.key + '.info');
    if (
      await fs.lstat(file).then(
        (s) => s.isFile(),
        () => false
      )
    ) {
      const info = JSON.parse((await fs.readFile(file, 'utf8')).replace(/^\uFEFF/, ''));
      const task = info.playTasks?.find((t) => t.isPrimary) || info.playTasks?.[0];
      relative = task?.path;
      working = task?.workingDir || '.';
      const value = task?.arguments;
      if (typeof value === 'string')
        args = (value.match(/(?:[^\s"]+|"[^"]*")+/g) || []).map((s) => s.replace(/^"|"$/g, ''));
      else if (Array.isArray(value)) args = value.filter((s) => typeof s === 'string');
    }
  }
  let executable = relative && (await inside(dir, relative).catch(() => null));
  if (!executable || !executable.toLowerCase().endsWith('.exe')) {
    const choice = await dialog.showOpenDialog({
      defaultPath: dir,
      properties: ['openFile'],
      filters: [{ name: 'Windows', extensions: ['exe'] }],
    });
    if (choice.canceled) throw Error('Wybierz plik EXE gry.');
    executable = await inside(dir, choice.filePaths[0]);
    working = null;
    args = [];
  }
  if (
    !/\.exe$/i.test(executable) ||
    !(await fs.lstat(executable)).isFile() ||
    !(await (await import('../src/main/reshade.ts')).binaryBits(executable))
  )
    fail();
  return {
    executable,
    workingDir: working ? await inside(dir, working) : path.dirname(executable),
    args,
    version,
  };
}
function downloadArgs(entry, dir, action, options) {
  const dlc = options.dlcs ? '--with-dlcs' : '--skip-dlcs';
  if (entry.store === 'gog') {
    // In gogdl "download" appends the publisher folder. "update" uses the exact target even for a new game.
    return [
      action === 'repair' ? 'repair' : 'update',
      entry.key,
      '--platform',
      'windows',
      '--path',
      dir,
      '--lang',
      options.language,
      dlc,
    ];
  }
  return [
    '-y',
    action,
    entry.key,
    '--base-path',
    path.dirname(dir),
    '--game-folder',
    path.basename(dir),
    '--skip-sdl',
    dlc,
  ];
}
async function prepare(job, home, archived) {
  const { entry, options } = job;
  if (
    !validLanguage(options.language) ||
    typeof options.network !== 'boolean' ||
    typeof options.dlcs !== 'boolean'
  )
    fail();
  const runtime = (await wizard.discoverRuntimes({ home })).find((r) => r.path === options.runtime);
  if (!runtime) throw Error('Wybierz dostępne środowisko Wine lub Proton.');
  const parent = await wizard.resolveInstallParent(path.join(options.root, 'game'), home);
  if (
    !path.isAbsolute(options.root) ||
    parent === '/' ||
    parent !== options.root ||
    (wizard.inHome(home, parent) && parent !== path.join(home, 'Games', 'Wine'))
  )
    fail();
  const prev = archived?.firejail?.privateDir;
  if (
    prev &&
    path.dirname(prev) === parent &&
    archived.runtimeKind === runtime.kind &&
    archived.store?.reuse
  ) {
    await canonical(prev);
    const kind = runtime.kind === 'wine' ? 'prefix' : 'proton-prefix';
    await canonical(path.join(prev, kind));
    await fs.mkdir(path.join(prev, 'game'));
    return {
      ...archived,
      firejail: { enabled: true, privateDir: prev, network: options.network },
      ...(runtime.kind === 'wine' ? { wineBinary: runtime.path } : { protonPath: runtime.path }),
    };
  }
  const leaf =
    entry.name
      .replace(/[^\p{L}\p{N} _-]/gu, '')
      .trim()
      .slice(0, 64) || entry.store;
  const gameDir = await wizard.createGameDirectory(
    parent,
    leaf + ' (' + entry.store + ') ' + randomUUID().slice(0, 8)
  );
  const sandbox = { enabled: true, firejailPath: '/usr/bin/firejail', network: options.network };
  const init = runtime.kind === 'wine' ? prefix.initializeWinePrefix : prefix.initializeProtonPrefix;
  const result = await init({ gameDir, runtime, sandbox, home });
  await fs.mkdir(path.join(gameDir, 'game'));
  return {
    id: entry.id,
    name: entry.name,
    wizardManaged: true,
    installDir: path.join(gameDir, 'game'),
    runtimeKind: runtime.kind,
    firejail: { enabled: true, network: options.network, privateDir: gameDir },
    ...(runtime.kind === 'wine'
      ? { wineBinary: runtime.path, winePrefix: result.winePrefix }
      : { protonPath: runtime.path, protonCompatDataPath: result.protonCompatDataPath }),
    playtimeSeconds: archived?.playtimeSeconds || 0,
    playSessions: archived?.playSessions,
    lastLaunchedAt: archived?.lastLaunchedAt,
    hltb: archived?.hltb,
    favorite: options.favorite || archived?.favorite,
  };
}
async function verifyTarget(game) {
  const dir = game.installDir;
  if (
    identity(game.store?.store, game.store?.key).id !== game.id ||
    dir !== path.join(game.firejail.privateDir, 'game')
  )
    fail();
  await canonical(dir);
  return dir;
}
async function install({ job, client, report, signal, persist, services, archive, inspectGame = inspect }) {
  const { readLibrary, serializeLibrary, writeLibraryUnlocked, app, dialog } = services;
  const { entry, action } = job;
  const existing = (await readLibrary()).games.find((g) => g.id === entry.id);
  if ((action === 'install') === !!existing) fail();
  // Confirm the current manifest before touching files, even with cached UI data.
  const info = await inspectGame(client, entry, signal);
  signal.throwIfAborted();
  if (!existing && !job.profile) {
    job.profile = await prepare(job, app.getPath('home'), await read(archive, null));
    job.profile.store = {
      ...identity(entry.store, entry.key),
      name: entry.name,
      portrait: entry.portrait,
      header: entry.header,
      language: job.options.language,
      dlcs: job.options.dlcs,
    };
    await persist();
  }
  const game = existing || job.profile,
    dir = await verifyTarget(game);
  const options = game.store;
  if (!validLanguage(options.language)) fail();
  if (action === 'install' && !job.started) {
    const { installSize } = await import('../src/installSize.ts');
    const required = installSize(info, options.language, options.dlcs ? info.addons : undefined).disk;
    const space = await fs.statfs(dir);
    if (required > space.bavail * space.bsize) throw Error('Za mało miejsca na dysku.');
  }
  if (entry.store === 'epic') {
    const record = (await read(path.join(client.config, 'installed.json'), {}))[entry.key];
    if (record && path.resolve(record.install_path) !== dir) fail();
  }
  job.started = true;
  await persist();
  signal.throwIfAborted();
  await client.run(downloadArgs(entry, dir, action, options), { signal, report });
  signal.throwIfAborted();
  await verifyTarget(game);
  const start = await program(client, entry, dir, dialog);
  const version = start.version || (action === 'repair' ? game.store.version : info.version);
  const updated = {
    ...game,
    executable: start.executable,
    workingDir: start.workingDir,
    args: existing ? game.args : start.args,
    installedVersion: version,
    store: { ...options, version },
  };
  await serializeLibrary(async () => {
    const library = await readLibrary();
    const index = library.games.findIndex((g) => g.id === game.id);
    if (index === -1 && !existing) library.games.push(updated);
    else if (existing && index >= 0 && JSON.stringify(library.games[index]) === JSON.stringify(existing))
      library.games[index] = updated;
    else throw Error('Gra została zmieniona. Ponów operację.');
    await writeLibraryUnlocked(library, library.revision);
  });
  await fs.rm(archive, { force: true }).catch(() => {});
}
module.exports = { program, install, verifyTarget, downloadArgs };
