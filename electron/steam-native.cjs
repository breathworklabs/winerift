const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { validId, isGame } = require('./steam-local.cjs');
const { playStore } = require('./steam-play-store.cjs');
const { downloadDepot } = require('./steam-depot.cjs');
const { findGameProcess } = require('./steam-process.cjs');
const { measure } = require('./game-usage.cjs');

function location(root, id) {
  if (
    !validId(id) ||
    typeof root !== 'string' ||
    !path.isAbsolute(root) ||
    root === '/' ||
    root !== path.resolve(root) ||
    root.includes('\0')
  )
    throw Error('folder');
  const parent = path.join(root, 'WineRift Steam');
  const folder = path.join(parent, String(id));
  return { parent, folder, install: path.join(folder, 'game'), marker: path.join(folder, '.winerift') };
}

async function directoryOnly(folder) {
  if ((await fs.realpath(folder)) !== folder || !(await fs.lstat(folder)).isDirectory())
    throw Error('folder');
}
async function verify(id, entry) {
  const paths = location(entry.root, id);
  const { marker, install } = paths;
  await directoryOnly(install);
  const spec = await fs.lstat(marker);
  if (
    !spec.isFile() ||
    spec.size !== 36 ||
    !/^[a-f0-9-]{36}$/.test(entry.owner) ||
    (await fs.readFile(marker, 'utf8')) !== entry.owner
  )
    throw Error('folder');
  return paths;
}

function describe(id, entry, present, running) {
  const partial = !entry.completed;
  return {
    appId: id,
    name: entry.name,
    library: entry.root,
    install: present && !partial ? location(entry.root, id).install : undefined,
    native: entry.platform,
    runtime: entry.platform === 'linux' ? 'linux' : 'proton',
    state: !present ? 'unavailable' : partial ? 'installing' : 'installed',
    transfer: partial ? { paused: !running } : undefined,
    bytes: entry.bytes,
    lastUpdated: entry.completed,
  };
}

async function freeBytes(root) {
  for (let probe = root; ; probe = path.dirname(probe)) {
    try {
      const fsInfo = await fs.statfs(probe);
      return fsInfo.bavail * fsInfo.bsize;
    } catch (e) {
      if (e.code !== 'ENOENT' || probe === '/') throw e;
    }
  }
}

// A resumed install must not write through user-added symlinks or hardlinks.
// Never infer ownership of a folder just because the name matches an AppID.
async function checkPartial(root, signal) {
  const pending = [root];
  while (pending.length) {
    signal.throwIfAborted();
    const dir = pending.pop();
    await directoryOnly(dir);
    for await (const item of await fs.opendir(dir)) {
      signal.throwIfAborted();
      const file = path.join(dir, item.name);
      if (item.isDirectory()) pending.push(file);
      else if (!item.isFile() || (await fs.lstat(file)).nlink !== 1) throw Error('folder');
    }
  }
}

async function reserve(root, id, title, platform) {
  const { parent, folder, install, marker } = location(root, id);
  await fs.mkdir(root, { recursive: true, mode: 0o700 });
  await directoryOnly(root);
  await fs.mkdir(parent, { recursive: true, mode: 0o700 });
  await directoryOnly(parent);
  await fs.mkdir(folder, { mode: 0o700 });
  const owner = randomUUID();
  try {
    await fs.writeFile(marker, owner, { mode: 0o600, flag: 'wx' });
    await fs.mkdir(install, { mode: 0o700 });
  } catch (error) {
    await fs.unlink(marker).catch(() => {});
    await fs.rmdir(folder).catch(() => {});
    throw error;
  }
  return { root, owner, name: title, platform };
}

async function clearEmpty(id, entry) {
  const { install, marker, folder } = await verify(id, entry);
  await fs.rmdir(install);
  await fs.unlink(marker);
  await fs.rmdir(folder);
}

