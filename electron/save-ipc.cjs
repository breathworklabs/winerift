const fs = require('node:fs/promises');
const path = require('node:path');
const { validateTrashTargets } = require('./safety.cjs');
function registerSaves({
  app,
  ipcMain,
  dialog,
  shell,
  BrowserWindow,
  gate,
  uiText,
  running,
  readLibrary,
  writeLibraryUnlocked,
  serializeLibrary,
  wizardSessions,
  saves,
  modStore,
  pendingPlaytime,
  stores,
  verifyGameStopped,
}) {
  function canRemove(id) {
    if (pendingPlaytime?.(id))
      throw new Error(uiText('Najpierw ponów zapis czasu gry.', 'Retry saving playtime first.'));
  }
  async function saveGameById(id) {
    const game = (await readLibrary()).games.find((item) => item.id === id);
    if (!game) throw new Error('Nie znaleziono gry.');
    return game;
  }
  ipcMain.handle('saves:verify', (_, id) => saves.verify(id));
  ipcMain.handle('saves:history', (_event, id) => saves.history(id));
  ipcMain.handle('saves:scan', async (_event, id) => saves.scan(await saveGameById(id)));
  ipcMain.handle('saves:open', async (_event, id) => {
    await saves.read(id);
    const error = await shell.openPath(saves.location(id));
    if (error) throw new Error(error);
  });
  ipcMain.handle(
    'saves:change',
    gate.write(async (_event, id, action, backupId) =>
      serializeLibrary(async () => {
        const game = await saveGameById(id);
        if (action === 'choose' || action === 'clear') {
          let dir = '';
          if (action === 'choose') {
            const choice = await dialog.showOpenDialog({
              properties: ['openDirectory'],
              title: uiText('Wybierz folder zapisów gry', 'Choose a save folder'),
            });
            if (choice.canceled) return false;
            dir = await fs.realpath(choice.filePaths[0]);
          }
          await saves.setFolder(id, dir);
          return true;
        }
        let transferPaths;
        if (action === 'restore' || action === 'transfer') {
          const info = await saves.read(backupId);
          if (action === 'transfer') transferPaths = await saves.planTransfer(game, backupId);
          else if (info.gameId !== id) throw new Error('Nie znaleziono gry.');
          const answer = await dialog.showMessageBox({
            type: 'warning',
            defaultId: 1,
            cancelId: 1,
            buttons: [uiText('Przywróć', 'Restore'), uiText('Anuluj', 'Cancel')],
            message: game.name + ' — ' + new Date(info.created).toLocaleString(),
            detail: transferPaths
              ? uiText(
                  'Zostanie utworzona kopia bieżących zapisów. Sprawdź lokalizacje docelowe:',
                  'Current saves will be backed up. Review the destination paths:'
                ) +
                '\n' +
                info.gameName +
                ' → ' +
                game.name +
                '\n' +
                [...new Set(transferPaths.map((file) => path.dirname(file)))].join('\n') +
                '\n' +
                transferPaths.length +
                uiText(' plików', ' files')
              : uiText(
                  'Zastąpimy pliki z kopii w ich pierwotnych lokalizacjach. Najpierw zabezpieczymy bieżące zapisy. Pozostałe pliki pozostaną na miejscu.',
                  'Files will be replaced at their original locations after backing up current saves. Other files will stay in place.'
                ),
          });
          if (answer.response !== 0) return false;
        }
        if (!(await verifyGameStopped()))
          throw new Error('Zamknij gry, Wine, Proton i Firejail przed zmianą zapisów.');
        if (action === 'restore' || action === 'transfer') await saves.restore(game, backupId, transferPaths);
        else if (action === 'backup') {
          if (!(await saves.backup(game, 'manual'))) throw new Error('Nie znaleziono plików zapisów.');
        } else throw new Error('Nieprawidłowa operacja na zapisach.');
        await require('./game-usage.cjs').markUsageDirty(app, id);
        return true;
      })
    )
  );

  ipcMain.handle(
    'game:delete',
    gate.write(async (event, request) =>
      serializeLibrary(async () => {
        const { id, deleteInstall = false, deletePrefix = false } = request || {};
        if (
          typeof id !== 'string' ||
          !id ||
          (deleteInstall !== true && deleteInstall !== false) ||
          (deletePrefix !== true && deletePrefix !== false)
        )
          throw new Error('Nieprawidłowe żądanie usunięcia.');
        canRemove(id);
        await saves.ensureReady?.(id);
        if (running.has(id))
          throw new Error('Nie można usuwać gry podczas jej uruchamiania. Zakończ grę i spróbuj ponownie.');
        const library = await readLibrary();
        const game = library.games.find((g) => g.id === id);
        if (!game) throw new Error('Nie znaleziono gry.');
        if (game.store && !deleteInstall) throw Error('Wybierz katalog gry.');
        if (game.wizardManaged && modStore) {
          const sessions = await modStore.listSessions(id);
          for (const session of sessions) {
            const priv = game.firejail?.privateDir;
            if (
              !session.bytes ||
              !priv ||
              typeof session.stage !== 'string' ||
              ![priv, path.dirname(priv)].includes(path.dirname(session.stage))
            )
              continue;
            if (
              !(await require('./mod-recovery.cjs')
                .hasChanges(session)
                .catch(() => true))
            )
              continue;
            const answer = await dialog.showMessageBox({
              type: 'warning',
              message: uiText('Usunąć grę z nieodzyskanymi zapisami?', 'Remove game with unrecovered saves?'),
              detail:
                game.name +
                ' · ' +
                uiText(
                  'Po usunięciu wpisu nie odzyskasz plików sesji przez zakładkę Mody. Sprawdź je przed usunięciem.',
                  'Removing this entry will disable recovery from the Mods tab. Review your session files first.'
                ),
              buttons: [uiText('Kontynuuj', 'Continue'), uiText('Anuluj', 'Cancel')],
              cancelId: 1,
              defaultId: 1,
            });
            if (answer.response !== 0) return { cancelled: true };
            break;
          }
        }
        const options = {
          game,
          games: library.games,
          installDir: deleteInstall,
          winePrefix: deletePrefix,
          home: app.getPath('home'),
          userData: app.getPath('userData'),
        };
        async function checkTargets(snapshot, selected) {
          if (!deleteInstall && !deletePrefix) return [];
          const pending = (await wizardSessions.list()).filter(
            (item) => item.stage !== 'saved' && item.contextId !== selected.installerContextId
          );
          const games = [
            ...snapshot.games,
            ...pending.map((item) => ({ name: item.name, installDir: item.gameDir })),
          ];
          return validateTrashTargets({ ...options, game: selected, games });
        }
        let targets = await checkTargets(library, game);
        if (targets.length) {
          const identity = async (target) => {
            const stat = await fs.lstat(target, { bigint: true });
            return [stat.dev, stat.ino, stat.birthtimeNs].join('/');
          };
          const preview = await saves.scan(game);
          const backupNote = preview.files.length
            ? uiText(
                'Najpierw utworzymy kopię wykrytych zapisów. Liczba plików — ',
                'Detected saves will be backed up first. Files — '
              ) + preview.files.length
            : uiText(
                'Nie znaleziono zapisów. Kontynuacja przeniesie pliki do kosza bez kopii. Możesz anulować i wskazać folder zapisów.',
                'No saves found. Continuing will move files to the trash without a backup. Cancel to choose a save folder.'
              );
          const confirmedTargets = [...targets];
          const identities = await Promise.all(targets.map(identity));
          const answer = await dialog.showMessageBox({
            ...(BrowserWindow.getFocusedWindow() ? { parent: BrowserWindow.getFocusedWindow() } : {}),
            type: 'warning',
            buttons: [uiText('Do kosza', 'Move to trash'), uiText('Anuluj', 'Cancel')],
            defaultId: 1,
            cancelId: 1,
            detail: backupNote,
            title: uiText('Usuń pliki gry', 'Remove game files'),
            message: `${uiText('Wybrane katalogi zostaną przeniesione do kosza.', 'The selected directories will be moved to the trash.')}\n\n${targets.join('\n')}`,
          });
          if (answer.response !== 0) return { cancelled: true };
          if (running.has(id)) throw new Error('Gra zaczęła działać w trakcie potwierdzania usunięcia.');
          const latest = await readLibrary();
          const currentGame = latest.games.find((g) => g.id === id);
          if (!currentGame) throw new Error('Wpis gry zmienił się podczas potwierdzania usunięcia.');
          targets = await checkTargets(latest, currentGame);
          if (!(await verifyGameStopped()))
            throw new Error('Zamknij Wine, Proton i Firejail przed przeniesieniem plików do kosza.');
          if (
            targets.length !== confirmedTargets.length ||
            targets.some((target, index) => target !== confirmedTargets[index])
          )
            throw new Error(
              'Ścieżki zmieniły się podczas potwierdzania. Niczego nie usunięto; sprawdź konfigurację i spróbuj ponownie.'
            );
          if (JSON.stringify(await saves.scan(currentGame)) !== JSON.stringify(preview))
            throw new Error('Lista zapisów zmieniła się. Sprawdź ją ponownie.');
          if (preview.files.length && !(await saves.backup(currentGame, 'delete')))
            throw new Error('Nie znaleziono plików zapisów.');
          if (!(await verifyGameStopped()))
            throw new Error('Zamknij gry, Wine, Proton i Firejail przed zmianą zapisów.');
          canRemove(id);
          const forgetStore = game.store ? await stores.removing(currentGame, !deletePrefix) : null;
          const moved = [];
          try {
            for (const [index, target] of targets.entries()) {
              if ((await fs.realpath(target)) !== target || (await identity(target)) !== identities[index]) {
                throw new Error('Katalog zmienił się po potwierdzeniu. Sprawdź ścieżki i spróbuj ponownie.');
              }
              await shell.trashItem(target);
              moved.push(target);
            }
            await forgetStore?.();
            latest.games = latest.games.filter((g) => g.id !== id);
            await writeLibraryUnlocked(latest, latest.revision);
          } catch (error) {
            if (!moved.length) throw error;
            throw new Error(
              `Nie ukończono usuwania. Przywróć z kosza przeniesione katalogi:\n${moved.join('\n')}\n${error.message}`,
              { cause: error }
            );
          }
          return { removed: true, trashed: targets };
        }
        canRemove(id);
        library.games = library.games.filter((g) => g.id !== id);
        await writeLibraryUnlocked(library, library.revision);
        return { removed: true, trashed: [] };
      })
    )
  );
}
module.exports = { registerSaves };
