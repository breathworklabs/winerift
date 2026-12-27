const fs = require('node:fs/promises');
const path = require('node:path');
const { gameBinary, recommendedExe } = require('./unreal-exe.cjs');
const { randomUUID } = require('node:crypto');
function registerInstallations({
  app,
  ipcMain,
  dialog,
  shell,
  BrowserWindow,
  gate,
  uiText,
  readLibrary,
  writeLibraryUnlocked,
  serializeLibrary,
  wizardSessions,
}) {
  ipcMain.handle('wizard:detect-runtimes', () =>
    require('./wizard-runtime.cjs').discoverRuntimes({ home: app.getPath('home') })
  );
  ipcMain.handle('wizard:choose-directory', async () => {
    const result = await dialog.showOpenDialog({
      title: uiText('Wybierz miejsce dla nowej gry', 'Choose a location for the new game'),
      properties: ['openDirectory'],
    });
    return result.canceled ? null : (result.filePaths[0] ?? null);
  });
  async function hasOriginalDirectory(dir) {
    try {
      return (await fs.realpath(dir)) === dir && (await fs.stat(dir)).isDirectory();
    } catch {
      return false;
    }
  }

  async function checkInstallation(session, runtimes) {
    if (!(await hasOriginalDirectory(session.gameDir))) {
      throw new Error('Katalog gry jest niedostępny. Podłącz właściwy dysk i spróbuj ponownie.');
    }
    const proton = session.runtimeKind === 'proton';
    const prefix = proton ? session.protonCompatDataPath : session.winePrefix;
    if (
      prefix !== path.join(session.gameDir, proton ? 'proton-prefix' : 'prefix') ||
      !(await hasOriginalDirectory(prefix))
    ) {
      throw new Error(
        'Środowisko instalacji nie zostało w pełni przygotowane. Sprawdź log lub porzuć tę sesję.'
      );
    }
    const binary = proton ? session.protonPath : session.wineBinary;
    if (!runtimes.some((runtime) => runtime.kind === session.runtimeKind && runtime.path === binary)) {
      throw new Error('Brak środowiska użytego podczas instalacji. Przywróć je i odśwież listę.');
    }
  }

  async function installationLog(session) {
    if (!(await hasOriginalDirectory(session.gameDir))) return;
    const names = await fs.readdir(session.gameDir).catch(() => []);
    const candidates = [session.logFile, ...names.map((name) => path.join(session.gameDir, name))];
    // A crash can leave the prefix log in the session while the installer log is already on disk.
    if (session.stage === 'interrupted') {
      const installer = (file) =>
        Number(
          typeof file === 'string' &&
            path.basename(file).startsWith('.' + session.runtimeKind + '-installer-')
        );
      candidates.sort((a, b) => installer(b) - installer(a));
    }
    for (const file of candidates) {
      if (
        typeof file !== 'string' ||
        path.dirname(file) !== session.gameDir ||
        !/^\.(wine|proton)-(prefix|installer)-[a-z0-9-]+\.log$/i.test(path.basename(file))
      )
        continue;
      const stat = await fs.lstat(file).catch(() => null);
      if (stat?.isFile() && !(stat.mode & 0o111)) return file;
    }
  }

  ipcMain.handle('wizard:list-installations', async () => {
    const sessions = (await wizardSessions.list()).filter((session) => session.stage !== 'saved');
    if (!sessions.length) return [];
    // Keep recovery and logs available even if the library is unreadable. Finish always rechecks it.
    const committed = new Set(
      await readLibrary()
        .then((data) => data.games.map((game) => game.installerContextId))
        .catch(() => [])
    );
    const runtimes = await require('./wizard-runtime.cjs').discoverRuntimes({
      home: app.getPath('home'),
      includeLegacy: true,
    });
    const results = [];
    for (const session of sessions) {
      if (committed.has(session.contextId)) continue;
      const { contextId, name, gameDir, stage, error } = session;
      const item = {
        contextId,
        name,
        gameDir,
        stage,
        error,
        logFile: await installationLog(session),
        executableCandidates: [],
      };
      if (stage !== 'running') {
        try {
          await checkInstallation(session, runtimes);
          item.executableCandidates =
            await require('./wizard-installer.cjs').findExecutableCandidates(gameDir);
          item.recommendedExe = recommendedExe(item.executableCandidates);
        } catch (reason) {
          // A disconnected volume is transient. Never overwrite a newer session snapshot here.
          item.stage = 'interrupted';
          item.error = reason.message;
          item.unavailable = true;
        }
      }
      results.push(item);
    }
    return results;
  });
  ipcMain.handle('wizard:discard-installation', async (_event, contextId) => {
    if (typeof contextId !== 'string' || contextId.length > 200)
      throw new Error('Nieprawidłowa sesja instalacji.');
    return serializeLibrary(async () => {
      const session = await wizardSessions.get(contextId);
      if (!session) return { discarded: false };
      if (session.stage === 'running')
        throw new Error('Nie można porzucić instalacji, która jest aktualnie uruchomiona.');
      await wizardSessions.remove(contextId);
      return { discarded: true };
    });
  });
  ipcMain.handle('wizard:open-install-log', async (_event, contextId) => {
    if (typeof contextId !== 'string' || contextId.length > 200)
      throw new Error('Nieprawidłowa sesja instalacji.');
    const session = await wizardSessions.get(contextId);
    if (!session) throw new Error('Nie znaleziono sesji instalacji.');
    const validLog = await installationLog(session);
    if (!validLog) throw new Error('Nie znaleziono logu tej instalacji.');
    const openError = await shell.openPath(validLog);
    if (openError) throw new Error(`Nie można otworzyć logu: ${openError}`);
    return { opened: true };
  });
  const installers = new Map();
  ipcMain.handle('wizard:show-installer', (event) => {
    const current = installers.get(event.sender);
    if (!current || current.controller.signal.aborted) return false;
    return current.windows?.show() ?? false;
  });
  ipcMain.handle('wizard:stop-installer', (event) => {
    const current = installers.get(event.sender);
    if (!current) return false;
    current.windows?.close();
    current.controller.abort();
    return true;
  });

  ipcMain.handle(
    'wizard:prepare-installer',
    gate.launch(async (event, request) => {
      if (
        !request ||
        request.mode !== 'installer' ||
        typeof request.name !== 'string' ||
        !request.name.trim() ||
        request.name.length > 300 ||
        typeof request.network !== 'boolean'
      )
        throw new Error('Nieprawidłowe ustawienia kreatora.');
      const { installDir, sourcePath, runtimeId } = request;
      const runtimeKind = require('./wizard-contract.cjs').validateWizardRuntimePaths(request);
      if (path.extname(sourcePath).toLowerCase() !== '.exe')
        throw new Error('Wskaż instalator Windows w formacie EXE.');
      const source = await fs.realpath(sourcePath);
      if (!(await fs.stat(source)).isFile()) throw new Error('Instalator nie jest zwykłym plikiem.');
      const home = await fs.realpath(app.getPath('home'));
      if (source === home || source.startsWith(home + path.sep))
        throw new Error(
          'Instalator znajduje się w katalogu HOME ukrytym przez Firejail. Wybierz instalator poza katalogiem domowym.'
        );
      const runtimes = await require('./wizard-runtime.cjs').discoverRuntimes({ home: app.getPath('home') });
      const runtime = runtimes.find((item) => item.kind === runtimeKind && item.path === runtimeId);
      if (!runtime)
        throw new Error(`Wybrana wersja ${runtimeKind === 'proton' ? 'Protona' : 'Wine'} nie jest dostępna.`);
      const firejailPath = '/usr/bin/firejail';
      await fs.access(firejailPath, fs.constants.X_OK);
      const parent = await require('./wizard-runtime.cjs').resolveInstallParent(installDir, home);
      const gameDir = await require('./wizard-runtime.cjs').createGameDirectory(
        parent,
        path.basename(installDir)
      );
      const contextId = randomUUID();
      const session = {
        contextId,
        name: request.name.trim(),
        gameDir,
        stage: 'running',
        runtimeKind,
        runtimePath: runtime.path,
        network: request.network,
        createdAt: Date.now(),
      };
      await wizardSessions.put(session);
      let prepared;
      try {
        prepared = await (runtimeKind === 'proton'
          ? require('./wizard-prefix.cjs').initializeProtonPrefix({
              gameDir,
              runtime,
              sandbox: { enabled: true, firejailPath, network: request.network },
              home: app.getPath('home'),
            })
          : require('./wizard-prefix.cjs').initializeWinePrefix({
              gameDir,
              runtime,
              sandbox: { enabled: true, firejailPath, network: request.network },
              home: app.getPath('home'),
            }));
      } catch (error) {
        await wizardSessions.put({
          ...session,
          stage: 'interrupted',
          logFile: error.logFile,
          error: error.message,
        });
        throw new Error(`${error.message} Katalog gry zachowano: ${gameDir}`, { cause: error });
      }
      Object.assign(session, {
        winePrefix: prepared.winePrefix,
        wineBinary: runtimeKind === 'wine' ? runtime.path : undefined,
        protonPath: runtimeKind === 'proton' ? runtime.path : undefined,
        protonCompatDataPath: prepared.protonCompatDataPath,
        logFile: prepared.logFile,
      });
      await wizardSessions.put(session);
      let graphics, installation;
      const controller = new AbortController();
      const stopSignal = controller.signal;
      const current = { controller };
      try {
        if (runtimeKind === 'wine') {
          graphics = await require('./wizard-graphics.cjs').configureGraphics(prepared.winePrefix, runtimes);
        }
        if (installers.has(event.sender)) throw new Error('Instalator jest już uruchomiony.');
        installers.set(event.sender, current);
        const onStatus = (status) => {
          if (installers.get(event.sender) === current && !event.sender.isDestroyed())
            event.sender.send('wizard:installer-stage', status);
        };
        current.windows = await require('./installer-window.cjs').prepareSetupWindow({
          sourcePath: source,
          focused: () => BrowserWindow.fromWebContents(event.sender)?.isFocused(),
          notify: (window) => onStatus({ window }),
        });
        const onSpawn = current.windows?.onSpawn;
        onStatus('install');
        onStatus({ window: current.windows ? 'waiting' : 'unsupported' });
        installation = await (runtimeKind === 'proton'
          ? require('./wizard-installer.cjs').runProtonInstaller({
              onSpawn,
              stopSignal,
              sourcePath: source,
              gameDir,
              protonCompatDataPath: prepared.protonCompatDataPath,
              protonPath: runtime.path,
              firejailPath,
              network: request.network,
              home: app.getPath('home'),
            })
          : require('./wizard-installer.cjs').runWineInstaller({
              onSpawn,
              onStatus,
              graphics,
              stopSignal,
              sourcePath: source,
              gameDir,
              winePrefix: prepared.winePrefix,
              wineBinary: runtime.path,
              firejailPath,
              network: request.network,
              home: app.getPath('home'),
            }));
      } catch (error) {
        await wizardSessions.put({
          ...session,
          stage: 'interrupted',
          logFile: error.logFile || session.logFile,
          error: error.message,
        });
        throw new Error(
          `${error.message} ${runtimeKind === 'proton' ? 'Compatdata' : 'Prefix'}: ${prepared.protonCompatDataPath || prepared.winePrefix}`,
          { cause: error }
        );
      } finally {
        current.windows?.close();
        if (installers.get(event.sender) === current) installers.delete(event.sender);
      }
      const executableCandidates = await require('./wizard-installer.cjs').findExecutableCandidates(gameDir);
      Object.assign(session, {
        stage: installation.interrupted ? 'interrupted' : 'ready',
        logFile: installation.logFile,
        executableCandidates,
        error: null,
      });
      await wizardSessions.put(session);
      return {
        completed: !installation.interrupted,
        interrupted: !!installation.interrupted,
        graphics,
        contextId,
        gameDir,
        executableCandidates,
        recommendedExe: recommendedExe(executableCandidates),
        logFile: installation.logFile,
      };
    })
  );
  ipcMain.handle(
    'wizard:finish-installer',
    gate.launch(async (_event, request) => {
      if (
        !request ||
        typeof request.contextId !== 'string' ||
        typeof request.executable !== 'string' ||
        !path.isAbsolute(request.executable) ||
        request.executable.includes('\0')
      )
        throw new Error('Nieprawidłowe dane zakończenia instalacji.');
      return serializeLibrary(async () => {
        const libraryBefore = await readLibrary();
        const existing = libraryBefore.games.find((game) => game.installerContextId === request.contextId);
        if (existing) return { completed: true, gameId: existing.id };
        let context = await wizardSessions.get(request.contextId);
        if (!context) throw new Error('Sesja instalacji nie jest już dostępna.');
        if (!['ready', 'interrupted'].includes(context.stage))
          throw new Error(
            'Ta instalacja nie jest gotowa do zapisania. Sprawdź log albo uruchom nową instalację.'
          );
        await checkInstallation(
          context,
          await require('./wizard-runtime.cjs').discoverRuntimes({
            home: app.getPath('home'),
            includeLegacy: true,
          })
        );
        const executable = await fs.realpath(request.executable);
        if (!executable.startsWith(context.gameDir + path.sep))
          throw new Error('Wybierz plik EXE z katalogu tej instalacji.');
        if (path.extname(executable).toLowerCase() !== '.exe' || !(await fs.stat(executable)).isFile())
          throw new Error('Wybrany plik nie jest plikiem EXE.');
        const game = {
          id: context.gameId || randomUUID(),
          installerContextId: request.contextId,
          name: context.name,
          executable,
          workingDir: path.dirname(executable),
          ...(context.runtimeKind === 'proton'
            ? {
                runtimeKind: 'proton',
                protonPath: context.protonPath,
                protonCompatDataPath: context.protonCompatDataPath,
              }
            : { runtimeKind: 'wine', wineBinary: context.wineBinary, winePrefix: context.winePrefix }),
          installDir: context.gameDir,
          firejail: { enabled: true, privateDir: context.gameDir, network: context.network },
          wizardManaged: true,
          playtimeSeconds: 0,
        };
        context = { ...context, gameId: game.id };
        await wizardSessions.put(context);
        const library = await readLibrary();
        const duplicate = library.games.find((item) => item.installerContextId === request.contextId);
        if (!duplicate) {
          await require('./game-version.cjs').setInitialVersion(game);
          library.games.push(game);
          await writeLibraryUnlocked(library, library.revision);
        }
        if (!duplicate) {
          try {
            await wizardSessions.put({ ...context, stage: 'saved' });
            await wizardSessions.remove(request.contextId);
          } catch (error) {
            console.error('Gra została zapisana, ale nie udało się posprzątać sesji instalacji:', error);
          }
        }
        return { completed: true, gameId: duplicate?.id || game.id };
      });
    })
  );

  ipcMain.handle(
    'wizard:prepare-existing',
    gate.launch(async (event, request) => {
      if (
        !request ||
        request.mode !== 'existing' ||
        typeof request.name !== 'string' ||
        !request.name.trim() ||
        request.name.length > 300 ||
        typeof request.network !== 'boolean'
      )
        throw new Error('Nieprawidłowe ustawienia kreatora.');
      const { installDir, sourcePath, runtimeId } = request;
      const runtimeKind = require('./wizard-contract.cjs').validateWizardRuntimePaths(request);
      if (path.extname(sourcePath).toLowerCase() !== '.exe') throw new Error('Wskaż plik EXE gry.');
      let source = await fs.realpath(sourcePath);
      if (!(await fs.stat(source)).isFile()) throw new Error('Plik EXE nie jest zwykłym plikiem.');
      const home = await fs.realpath(app.getPath('home'));
      const runtimes = await require('./wizard-runtime.cjs').discoverRuntimes({ home: app.getPath('home') });
      const runtime = runtimes.find((item) => item.kind === runtimeKind && item.path === runtimeId);
      if (!runtime)
        throw new Error(`Wybrana wersja ${runtimeKind === 'proton' ? 'Protona' : 'Wine'} nie jest dostępna.`);
      await fs.access('/usr/bin/firejail', fs.constants.X_OK);
      const parent = await require('./wizard-runtime.cjs').resolveInstallParent(installDir, home);
      const leaf = path.basename(installDir);
      const { planHomeGame, copyHomeGame } = require('./home-game.cjs');
      const plan = await planHomeGame({
        source,
        home,
        parent,
        userData: app.getPath('userData'),
        dialog,
        uiText,
      });
      if (plan) {
        const answer = await dialog.showMessageBox({
          type: 'question',
          defaultId: 1,
          cancelId: 1,
          buttons: [uiText('Kopiuj grę', 'Copy game'), uiText('Anuluj', 'Cancel')],
          message: uiText('Skopiować cały wybrany folder gry?', 'Copy the entire selected game folder?'),
          detail: [
            plan.root,
            '→ ' + path.join(parent, leaf.trim(), 'game'),
            Math.ceil(plan.bytes / 1048576) + ' MiB',
            uiText(
              'Gra otrzyma dostęp do wszystkich plików w kopii. Oryginał pozostanie bez zmian.',
              'The game will have access to every file in the copy. Original files will stay in place.'
            ),
          ].join('\n'),
        });
        if (answer.response !== 0) throw new Error('Anulowano import gry.');
      }
      const gameDir = await require('./wizard-runtime.cjs').createGameDirectory(parent, leaf);
      if (plan) {
        try {
          source = await copyHomeGame(plan, gameDir, (percent) => {
            if (!event.sender.isDestroyed()) event.sender.send('wizard:installer-stage', percent);
          });
        } catch (error) {
          await fs.rmdir(gameDir).catch(() => {});
          throw error;
        }
      }
      if (!event.sender.isDestroyed()) event.sender.send('wizard:installer-stage', 'prefix');
      let prepared;
      try {
        prepared = await (runtimeKind === 'proton'
          ? require('./wizard-prefix.cjs').initializeProtonPrefix({
              gameDir,
              runtime,
              sandbox: { enabled: true, firejailPath: '/usr/bin/firejail', network: request.network },
              home: app.getPath('home'),
            })
          : require('./wizard-prefix.cjs').initializeWinePrefix({
              gameDir,
              runtime,
              sandbox: { enabled: true, firejailPath: '/usr/bin/firejail', network: request.network },
              home: app.getPath('home'),
            }));
      } catch (error) {
        throw new Error(`${error.message} Katalog gry zachowano: ${gameDir}`, { cause: error });
      }
      source = await gameBinary(source);
      const game = {
        id: randomUUID(),
        name: request.name.trim(),
        ...(plan ? { installDir: gameDir } : {}),
        executable: source,
        workingDir: path.dirname(source),
        ...(runtimeKind === 'proton'
          ? {
              runtimeKind: 'proton',
              protonPath: runtime.path,
              protonCompatDataPath: prepared.protonCompatDataPath,
            }
          : { runtimeKind: 'wine', wineBinary: runtime.path, winePrefix: prepared.winePrefix }),
        firejail: { enabled: true, privateDir: gameDir, network: request.network },
        wizardManaged: true,
        playtimeSeconds: 0,
      };
      await require('./game-version.cjs').setInitialVersion(game);
      try {
        await serializeLibrary(async () => {
          const library = await readLibrary();
          library.games.push(game);
          await writeLibraryUnlocked(library, library.revision);
        });
      } catch (error) {
        throw new Error(
          `Prefix przygotowano, ale nie udało się zapisać gry: ${error.message}. Katalog zachowano: ${gameDir}`,
          { cause: error }
        );
      }
      return { completed: true, gameId: game.id, gameDir, copied: !!plan };
    })
  );
}
module.exports = { registerInstallations };
