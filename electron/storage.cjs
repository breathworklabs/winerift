const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const exec = require('node:util').promisify(require('node:child_process').execFile);
const invalid = () => new Error('Niebezpieczna ścieżka zapisu lub dowiązanie.');
async function size(dir) {
  if (
    !dir ||
    !path.isAbsolute(dir) ||
    dir === '/' ||
    (await fs.realpath(dir)) !== dir ||
    !(await fs.lstat(dir)).isDirectory()
  )
    throw invalid();
  const { stdout } = await exec('/usr/bin/du', ['-sx', '-B1', '--', dir], { timeout: 30000 });
  return parseInt(stdout, 10);
}
async function disposable(dir, kind) {
  try {
    const stat = await fs.lstat(dir);
    if (
      !stat.isDirectory() ||
      stat.uid !== process.getuid() ||
      stat.mode & 0o077 ||
      (await fs.realpath(dir)) !== dir
    )
      return false;
    const mounts = await fs.readFile('/proc/self/mountinfo', 'utf8');
    if (
      mounts.split('\n').some((line) => {
        const mount = (line.split(' ')[4] || '').replace(/\\([0-7]{3})/g, (_, code) =>
          String.fromCharCode(parseInt(code, 8))
        );
        return mount === dir || mount.startsWith(dir + '/');
      })
    )
      return false;
    const entries = await fs.readdir(dir, { withFileTypes: true });
    if (kind === 'session')
      return entries.length === 1 && entries[0].name === 'writes' && entries[0].isDirectory();
    if (
      !entries.every((e) =>
        e.isDirectory() ? e.name === 'drive_c' : e.isFile() && ['user.reg', 'manifest.json'].includes(e.name)
      )
    )
      return false;
    const manifest = JSON.parse(await fs.readFile(path.join(dir, 'manifest.json'), 'utf8'));
    return manifest?.version === 1 && /^[0-9a-f]{64}$/.test(manifest.files?.['user.reg']);
  } catch {
    return false;
  }
}
async function inventory(games, saves, modStore) {
  const items = [];
  async function add(game, kind, file, label, removable = false, session) {
    try {
      const bytes = await size(file);
      const stat = await fs.lstat(file, { bigint: true });
      const id = createHash('sha256')
        .update(
          JSON.stringify([file, game.id, kind, String(stat.dev), String(stat.ino), String(stat.ctimeNs)])
        )
        .digest('hex');
      items.push({ id, kind, name: game.name, label, bytes, file, removable, session, gameId: game.id });
    } catch (error) {
      if (error.code !== 'ENOENT')
        items.push({
          id: 'error-' + items.length,
          kind,
          name: game.name,
          label,
          bytes: null,
          removable: false,
        });
    }
  }
  for (const game of games) {
    const priv = game.firejail?.privateDir;
    const prefix = game.protonCompatDataPath || game.winePrefix;
    if (prefix) await add(game, 'prefix', prefix, prefix);
    if (!game.wizardManaged || !priv || !path.isAbsolute(priv) || priv === '/') continue;
    await add(game, 'mods', modStore.location(game.id), '');
    for (const entry of await modStore.listSessions(game.id)) {
      if (
        !Number.isSafeInteger(entry?.bytes) ||
        typeof entry.stage !== 'string' ||
        !/^[a-f0-9-]{36}$/.test(entry.id) ||
        !/^\.wgm-mods-[A-Za-z0-9]{6}$/.test(path.basename(entry.stage)) ||
        path.dirname(entry.stage) !== path.dirname(priv)
      )
        continue;
      await add(
        game,
        'session',
        entry.stage,
        entry.created,
        await disposable(entry.stage, 'session'),
        entry.id
      );
    }
    if (game.winePrefix !== path.join(priv, 'prefix')) continue;
    const dirs = await fs.readdir(priv, { withFileTypes: true }).catch(() => []);
    for (const item of dirs) {
      if (!item.isDirectory() || !/^\.dxvk-(backup|update-[1-9]\d{0,7})$/.test(item.name)) continue;
      const target = path.join(priv, item.name);
      await add(
        game,
        'dxvk',
        target,
        item.name,
        item.name.startsWith('.dxvk-update-') && (await disposable(target, 'dxvk'))
      );
    }
  }
  for (const item of await saves.history()) {
    if (item.reason !== 'damaged')
      await add(
        { id: item.gameId, name: item.gameName },
        'save',
        saves.location(item.id),
        item.created,
        true
      );
  }
  const protectedPaths = games
    .flatMap((g) => [
      g.firejail?.privateDir,
      g.winePrefix,
      g.protonCompatDataPath,
      g.workingDir,
      g.installDir,
      g.executable,
      g.launchScript,
    ])
    .filter((p) => typeof p === 'string' && path.isAbsolute(p));
  const actual = await Promise.all(protectedPaths.map((p) => fs.realpath(p).catch(() => path.resolve(p))));
  for (const row of items)
    if (row.removable && actual.some((p) => p === row.file || p.startsWith(row.file + '/')))
      row.removable = false;
  return items.sort((a, b) => b.bytes - a.bytes);
}
function registerStorage({
  ipcMain,
  readLibrary,
  modStore,
  saves,
  gate,
  serializeLibrary,
  shell,
  dialog,
  verifyGameStopped,
  uiText,
}) {
  const list = async () => inventory((await readLibrary()).games, saves, modStore);
  ipcMain.handle('storage:list', async () =>
    (await list()).map(({ id, kind, name, label, bytes, removable }) => ({
      id,
      kind,
      name,
      label,
      bytes,
      removable,
    }))
  );
  ipcMain.handle(
    'storage:trash',
    gate.write((_, id) =>
      serializeLibrary(async () => {
        const item = (await list()).find((i) => i.id === id && i.removable);
        if (!item) throw invalid();
        const message = uiText('Przenieść do kosza?', 'Move to trash?');
        const detail =
          item.name +
          '\n' +
          item.file +
          '\n' +
          uiText(
            'Utracisz dostęp do tej kopii lub zmian w sesji z poziomu WineRift.',
            'This backup or session data will no longer be available in WineRift.'
          );
        const answer = await dialog.showMessageBox({
          type: 'warning',
          message,
          detail,
          buttons: [uiText('Do kosza', 'Move to trash'), uiText('Anuluj', 'Cancel')],
          cancelId: 1,
          defaultId: 1,
        });
        if (answer.response !== 0) return false;
        const current = (await list()).find((i) => i.id === id && i.removable);
        if (!current || current.file !== item.file || current.bytes !== item.bytes) throw invalid();
        if (!(await verifyGameStopped()))
          throw new Error('Zamknij gry, Wine, Proton i Firejail przed zmianą zapisów.');
        await shell.trashItem(item.file);
        if (item.session) await modStore.forgetSession(item.gameId, item.session);
        return true;
      })
    )
  );
}
module.exports = { registerStorage, inventory };
