const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createHash } = require('node:crypto');
const { applyGraphicsEnvironment } = require('./graphics.cjs');
const { prepareWineCompatibility, shaderFailure } = require('./wine-compat.cjs');
const diagnosis = require('./launch-diagnosis.cjs');
const { findScriptLog, readTail, earlyLaunchFailure } = require('./diagnostics.cjs');
const { isTrackingReliable, watchProcessGroup } = require('./process-tracker.cjs');
const { spawnWithHandlers } = require('./launch-process.cjs');
const { elapsedSeconds, addPlaytime, setPlaytime } = require('./playtime.cjs');
function registerLaunch({
  app,
  BrowserWindow,
  onSessionsChanged,
  ipcMain,
  dialog,
  gate,
  uiText,
  running,
  readLibrary,
  serializeLibrary,
  saves,
  modStore,
  DATA_FILE,
  inspectLaunch,
  stores,
}) {
  const launchRoots = new Map();
  const sessions = require('./active-session.cjs');
  const launchLog = (id) =>
    path.join(app.getPath('userData'), 'logs', createHash('sha256').update(id).digest('hex') + '.log');
  const playtime = require('./session-commit.cjs').createSessionCommit((entry) =>
    serializeLibrary(() => addPlaytime({ file: DATA_FILE(), ...entry }))
  );
  function trackSession(gameId, session) {
    // Begin immediately: Firejail/Wine launchers often wait for the game and
    // then exit as soon as the game closes, leaving no later point at which to
    // discover the process group.
    if (Number.isSafeInteger(session.pid))
      session.stopWatch = watchProcessGroup({
        pgid: session.pid,
        graceMs: 5000,
        intervalMs: 1000,
        onUncertain: (error) => {
          session.uncertain = true;
          console.warn('Retrying game process check:', error.message);
        },
        onAlive: (time) => {
          session.uncertain = false;
          if (
            session.stoppedAt ||
            session.finished ||
            time - (session.checkpointAt ?? session.startedAt) < 15000
          )
            return;
          session.checkpointAt = time;
          session.persisting = Promise.resolve(session.persisting)
            .then(() => sessions.persist(session))
            .catch((error) => console.warn('Cannot checkpoint playtime:', error.message));
        },
        onEnd: ({ reason, endedAt, trackingReliable, sawDescendant, error }) => {
          if (running.get(gameId) !== session) return;
          const reliable = isTrackingReliable({
            trackingReliable,
            exitCode: session.exitCode,
            exitSignal: session.exitSignal,
            sawDescendant,
          });
          if (reason === 'process-check-failed') console.error('Unable to inspect game processes:', error);
          finishSession(gameId, null, { endedAt, trackingReliable: reliable, reason }).catch((error) =>
            console.error('Cannot save playtime:', error)
          );
        },
      });
  }

  ipcMain.handle('library:last-launches', async () => {
    const { games } = await readLibrary();
    const { lastLaunch } = require('./playtime.cjs');
    return Object.fromEntries(
      await Promise.all(
        games.map(async (game) => [game.id, await lastLaunch(game, launchLog(game.id), running.get(game.id))])
      )
    );
  });

  ipcMain.handle('game:running', (event, details) => {
    for (const session of running.values()) session.sender = event.sender;
    if (details === true)
      return [...running].map(([id, session]) => ({ id, timerStopped: !!session.stoppedAt }));
    return [...running.keys()];
  });

  async function finishSession(
    gameId,
    sender = null,
    { endedAt = Date.now(), trackingReliable = true, reason = 'unknown' } = {}
  ) {
    const session = running.get(gameId);
    if (!session || session.finished) return { recorded: false };
    session.finished = true;
    session.stopWatch?.();
    const elapsed = elapsedSeconds(session.startedAt, endedAt);
    const seconds = elapsedSeconds(session.startedAt, Math.min(session.stoppedAt ?? endedAt, endedAt));
    // A late rename of the live marker must not overwrite the completed one.
    await session.persisting;
    if (
      elapsed <= 30 &&
      session.shaderLog &&
      (await shaderFailure(session.shaderLog, session.startedAt).catch(() => false))
    ) {
      session.compilerFailure = true;
      trackingReliable = false;
      reason = 'd3dcompiler_43';
    }
    await diagnosis.recordExit(session, elapsed).catch((error) => console.warn(error.message));
    if (session.modEntry && /^bwrap: /im.test(await readTail(session.logFile).catch(() => ''))) {
      trackingReliable = false;
      reason = 'overlay';
      const target = sender || session.sender;
      if (target && !target.isDestroyed())
        target.send('game:launch-error', {
          id: gameId,
          message: uiText(
            'Błąd Bubblewrap. Sprawdź diagnostykę lub wybierz „Graj bez modów”.',
            'Bubblewrap failed. Check diagnostics or choose Play without mods.'
          ),
        });
    }
    let newSaves = 0;
    if (session.modEntry && reason !== 'process-check-failed')
      newSaves = await modStore
        .finish(gameId, session.modEntry)
        .catch((error) => console.warn('Mods:', error.message));
    if (session.modEntry) await require('./game-usage.cjs').markUsageDirty(app, gameId);
    await stores?.release(gameId);
    launchRoots.delete(gameId);
    if (session.streaming && session.exitCode === 125) {
      trackingReliable = false;
      reason = 'stream-failed';
    }
    if (session.protonLog && elapsed <= 15 && reason === 'process-group-exited') {
      const failure = earlyLaunchFailure(await readTail(session.protonLog).catch(() => ''), elapsed);
      if (failure) {
        trackingReliable = false;
        reason = failure;
      }
    }
    let result;
    try {
      if (!trackingReliable || seconds < 2) {
        await sessions.clear(session.logFile).catch((error) => console.warn(error.message));
        result = {
          id: gameId,
          recorded: false,
          seconds: 0,
          totalSeconds: null,
          trackingReliable: false,
          reason,
        };
      } else {
        result = await playtime.finish(gameId, session, seconds);
      }
    } finally {
      running.delete(gameId);
      onSessionsChanged();
    }
    const target = sender || session.sender;
    if (target && !target.isDestroyed()) target.send('game:playtime-ended', { ...result, newSaves });
    return result;
  }

  const startingGames = new Set();
  const launch = gate.launch(async (event, game, stream = false) => {
    if (!game || typeof game.id !== 'string') throw new Error('Nieprawidłowa gra.');
    if (startingGames.has(game.id) || running.has(game.id))
      throw new Error('Ta gra jest już śledzona jako uruchomiona.');
    startingGames.add(game.id);
    try {
      return await startGame(event, game, stream);
    } finally {
      startingGames.delete(game.id);
      if (!running.has(game.id)) {
        await stores?.release(game.id);
        launchRoots.delete(game.id);
      }
    }
  });
  // Renderer arguments can never turn an ordinary launch into a streaming launch.
  ipcMain.handle('game:launch', (event, game) => launch(event, game));

  async function startGame(event, game, stream) {
    if (playtime.pending(game.id)) {
      let recovered;
      try {
        recovered = await playtime.retry(game.id);
      } catch {
        throw new Error(
          uiText(
            'Nie można zapisać poprzedniej sesji. Sprawdź wolne miejsce i uprawnienia do zapisu biblioteki.',
            'Cannot save the previous session. Check free space and library write permissions.'
          )
        );
      }
      if (!event.sender.isDestroyed())
        event.sender.send('game:playtime-ended', { ...recovered, reason: 'save-recovered' });
    }
    const vanilla = game.withoutMods === true;
    const library = await readLibrary();
    game = library.games.find((item) => item.id === game.id);
    if (!game) throw new Error('Nie znaleziono zapisanej gry.');
    await saves.ensureReady?.(game.id);
    const [missing] = await require('./desktop-tools.cjs').unavailable([game], app.getPath('home'));
    if (missing)
      throw Error(
        uiText('Brak dostępu do pliku lub dysku', 'File or drive unavailable') + ' · ' + missing.file
      );
    if (running.has(game.id)) throw new Error('Ta gra jest już śledzona jako uruchomiona.');
    if (game.wizardManaged && !game.launchScript) {
      const checks = await inspectLaunch(game);
      if (checks.some((item) => !item.ok)) return { blocked: true };
    }
    if (game.wizardManaged && !game.launchScript && game.executable) {
      const dir = await require('./mods.cjs')
        .rootFor(game, path.join(app.getPath('userData'), 'mods'))
        .catch(() => path.dirname(game.executable));
      for (const other of launchRoots.values()) {
        if (dir === other || dir.startsWith(other + path.sep) || other.startsWith(dir + path.sep))
          throw new Error('Ta gra jest już śledzona jako uruchomiona.');
      }
      launchRoots.set(game.id, dir);
    }
    if (game.store) game = { ...game, args: [...(await stores.launch(game)), ...(game.args || [])] };
    const fps = await require('./fps-overlay.cjs').fpsOverlay(game);
    let command,
      args = [],
      compatibility,
      options;
    if (game.launchScript) {
      command = game.launchScript;
      if (!path.isAbsolute(command)) throw new Error('Ścieżka skryptu musi być bezwzględna.');
      const scriptsDir = path.resolve(app.getPath('home'), '.local/bin') + path.sep;
      if (!path.resolve(command).startsWith(scriptsDir))
        throw new Error('Skrypty gry muszą znajdować się w ~/.local/bin.');
      const realScript = await fs.realpath(command);
      if (!realScript.startsWith(scriptsDir)) throw new Error('Skrypt gry wskazuje poza ~/.local/bin.');
      await fs.access(realScript, fs.constants.X_OK);
      command = realScript;
      options = { cwd: path.dirname(realScript) };
    } else {
      if (!game.executable || !path.isAbsolute(game.executable))
        throw new Error('Wskaż bezwzględną ścieżkę do EXE.');
      await fs.access(game.executable);
      const gameArgs = Array.isArray(game.args) ? game.args : [];
      if (game.runtimeKind === 'proton') {
        if (
          !game.wizardManaged ||
          !game.protonPath ||
          !game.protonCompatDataPath ||
          !game.firejail?.enabled ||
          !game.firejail.privateDir
        )
          throw new Error('Nieprawidłowa konfiguracja Protona w kreatorze.');
        const { buildProtonLaunchSpec, buildProtonSandboxArgs } = require('./proton-wizard.cjs');
        const privateDir = await fs.realpath(game.firejail.privateDir);
        const compatData = await fs.realpath(game.protonCompatDataPath);
        const relative = path.relative(privateDir, compatData);
        if (!relative || relative !== 'proton-prefix')
          throw new Error('Nieprawidłowy katalog compatdata Protona.');
        const proton = await fs.realpath(game.protonPath);
        const clientDir = await fs.realpath(path.join(privateDir, 'proton-client'));
        const clientRelative = path.relative(privateDir, clientDir);
        if (clientRelative !== 'proton-client') throw new Error('Nieprawidłowy katalog klienta Protona.');
        const steamClientPath = path.join(app.getPath('home'), clientRelative);
        const launch = buildProtonLaunchSpec({
          protonPath: proton,
          compatDataPath: path.join(app.getPath('home'), relative),
          steamClientPath,
          executable: game.executable,
          args: gameArgs,
        });
        const sandboxArgs = buildProtonSandboxArgs({
          protonPath: proton,
          steamClientPath,
          privateDir,
          home: app.getPath('home'),
          network: game.firejail.network !== false,
        });
        command = 'firejail';
        args = [...sandboxArgs, ...fps.prefix, launch.command, ...launch.args];
        options = {
          cwd: game.workingDir || path.dirname(game.executable),
          env: { ...process.env, ...launch.env },
        };
        // Record Steam initialization warnings without enabling a full Proton trace.
        options.env.WINEDEBUG ??= 'warn+seh';
      } else {
        const wine = game.wineBinary || 'wine';
        args = [game.executable, ...gameArgs];
        if (game.firejail?.enabled) {
          command = 'firejail';
          args = [
            '--noprofile',
            ...(game.firejail.privateDir ? [`--private=${game.firejail.privateDir}`] : []),
            ...(game.firejail.network === false ? ['--net=none'] : []),
            ...fps.prefix,
            wine,
            ...args,
          ];
        } else [command, ...args] = [...fps.prefix, wine, ...args];
        let prefix = game.winePrefix;
        if (game.wizardManaged && game.firejail?.enabled && game.firejail.privateDir && prefix) {
          const relative = path.relative(game.firejail.privateDir, prefix);
          if (
            !relative ||
            relative === '..' ||
            relative.startsWith('..' + path.sep) ||
            path.isAbsolute(relative)
          )
            throw new Error('Nieprawidłowy prefix kreatora.');
          prefix = path.join(app.getPath('home'), relative);
        }
        options = {
          cwd: game.workingDir || path.dirname(game.executable),
          env: { ...process.env, ...(prefix ? { WINEPREFIX: prefix } : {}) },
        };
      }
      await applyGraphicsEnvironment(game, options.env);
      if (game.store)
        compatibility = await prepareWineCompatibility(game, options.env, app.getPath('home'), stream);
      if (compatibility?.resolution) {
        const { width, height } = compatibility.resolution;
        args.push('-width', String(width), '-height', String(height));
      }
    }
    if (game.showFps === true && !fps.missing) {
      options.env = { ...(options.env || process.env), ...fps.env };
      delete options.env.DISABLE_MANGOHUD;
    }
    const logDir = path.join(app.getPath('userData'), 'logs');
    await fs.mkdir(logDir, { recursive: true });
    const logFile = launchLog(game.id);
    const setup =
      vanilla || !game.wizardManaged || game.launchScript
        ? null
        : await modStore.prepare(game, (g) => saves.scan(g));
    let log;
    try {
      if (setup) {
        const index = args.findIndex((arg) => !arg.startsWith('--'));
        const exeIndex =
          game.runtimeKind === 'proton' ? index + fps.prefix.length + 2 : index + fps.prefix.length + 1;
        if (command !== 'firejail' || index < 0 || args[exeIndex] !== game.executable)
          throw new Error('Nieprawidłowa konfiguracja Firejail.');
        args[exeIndex] = setup.executable;
        args.splice(index, 0, ...setup.args);
        options.cwd = setup.cwd;
      }
      if (command === 'firejail' && game.firejail?.enabled && game.firejail.privateDir) {
        const { guarded, visiblePath } = require('./private-home.cjs');
        const priv = game.firejail.privateDir,
          home = app.getPath('home');
        let cwd = '';
        if (!setup) {
          const index =
            args.findIndex((arg) => !arg.startsWith('--')) +
            fps.prefix.length +
            (game.runtimeKind === 'proton' ? 2 : 1);
          if (args[index] !== game.executable) throw new Error('Nieprawidłowa konfiguracja Firejail.');
          args[index] = visiblePath(game.executable, priv, home);
          cwd = visiblePath(options.cwd, priv, home);
          if (cwd !== options.cwd) options.cwd = '/';
        }
        args = await guarded(args, priv, cwd);
      }
      let streamGraphics;
      if (stream) {
        options.env = { ...(options.env || process.env) };
        try {
          const profile = await require('./stream-reshade.cjs').prepareStreamReShade(
            game,
            app.getPath('home'),
            options.env
          );
          if (profile) streamGraphics = 'ReShade w transmisji · tylko CAS · ' + profile;
        } catch (error) {
          // A missing shader or read-only installation should not block remote play.
          streamGraphics = 'Pominięto profil CAS · ' + error.message;
        }
        args = [path.join(__dirname, 'stream-game.py'), '--controlled', command, ...args];
        command = '/usr/bin/python3';
      }
      log = await fs.open(logFile, 'w', 0o600);
      if (compatibility?.native) await log.write('WineRift: DirectX 9 · D3DCompiler_43 (native, x86)\n');
      if (compatibility?.resolution) {
        const { width, height } = compatibility.resolution;
        await log.write(`WineRift: Braid · ${width}x${height} (${stream ? 'Sunshine' : 'desktop'})\n`);
      }
      if (streamGraphics) await log.write('WineRift: ' + streamGraphics + '\n');
      const startedAt = Date.now();
      let session;
      const child = spawnWithHandlers(
        spawn,
        command,
        args,
        {
          ...options,
          detached: true,
          stdio: [
            stream ? 'pipe' : 'ignore',
            ...(game.store?.store === 'epic' ? ['ignore', 'ignore'] : [log.fd, log.fd]),
          ],
        },
        {
          onError: (err) => {
            if (!event.sender.isDestroyed())
              event.sender.send('game:launch-error', { id: game.id, message: err.message });
            finishSession(game.id, null, { trackingReliable: false }).catch((error) =>
              console.error('Cannot save playtime:', error)
            );
          },
          onExit: (code, signal) => {
            if (running.get(game.id) !== session) return;
            session.exitCode = code;
            session.exitSignal = signal;
          },
        }
      );
      session = {
        streaming: stream,
        modEntry: setup?.entry,
        pid: child.pid,
        startedAt,
        logFile,
        shaderLog: compatibility?.log,
        launchSignature: diagnosis.signature(game),
        protonLog: game.runtimeKind === 'proton' && !game.launchScript ? logFile : undefined,
        sender: event.sender,
        exitCode: null,
        exitSignal: null,
      };
      if (stream && child.stdin) {
        // A one-shot pipe belongs to this exact launcher, even if its PID is reused.
        child.stdin.on('error', (error) => console.warn('WineRift stream:', error.message));
        child.stdin.unref();
        session.requestClose = () => {
          if (child.stdin.writable) child.stdin.end('q');
        };
      }
      running.set(game.id, session);
      onSessionsChanged();
      trackSession(game.id, session);
      session.persisting = sessions
        .persist(session)
        .catch((error) => console.warn('Cannot persist active game:', error.message));
      await session.persisting;
      await log.close();
      child.unref();
      return { pid: child.pid, startedAt, fpsUnavailable: fps.missing };
    } catch (error) {
      await log?.close().catch(() => {});
      if (setup && !running.has(game.id)) await modStore.finish(game.id, setup.entry).catch(console.warn);
      throw error;
    }
  }

  ipcMain.handle('game:force-stop', async (event, id) => {
    const session = running.get(id);
    if (!session || session.finished || session.stopping) return false;
    session.stopping = true;
    const current = () => running.get(id) === session && !session.finished;
    try {
      await session.persisting;
      const game = (await readLibrary()).games.find((item) => item.id === id);
      if (!game || !current()) return false;
      const options = {
        type: 'warning',
        defaultId: 1,
        cancelId: 1,
        message: uiText('Wymusić zatrzymanie gry', 'Force stop') + ' “' + game.name + '”?',
        detail: uiText(
          'Niezapisany postęp może zostać utracony. WineRift zakończy procesy tej sesji.',
          'Unsaved progress may be lost. WineRift will end processes in this session.'
        ),
        buttons: [uiText('Wymuś zatrzymanie', 'Force stop'), uiText('Anuluj', 'Cancel')],
      };
      const parent = BrowserWindow.fromWebContents(event.sender);
      const answer = await (parent ? dialog.showMessageBox(parent, options) : dialog.showMessageBox(options));
      if (answer.response !== 0 || !current()) return false;
      const result = await require('./force-stop.cjs').stopGroup(session, current);
      if (result === 'unverified')
        throw new Error(
          uiText(
            'Nie można potwierdzić tożsamości procesu gry.',
            'Could not verify the game process identity.'
          )
        );
      if (result === 'timeout')
        throw new Error(uiText('Procesy gry nadal działają.', 'Game processes are still running.'));
      // The existing tracker owns playtime, mod cleanup and the end notification.
      return true;
    } finally {
      session.stopping = false;
    }
  });

  ipcMain.handle('game:playtime:stop', async (event, id) => {
    if (typeof id !== 'string') throw new Error('Nieprawidłowa gra.');
    const session = running.get(id);
    if (!session || session.finished || session.stopping) return false;
    // Only the process watcher may release the launch lock and the mod mount.
    if (!session.stoppedAt) {
      session.stoppedAt = Date.now();
      session.persisting = Promise.resolve(session.persisting)
        .then(() => sessions.persist(session))
        .catch((error) => console.warn('Cannot persist timer stop:', error.message));
    }
    await session.persisting;
    return !session.finished;
  });

  ipcMain.handle('game:playtime:set', async (_event, id, seconds) =>
    serializeLibrary(async () => {
      if (typeof id !== 'string' || !Number.isSafeInteger(seconds) || seconds < 0 || seconds > 3155760000)
        throw new Error('Nieprawidłowy czas gry.');
      if (running.has(id)) throw new Error('Zakończ sesję gry przed zmianą czasu.');
      return setPlaytime({ file: DATA_FILE(), gameId: id, seconds });
    })
  );
  async function gameScriptLog(game) {
    if (!game.launchScript) return null;
    try {
      const scriptsDir = await fs.realpath(path.join(app.getPath('home'), '.local/bin'));
      const scriptPath = await fs.realpath(game.launchScript);
      if (!scriptPath.startsWith(scriptsDir + path.sep)) return null;
      const stat = await fs.stat(scriptPath);
      if (!stat.isFile() || stat.size > 1024 * 1024) return null;
      return findScriptLog(await fs.readFile(scriptPath, 'utf8'));
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
      return null;
    }
  }

  ipcMain.handle('game:diagnose', async (_, id) => {
    const game = (await readLibrary()).games.find((item) => item.id === id);
    if (!game) throw new Error('Nie znaleziono gry.');
    if (running.has(id)) return { state: 'running', items: [] };
    const file = launchLog(id);
    return diagnosis.diagnose(game, file, await gameScriptLog(game));
  });

  ipcMain.handle('game:diagnostics', async (_event, id) => {
    const library = await readLibrary();
    const game = library.games.find((item) => item.id === id);
    if (!game) throw new Error('Nie znaleziono gry.');
    const logs = [];
    const ownLog = launchLog(id);
    try {
      const text = await readTail(ownLog);
      if (text) logs.push({ source: 'Uruchamianie z aplikacji', text });
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
    const scriptLog = await gameScriptLog(game);
    if (scriptLog) {
      try {
        const text = await readTail(scriptLog);
        if (text) logs.push({ source: scriptLog, text });
      } catch (e) {
        if (e.code !== 'ENOENT') throw e;
      }
    }
    return logs;
  });

  async function recoverGames() {
    try {
      const library = await readLibrary();
      for (const game of library.games) {
        if (typeof game.id !== 'string' || running.has(game.id)) continue;
        const session = await sessions.recover(launchLog(game.id)).catch((e) => {
          console.warn(e.message);
          return null;
        });
        if (session?.completed) {
          await playtime
            .restore(game.id, session)
            .catch((error) => console.warn('Pending playtime:', error.message));
          continue;
        }
        if (session) {
          if (game.wizardManaged && game.executable)
            launchRoots.set(
              game.id,
              await require('./mods.cjs')
                .rootFor(game, path.join(app.getPath('userData'), 'mods'))
                .catch(() => path.dirname(game.executable))
            );
          running.set(game.id, session);
          onSessionsChanged();
          trackSession(game.id, session);
          const entries = session.modId ? await modStore.listSessions(game.id).catch(() => []) : [];
          session.modEntry = entries.find((entry) => entry.id === session.modId);
        }
      }
    } catch (e) {
      console.warn(e.message);
    }
  }
  ipcMain.handle(
    'game:retry-save',
    gate.write(async (event, id) => {
      if (running.has(id) || !playtime.pending(id)) return false;
      const result = await playtime.retry(id);
      if (!event.sender.isDestroyed())
        event.sender.send('game:playtime-ended', { ...result, reason: 'save-recovered' });
      return true;
    })
  );
  return { recoverGames, playtime, launchStream: (sender, id) => launch({ sender }, { id }, true) };
}
module.exports = { registerLaunch };
