const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const { withProfileBackup } = require('./profile-backup.cjs');
const { validateGames } = require('./library-history.cjs');
function registerLibrary({ app, ipcMain, beforeEdit }) {
  const DATA_FILE = () => path.join(app.getPath('userData'), 'library.json');
  const MENU_FILE = path.join(app.getPath('home'), '.local/bin/gry-wine-menu');
  let libraryQueue = Promise.resolve();
  function serializeLibrary(task) {
    const result = libraryQueue.then(task);
    libraryQueue = result.then(
      () => undefined,
      () => undefined
    );
    return result;
  }
  function revisionOf(data) {
    return createHash('sha256').update(JSON.stringify(data.games)).digest('hex');
  }
  async function readLibrary() {
    try {
      const data = JSON.parse(await fs.readFile(DATA_FILE(), 'utf8'));
      if (!data || data.version !== 1 || !Array.isArray(data.games))
        throw new Error('Nieprawidłowy format biblioteki gier. Plik pozostawiono bez zmian.');
      validateGames(data);
      return { ...data, revision: revisionOf(data) };
    } catch (e) {
      if (e.code === 'ENOENT') {
        const empty = { version: 1, games: [] };
        return { ...empty, revision: revisionOf(empty) };
      }
      throw new Error(`Nie można odczytać biblioteki gier; plik nie został zmieniony: ${e.message}`, {
        cause: e,
      });
    }
  }
  async function writeLibraryUnlocked(data, expectedRevision) {
    if (!data || !Array.isArray(data.games) || data.games.length > 2000)
      throw new Error('Nieprawidłowa biblioteka gier.');
    const current = await readLibrary();
    if (typeof expectedRevision !== 'string' || expectedRevision !== current.revision)
      throw new Error('Biblioteka została zmieniona. Odśwież widok przed zapisem.');
    validateGames(data);
    if (beforeEdit) {
      const byId = new Map(data.games.map((g) => [g.id, g]));
      for (const old of current.games) {
        const next = byId.get(old.id);
        if (!next || JSON.stringify(next) !== JSON.stringify(old)) await beforeEdit(old, next);
      }
    }
    const existingById = new Map(current.games.map((game) => [game.id, game]));
    const mergedGames = data.games.map((game) => {
      const previous = existingById.get(game.id);
      return previous
        ? {
            ...withProfileBackup(previous, game),
            playSessions: previous.playSessions,
            lastLaunchedAt: previous.lastLaunchedAt,
            playtimeSeconds: previous.playtimeSeconds || 0,
          }
        : game;
    });
    const file = DATA_FILE();
    await fs.mkdir(path.dirname(file), { recursive: true });
    await require('./library-history.cjs').saveLibraryFile(file, { version: 1, games: mergedGames });
  }
  function parseLegacyMenu(text) {
    const rows = [...text.matchAll(/"([^"]+)"\)\s*exec\s+"\$HOME\/(\.local\/bin\/[^"]+)"/g)];
    const seenScripts = new Set();
    return rows.flatMap(([, name, script]) => {
      const launchScript = path.join(app.getPath('home'), script);
      if (seenScripts.has(launchScript)) return [];
      seenScripts.add(launchScript);
      return [{ id: `legacy-${randomUUID()}`, name, launchScript, source: 'legacy', playtimeSeconds: 0 }];
    });
  }

  ipcMain.handle('library:get', readLibrary);
  ipcMain.handle('library:save', async (_event, data) =>
    serializeLibrary(async () => {
      await writeLibraryUnlocked(data, data?.revision);
      return true;
    })
  );
  ipcMain.handle('library:import-legacy', async () =>
    serializeLibrary(async () => {
      const source = await fs.readFile(MENU_FILE, 'utf8');
      const current = await readLibrary();
      const known = new Set(current.games.map((g) => g.launchScript));
      const imported = parseLegacyMenu(source).filter((g) => !known.has(g.launchScript));
      current.games.push(...imported);
      await writeLibraryUnlocked(current, current.revision);
      return { games: imported, total: current.games.length };
    })
  );

  return { readLibrary, writeLibraryUnlocked, serializeLibrary, DATA_FILE };
}
module.exports = { registerLibrary };
