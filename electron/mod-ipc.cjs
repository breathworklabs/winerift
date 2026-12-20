const path = require('node:path');
const fs = require('node:fs/promises');
function registerMods({
  app,
  ipcMain,
  dialog,
  shell,
  gate,
  store,
  saves,
  readLibrary,
  verifyGameStopped,
  uiText,
}) {
  async function find(id) {
    const game = (await readLibrary()).games.find((g) => g.id === id);
    if (!game?.wizardManaged || game.launchScript) throw new Error('Nie znaleziono zapisanej gry.');
    return game;
  }
  ipcMain.handle('mods:list', async (_, id) => store.inspect(await find(id)));
  ipcMain.handle('mods:map', async (_, id, strip, target) => store.map(await find(id), strip, target));
  ipcMain.handle(
    'mods:change',
    gate.write(async (_, id, action, arg) => {
      const game = await find(id);
      if (!(await verifyGameStopped()))
        throw new Error('Zamknij gry, Wine, Proton i Firejail przed zmianą modów.');
      if (['zip', 'folder', 'drop'].includes(action)) {
        let source = arg;
        if (action !== 'drop') {
          const result = await dialog.showOpenDialog(
            action === 'folder'
              ? { properties: ['openDirectory'] }
              : { properties: ['openFile'], filters: [{ name: 'ZIP', extensions: ['zip'] }] }
          );
          if (result.canceled || !result.filePaths.length) return null;
          source = result.filePaths[0];
        } else {
          if (typeof source !== 'string' || !path.isAbsolute(source))
            throw new Error('Nieprawidłowa ścieżka lokalnego zasobu.');
          const answer = await dialog.showMessageBox({
            type: 'question',
            buttons: [uiText('Sprawdź paczkę', 'Inspect package'), uiText('Anuluj', 'Cancel')],
            defaultId: 1,
            cancelId: 1,
            message: uiText('Odczytać pliki moda?', 'Read mod files?'),
            detail: source,
          });
          if (answer.response !== 0) return null;
        }
        return store.preview(game, source);
      }
      await saves.ensureReady?.(id);
      if (action === 'recover') {
        const restored = await require('./mod-recovery.cjs').restoreFile(
          game,
          store,
          saves,
          arg?.id,
          arg?.name,
          async (file, exists) => {
            const result = await dialog.showMessageBox({
              type: 'warning',
              cancelId: 1,
              defaultId: 1,
              buttons: [uiText('Przywróć', 'Restore'), uiText('Anuluj', 'Cancel')],
              message: uiText('Przywrócić plik z sesji modów?', 'Restore file from mod session?'),
              detail:
                file +
                (exists
                  ? '\n' +
                    uiText(
                      'Najpierw powstanie kopia obecnych zapisów.',
                      'Current saves will be backed up first.'
                    )
                  : ''),
            });
            return result.response === 0;
          },
          verifyGameStopped
        );
        if (restored) await require('./game-usage.cjs').markUsageDirty(app, id);
        return restored ? store.inspect(game) : null;
      }
      if (action === 'open') {
        const session = (await store.listSessions(id)).find((s) => s.id === arg?.id);
        if (!session || !session.bytes) throw new Error('Nieprawidłowa ścieżka lokalnego zasobu.');
        const dir = path.join(session.stage, 'writes');
        if ((await fs.realpath(dir)) !== dir) throw new Error('Nieprawidłowa ścieżka lokalnego zasobu.');
        const error = await shell.openPath(dir);
        if (error) throw new Error(error);
        return;
      }
      const state = await store.change(game, action, arg);
      if (['add', 'remove'].includes(action)) await require('./game-usage.cjs').markUsageDirty(app, id);
      return state;
    })
  );
}
module.exports = { registerMods };
