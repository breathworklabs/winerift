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
async function managedFolders(game, modStore) {
  const priv = game.firejail?.privateDir;
  if (!game.wizardManaged || !priv || !path.isAbsolute(priv) || priv === '/') return [];
  const folders = [{ kind: 'mods', file: modStore.location(game.id), label: '' }];
  for (const entry of await modStore.listSessions(game.id)) {
    if (
      !Number.isSafeInteger(entry?.bytes) ||
      typeof entry.stage !== 'string' ||
      !/^[a-f0-9-]{36}$/.test(entry.id) ||
      !/^\.wgm-mods-[A-Za-z0-9]{6}$/.test(path.basename(entry.stage)) ||
      ![path.dirname(priv), priv].includes(path.dirname(entry.stage))
    )
      continue;
    folders.push({
      kind: 'session',
      file: entry.stage,
      label: entry.created,
      session: entry.id,
      canRemove: true,
    });
  }
  if (game.winePrefix !== path.join(priv, 'prefix')) return folders;
  const dirs = await fs.readdir(priv, { withFileTypes: true }).catch(() => []);
  for (const item of dirs) {
    if (!item.isDirectory() || !/^\.dxvk-(backup|update-[1-9]\d{0,7})$/.test(item.name)) continue;
    const target = path.join(priv, item.name);
    folders.push({
      kind: 'dxvk',
      file: target,
      label: item.name,
      canRemove: item.name.startsWith('.dxvk-update-'),
    });
  }
  return folders;
}
async function inventory(games, saves, modStore, only) {
  const items = [];
  async function add(game, kind, file, label, removable = false, session) {
    try {
      if (only && only.file !== file) return;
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
    if (only && (only.kind === 'save' || game.id !== only.gameId)) continue;
    const prefix = game.protonCompatDataPath || game.winePrefix;
    if (prefix) await add(game, 'prefix', prefix, prefix);
    for (const { kind, file, label, session, canRemove } of await managedFolders(game, modStore)) {
      if (only && file !== only.file) continue;
      await add(game, kind, file, label, !!canRemove && (await disposable(file, kind)), session);
    }
  }
  let backups = [];
  if (!only) backups = await saves.history();
  else if (only.kind === 'save') {
    const id = path.basename(only.file);
    const data = await saves.read(id);
    backups = [{ ...data, id }];
  }
  for (const item of backups) {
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
  app,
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
  const usage = require('./game-usage.cjs').createGameUsage({
    app,
    readLibrary,
    saves,
    folders: (game) => managedFolders(game, modStore),
  });
  ipcMain.handle('storage:summary', usage.summary);
  ipcMain.handle('storage:game', (_, id, refresh) =>
    usage(id, refresh === 'cached' ? 'cached' : refresh === true)
  );
  const candidates = new Map();
  const list = async (only) => inventory((await readLibrary()).games, saves, modStore, only);
  const refresh = async () => {
    const rows = await list();
    candidates.clear();
    for (const row of rows) if (row.removable) candidates.set(row.id, row);
    return rows;
  };
  ipcMain.handle('storage:list', async () =>
    (await refresh()).map(({ id, kind, name, label, bytes, removable }) => ({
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
        const cached = candidates.get(id);
        if (!cached) throw invalid();
        const item = (await list(cached)).find((i) => i.id === id && i.removable);
        if (!item) throw invalid();
        await saves.ensureReady?.(item.kind === 'save' ? undefined : item.gameId);
        const changed = async () => {
          if (item.kind !== 'session') return false;
          const session = (await modStore.listSessions(item.gameId)).find(
            (s) => s.id === item.session && s.stage === item.file
          );
          if (!session) throw invalid();
          return require('./mod-recovery.cjs')
            .hasChanges(session)
            .catch(() => true);
        };
        const risk = await changed();
        const message = risk
          ? uiText(
              'Możesz utracić postęp w grze. Przenieść sesję do kosza?',
              'You may lose game progress. Move session to trash?'
            )
          : uiText('Przenieść do kosza?', 'Move to trash?');
        const detail =
          (risk
            ? uiText(
                'Sesja może zawierać inne zapisy niż folder gry. Sprawdź je w zakładce Mody przed usunięciem.',
                'Session saves may differ from game files. Review them on the Mods tab before removal.'
              ) + '\n\n'
            : '') +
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
        const current = (await list(item)).find((i) => i.id === id && i.removable);
        if (!current || current.file !== item.file || current.bytes !== item.bytes) throw invalid();
        if (!(await verifyGameStopped()))
          throw new Error('Zamknij gry, Wine, Proton i Firejail przed zmianą zapisów.');
        if (!risk && (await changed())) throw invalid();
        await shell.trashItem(item.file);
        await require('./game-usage.cjs').markUsageDirty(app, item.gameId);
        candidates.delete(id);
        if (item.session) await modStore.forgetSession(item.gameId, item.session);
        return true;
      })
    )
  );
}
module.exports = { registerStorage, inventory };