function steamNative({
  directory,
  dialog,
  shell,
  uiText,
  changed,
  launch,
  login,
  download = downloadDepot,
  find = findGameProcess,
  defaultRoot = () => require('./wizard-runtime.cjs').defaultRoot,
}) {
  const records = playStore(directory, 'steam-native.json');
  const choices = new Map();
  let current;
  const busy = (id) => !!current && (id === undefined || id === current.id);
  const status = (id) => (busy(id) ? current.status : undefined);
  const active = () => (current?.controller ? current.id : undefined);
  const cancel = (id) => {
    if (busy(id) && current.controller && current.status.phase !== 'finishing') current.controller.abort();
  };

  async function scan(local) {
    try {
      await records.ready();
    } catch {
      // Damage to our own registry should not hide the client's installations.
      return { ...local, failed: [...local.failed, 'WineRift Steam'] };
    }
    const games = new Map(local.games.map((game) => [game.appId, game]));
    for (const id of records.ids()) {
      const record = records.get(id);
      if (!record) continue;
      if (
        !isGame(id, record.name) ||
        typeof record.root !== 'string' ||
        !path.isAbsolute(record.root) ||
        !['linux', 'windows'].includes(record.platform)
      ) {
        local = { ...local, failed: [...local.failed, 'WineRift Steam'] };
        continue;
      }
      const present = await verify(id, record).then(
        () => true,
        () => false
      );
      if (present || !games.has(id)) games.set(id, describe(id, record, present, busy(id)));
    }
    return { ...local, games: [...games.values()] };
  }

  async function options(id, pick) {
    await records.ready();
    const entry = records.get(id);
    if (entry?.completed) throw Error('installed');
    let root = entry?.root || choices.get(id) || defaultRoot();
    if (pick && !entry) {
      const chosen = await dialog.showOpenDialog({
        title: uiText('Wybierz folder dla gier WineRift', 'Choose a WineRift games folder'),
        defaultPath: root,
        properties: ['openDirectory', 'createDirectory'],
      });
      if (!chosen.canceled && chosen.filePaths.length) {
        root = await fs.realpath(chosen.filePaths[0]);
        await directoryOnly(root);
      }
    }
    const { install } = location(root, id);
    const free = await freeBytes(root);
    choices.set(id, root);
    return { install, free, resume: entry?.platform, proton: await launch.protonAvailable() };
  }

  async function start(game, platform, remember = false) {
    const id = game.appId;
    if (current || !choices.has(id) || !isGame(id, game.name) || !['linux', 'windows'].includes(platform))
      throw Error('options');
    const root = choices.get(id);
    const job = { id, controller: new AbortController(), status: { phase: 'preparing' } };
    const signal = job.controller.signal;
    current = job;
    let entry,
      prepared = false;
    try {
      await records.ready();
      entry = records.get(id);
      if (entry) {
        if (entry.completed || entry.platform !== platform || entry.root !== root) throw Error('options');
        const paths = await verify(id, entry);
        await checkPartial(paths.install, signal);
      } else {
        signal.throwIfAborted();
        entry = await reserve(root, id, game.name, platform);
        try {
          await records.update(id, () => entry);
        } catch (error) {
          await clearEmpty(id, entry).catch(() => {});
          throw error;
        }
      }
      prepared = true;
      changed();
      const paths = await verify(id, entry);
      await download({
        directory: path.join(directory, 'steam-native'),
        login,
        remember,
        id,
        platform,
        target: paths.install,
        signal,
        report: (update) => {
          if (current !== job || signal.aborted) return;
          job.status = update;
        },
      });
      signal.throwIfAborted();
      job.status = { phase: 'finishing', percent: 100 };
      await verify(id, entry);
      const files = await fs.readdir(paths.install);
      if (!files.some((name) => !name.startsWith('.'))) throw Error('incomplete');
      const bytes = (await measure(new Map([[paths.install, 'installation']]))).rows[0]?.bytes;
      if (!bytes) throw Error('incomplete');
      const done = { ...entry, bytes, completed: Date.now() };
      await records.update(id, () => done);
      choices.delete(id);
      await launch.setupNative(describe(id, done, true, false)).catch(() => {});
      return { outcome: 'installed' };
    } catch (error) {
      if (prepared && entry && !entry.completed) {
        // Only rmdir can remove the game folder here. Any partial download is preserved.
        await clearEmpty(id, entry)
          .then(() => records.update(id, () => undefined))
          .catch(() => {});
      }
      const reason = signal.aborted
        ? 'cancelled'
        : error.code === 'ENOSPC'
          ? 'space'
          : [
                'options',
                'integrity',
                'tool',
                'folder',
                'login',
                'access',
                'os',
                'space',
                'qr',
                'incomplete',
                'download',
              ].includes(error.message)
            ? error.message
            : prepared
              ? 'download'
              : 'folder';
      return { outcome: reason };
    } finally {
      current = undefined;
      changed();
    }
  }

  async function remove(id, allowed) {
    if (current)
      throw Error(uiText('Poczekaj na zakończenie pobierania.', 'Wait for the download to finish.'));
    current = { id, status: { phase: 'removing' } };
    try {
      await records.ready();
      const entry = records.get(id);
      if (!entry) throw Error('Unknown WineRift installation');
      const { folder, install } = await verify(id, entry);
      const answer = await dialog.showMessageBox({
        type: 'warning',
        defaultId: 1,
        cancelId: 1,
        buttons: [uiText('Przenieś do kosza', 'Move to trash'), uiText('Anuluj', 'Cancel')],
        message: entry.name,
        detail:
          uiText(
            'Do kosza trafi folder WineRift Native wraz z plikami i zapisami w tym folderze. Osobny folder Protona pozostanie na dysku.',
            'The WineRift Native folder, including any saves inside it, will move to the trash. The separate Proton folder will stay on disk.'
          ) +
          '\n\n' +
          folder,
      });
      if (answer.response !== 0) return false;
      if (!allowed() || (await find(install)))
        throw Error(uiText('Najpierw zamknij grę.', 'Close the game first.'));
      await verify(id, entry);
      const contents = await fs.readdir(folder);
      if (contents.some((name) => name !== '.winerift' && name !== 'game'))
        throw Error('Unexpected files in WineRift folder');
      await shell.trashItem(folder);
      await records.update(id, () => undefined);
      choices.delete(id);
      return true;
    } finally {
      current = undefined;
      changed();
    }
  }
  return { scan, options, start, remove, status, active, busy, cancel };
}
module.exports = { steamNative, location };
