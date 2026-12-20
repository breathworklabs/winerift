const path = require('node:path');
const fs = require('node:fs/promises');
function registerMods({ ipcMain, dialog, shell, gate, store, readLibrary, verifyGameStopped, uiText }) {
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
      if (action === 'open') {
        const session = (await store.listSessions(id)).find((s) => s.id === arg?.id);
        if (!session || !session.bytes) throw new Error('Nieprawidłowa ścieżka lokalnego zasobu.');
        const dir = path.join(session.stage, 'writes');
        if ((await fs.realpath(dir)) !== dir) throw new Error('Nieprawidłowa ścieżka lokalnego zasobu.');
        const error = await shell.openPath(dir);
        if (error) throw new Error(error);
        return;
      }
      return store.change(game, action, arg);
    })
  );
}
module.exports = { registerMods };
