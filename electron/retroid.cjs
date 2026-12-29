const path = require('node:path');
const fs = require('node:fs/promises');
const { spawn } = require('node:child_process');
const { saveLibraryFile } = require('./library-history.cjs');
const { readScriptProfile } = require('./script-profile.cjs');
const { transferProfile, previewSource, withTransferLibrary } = require('./retroid-source.cjs');

const scriptedResonance = (game) =>
  !game?.executable && !!game?.launchScript && game.steam?.appId === 3259780;

// USB discovery works before the Android app is installed. Only forward
// display fields and an opaque preview token, never the serial or an APK path.
function publicApk(value) {
  if (
    ![
      'install',
      'update',
      'current',
      'newer',
      'incompatible',
      'unmanaged',
      'missing',
      'no-adb',
      'multiple',
      'unauthorized',
      'offline',
    ].includes(value?.state)
  )
    return;
  const view = { state: value.state };
  for (const field of ['model', 'android', 'version', 'installedVersion']) {
    if (typeof value[field] === 'string') view[field] = value[field].slice(0, 80);
  }
  for (const field of ['build', 'installedBuild']) {
    if (Number.isSafeInteger(value[field]) && value[field] > 0) view[field] = value[field];
  }
  if (view.state === 'update' || view.state === 'install') {
    if (
      !view.model ||
      !view.build ||
      !view.version ||
      typeof value.token !== 'string' ||
      !/^[a-f0-9]{64}$/.test(value.token) ||
      (view.state === 'install' ? !!view.installedBuild : !(view.installedBuild < view.build))
    )
      return;
    view.token = value.token;
  }
  return view;
}

// Only resolve the Proton prefix of this recognized script. Never execute the launcher,
// change its library entry, or expose the path as a renderer-controlled argument.
async function resonancePrefix(game, home) {
  const profile = await readScriptProfile(game.launchScript, home);
  const { prefixHint, executablePathHint, gameHome } = profile;
  const invalid = () => Error('Nie rozpoznano profilu Protona dla FF Resonance.');
  if (!gameHome || !prefixHint || !executablePathHint || profile.runtime !== 'proton') throw invalid();
  const root = await fs.realpath(gameHome);
  const exe = await fs.realpath(executablePathHint);
  if (
    root === path.parse(root).root ||
    root === home ||
    !prefixHint.startsWith(root + path.sep) ||
    (await fs.realpath(prefixHint)) !== prefixHint ||
    !executablePathHint.startsWith(path.join(prefixHint, 'drive_c') + path.sep) ||
    !exe.startsWith(root + path.sep) ||
    !exe.endsWith('/FFRS/Binaries/Win64/FFRS-Win64-Shipping.exe') ||
    !(await fs.stat(exe)).isFile()
  )
    throw invalid();
  return prefixHint;
}

// Only the locally installed WineRift helper can run. No shell, path or command from the web view.
function localBridge(app, DATA_FILE, uiText, readLibrary) {
  const data = process.env.XDG_DATA_HOME || path.join(app.getPath('home'), '.local/share');
  const file = path.join(data, 'winerift-android/bridge/winerift-debug');
  return async (command, gameId, { args = [], input, progress, transport = 'usb', projection } = {}) => {
    if (!path.isAbsolute(file) || !(await fs.stat(file).catch(() => null))?.isFile()) {
      throw new Error(
        uiText(
          'Brak narzędzia WineRift Android. Uruchom scripts/install-cli.sh w projekcie Android.',
          'WineRift Android helper missing. Run scripts/install-cli.sh in the Android project.'
        )
      );
    }
    const flags = transport === 'wifi' ? ['--wifi'] : [];
    if (gameId && readLibrary) {
      const game = (await readLibrary()).games.find((entry) => entry.id === gameId);
      if (scriptedResonance(game)) {
        if (!['inspect', 'diagnostics', 'sync-plan', 'sync-apply', 'sync-ack'].includes(command))
          throw Error(
            uiText(
              'Profil skryptu obsługuje tylko synchronizację i raporty.',
              'This script supports sync and reports only.'
            )
          );
        flags.push('--ffrs-prefix', await resonancePrefix(game, app.getPath('home')));
      }
    }
    const env = { ...process.env, PYTHONUNBUFFERED: '1' };
    if (command === 'status' && input) env.WINERIFT_STREAMING = '1';
    else delete env.WINERIFT_STREAMING;
    delete env.ANDROID_SERIAL; // The desktop transfer always selects a single USB device.
    return withTransferLibrary(
      DATA_FILE(),
      projection,
      (library) =>
        new Promise((resolve, reject) => {
          const target = gameId ? [gameId] : [];
          const child = spawn(file, ['--library', library, ...flags, command, ...target, ...args], {
            env,
            timeout:
              command === 'status'
                ? 12000
                : command === 'pair'
                  ? 40000
                  : command === 'install-apk'
                    ? 340000
                    : 0,
            stdio: ['pipe', 'pipe', 'pipe'],
          });
          let out = '',
            err = '',
            overflow = false;
          child.stderr.setEncoding('utf8').on('data', (s) => {
            err = (err + s).slice(-4096);
          });
          child.stdout.setEncoding('utf8').on('data', (s) => {
            out += s;
            if (progress) {
              const lines = out.split(/[\r\n]/);
              out = lines.pop();
              for (const line of lines) if (line) progress(line.slice(0, 400));
            }
            if (out.length > 4194304) {
              overflow = true;
              child.kill();
            }
          });
          child.on('error', reject);
          child.on('close', (code) => {
            if (overflow)
              return reject(Error(uiText('Zbyt duży raport urządzenia.', 'Device report too large.')));
            if (code !== 0) {
              const message =
                err.trim() || uiText('Przerwano połączenie z konsolą.', 'Device connection interrupted.');
              return reject(Error(message));
            }
            if (progress) {
              if (out.trim()) progress(out.slice(0, 400));
              resolve();
            } else {
              try {
                resolve(JSON.parse(out));
              } catch {
                reject(
                  Error(
                    uiText('Nieprawidłowa odpowiedź WineRift Android.', 'Invalid WineRift Android response.')
                  )
                );
              }
            }
          });
          child.stdin.on('error', (e) => {
            if (e.code !== 'EPIPE') reject(e);
          });
          child.stdin.end(input ? JSON.stringify(input) : '');
        })
    );
  };
}

function mergePlaytime(game, sessions, now = Date.now()) {
  const current = game.playtimeSeconds ?? 0;
  if (
    !Number.isSafeInteger(current) ||
    current < 0 ||
    !Array.isArray(sessions) ||
    !Array.isArray(game.playSessions ?? [])
  )
    throw Error('Nieprawidłowa historia czasu gry.');
  const known = new Map((game.playSessions ?? []).filter((s) => s.retroidId).map((s) => [s.retroidId, s]));
  const additions = [];
  let seconds = 0,
    latest = game.lastLaunchedAt ?? 0;
  for (const { retroidId, startedAt, seconds: duration } of sessions) {
    if (
      typeof retroidId !== 'string' ||
      !/^\d{13}-[a-z0-9][a-z0-9_-]{0,63}$/.test(retroidId) ||
      !Number.isSafeInteger(startedAt) ||
      !retroidId.startsWith(String(startedAt) + '-') ||
      startedAt > now + 60000 ||
      !Number.isSafeInteger(duration) ||
      duration < 2 ||
      duration > 31 * 86400
    )
      throw Error('Nieprawidłowa sesja na Androidzie. Sprawdź datę i czas urządzenia.');
    const previous = known.get(retroidId);
    if (previous) {
      if (previous.seconds !== duration || previous.startedAt !== startedAt)
        throw Error('Wykryto dwie różne wersje tej samej sesji gry.');
      continue;
    }
    const entry = { retroidId, startedAt, seconds: duration };
    known.set(retroidId, entry);
    additions.push(entry);
    seconds += duration;
    latest = Math.max(latest, startedAt);
  }
  if (!Number.isSafeInteger(current + seconds)) throw Error('Nieprawidłowa suma czasu gry.');
  if (additions.length) {
    game.playSessions = [...(game.playSessions ?? []), ...additions];
    game.playtimeSeconds = current + seconds;
    game.lastLaunchedAt = latest;
  }
  return seconds;
}

function registerRetroid({
  app,
  ipcMain,
  shell,
  readLibrary,
  serializeLibrary,
  gate,
  saves,
  playtime,
  running,
  verifyGameStopped,
  DATA_FILE,
  uiText,
  streaming,
  bridge = localBridge(app, DATA_FILE, uiText, readLibrary),
}) {
  async function gameFor(id, library) {
    const game = (library ?? (await readLibrary())).games.find((g) => g.id === id);
    if (
      (!game?.executable && !game?.launchScript) ||
      (game.executable && !path.isAbsolute(game.executable)) ||
      !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,199}$/.test(id)
    )
      throw Error(uiText('Wybierz zapisaną grę z plikiem EXE.', 'Choose a saved game with an EXE file.'));
    return game;
  }
  async function gameBridge(game) {
    const projection = scriptedResonance(game)
      ? undefined
      : await transferProfile(game, app.getPath('home'), uiText);
    return async (command, options) => {
      const result = await bridge(command, game.id, { ...options, projection });
      if (command === 'inspect' && options?.transport !== 'wifi' && !scriptedResonance(game)) {
        return { ...result, source: previewSource(projection ?? game, result) };
      }
      return result;
    };
  }

  function guarded(fn) {
    return gate.write((event, id, request) =>
      serializeLibrary(async () => {
        const library = await readLibrary(),
          game = await gameFor(id, library);
        if (running.has(id) || playtime.pending(id))
          throw Error(
            uiText('Zakończ grę i zapisz czas gry na PC.', 'Stop the game and save its playtime on the PC.')
          );
        await saves.ensureReady(id);
        if (!(await verifyGameStopped()))
          throw Error(uiText('Zamknij grę na PC.', 'Stop the game on the PC.'));
        const progress = (message) => {
          if (!event.sender.isDestroyed()) event.sender.send('retroid:progress', id, message);
        };
        return fn({ id, request, game, library, progress, call: await gameBridge(game) });
      })
    );
  }

  function connection(transport = 'usb') {
    if (transport !== 'usb' && transport !== 'wifi')
      throw Error(uiText('Nieznany rodzaj połączenia.', 'Unknown connection type.'));
    return transport;
  }

  let checking,
    lastStatus,
    installing = false;
  ipcMain.handle('retroid:status', () => {
    if (installing) return lastStatus;
    if (!checking) {
      checking = Promise.resolve()
        .then(async () => {
          let input;
          try {
            input = await streaming?.snapshot();
          } catch (error) {
            console.warn('Sunshine:', error.message);
          }
          const result = await bridge('status', undefined, { input });
          if (input && result.wifi) {
            if (input.session && result.control) streaming.control(result.control);
            else if (typeof result.play === 'string') streaming.queue(result.play);
          }
          return result;
        })
        // An absent optional helper is a connection state. Repeated rejected IPC calls flood Electron logs.
        .catch((error) => ({ issue: error.message }))
        .then(({ usb, wifi, paired, issue, apk }) => {
          const build = publicApk(apk);
          lastStatus = {
            usb: typeof usb === 'string' ? usb.slice(0, 80) : null,
            wifi: typeof wifi === 'string' ? wifi.slice(0, 80) : null,
            paired: paired === true,
            issue: typeof issue === 'string' ? issue.slice(0, 400) : null,
            ...(build && { apk: build }),
          };
          return lastStatus;
        })
        .finally(() => {
          checking = undefined;
        });
    }
    return checking;
  });
  ipcMain.handle(
    'retroid:install-apk',
    gate.write(async (_, token) => {
      if (checking) await checking;
      const preview = lastStatus?.apk;
      if (typeof token !== 'string' || !preview?.token || preview.token !== token)
        throw Error(
          uiText(
            'Odśwież połączenie USB i sprawdź wersję APK.',
            'Refresh the USB connection and check the APK version.'
          )
        );
      installing = true;
      try {
        const result = publicApk(await bridge('install-apk', undefined, { input: { token } }));
        if (
          result?.state !== 'current' ||
          result.installedBuild !== preview.build ||
          result.installedVersion !== preview.version ||
          result.model !== preview.model
        )
          throw Error(
            uiText(
              'Nie potwierdzono instalacji APK. Odśwież połączenie.',
              'Could not confirm the installed APK. Refresh the connection.'
            )
          );
        return result;
      } finally {
        installing = false;
        lastStatus = undefined;
      }
    })
  );
  for (const action of ['pair', 'forget']) {
    ipcMain.handle(
      'retroid:' + action,
      gate.write(async () => {
        await bridge(action);
      })
    );
  }
  ipcMain.handle('retroid:inspect', async (_, id, transport) => {
    const call = await gameBridge(await gameFor(id));
    return call('inspect', { transport: connection(transport) });
  });
  ipcMain.handle('retroid:report', async (_, id) => {
    const call = await gameBridge(await gameFor(id));
    return call('diagnostics');
  });
  ipcMain.handle('retroid:reveal', async (_, id, session) => {
    await gameFor(id);
    if (typeof session !== 'string' || !/^\d{13}-[a-z0-9][a-z0-9_-]{0,63}$/.test(session))
      throw Error(uiText('Nieznana sesja.', 'Unknown session.'));
    const file = path.join(
      path.dirname(DATA_FILE()),
      'retroid-reports',
      session.slice(14),
      session,
      'analysis.json'
    );
    if ((await fs.realpath(file)) !== file || !(await fs.stat(file)).isFile())
      throw Error(uiText('Nie znaleziono raportu.', 'Report not found.'));
    shell.showItemInFolder(file);
  });
  ipcMain.handle(
    'retroid:plan',
    guarded(async ({ id, game, request, call }) => {
      const plan = await call('sync-plan', { transport: connection(request) });
      if (
        plan.gameId !== id ||
        plan.pcSeconds !== (game.playtimeSeconds ?? 0) ||
        mergePlaytime({ ...game }, plan.sessions) !== plan.newSeconds
      )
        throw Error(uiText('Odśwież porównanie.', 'Refresh the comparison.'));
      return plan;
    })
  );
  ipcMain.handle(
    'retroid:transfer',
    guarded(async ({ request, progress, game, call }) => {
      if (scriptedResonance(game))
        throw Error(
          uiText(
            'Skrypt obsługuje tylko synchronizację i raporty.',
            'This script supports sync and reports only.'
          )
        );
      const { storage, reshade, move, source } = request ?? {};
      if (
        typeof storage !== 'string' ||
        !/^(internal|[a-f0-9]{4}-[a-f0-9]{4})$/i.test(storage) ||
        typeof reshade !== 'boolean' ||
        typeof move !== 'boolean'
      )
        throw Error(uiText('Wybierz pamięć urządzenia lub kartę SD.', 'Select internal storage or SD card.'));
      const state = await call('inspect');
      if (
        (!move && source !== state.source.token) ||
        state.moving ||
        !state.volumes.some((v) => v.id === storage) ||
        !!(state.installed && state.installed !== storage) !== move ||
        (reshade && (!state.reshade || move))
      )
        throw Error(
          uiText(
            'Pliki gry lub lokalizacja uległy zmianie. Odśwież podgląd.',
            'Game files or destination changed. Refresh the preview.'
          )
        );
      const args = ['--storage', storage];
      if (reshade) args.push('--with-reshade');
      await call(move ? 'move' : 'send', { args, progress });
      return call('inspect');
    })
  );
  ipcMain.handle(
    'retroid:finish',
    guarded(async ({ request, progress, call }) => {
      const state = await call('inspect');
      if (!state.moving || !state.canFinish || state.installed !== request?.storage)
        throw Error(
          uiText(
            'Najpierw uruchom grę z nowego miejsca i zakończ ją.',
            'Launch and close the game from the new location first.'
          )
        );
      await call('finish-move', { progress });
      return call('inspect');
    })
  );
  ipcMain.handle(
    'retroid:sync',
    guarded(async ({ id, request, library, call }) => {
      const { token, choices } = request ?? {};
      if (
        typeof token !== 'string' ||
        !/^[a-f0-9]{64}$/.test(token) ||
        !choices ||
        Array.isArray(choices) ||
        typeof choices !== 'object' ||
        Object.keys(choices).length > 1500 ||
        Object.entries(choices).some(
          ([name, value]) => name.length > 256 || !['pc', 'rp', 'skip'].includes(value)
        )
      )
        throw Error(uiText('Nieprawidłowy podgląd zapisów.', 'Invalid save preview.'));
      const transport = connection(request.transport);
      const result = await call('sync-apply', { transport, input: { token, choices } });
      const current = await readLibrary();
      if (current.revision !== library.revision)
        throw Error(
          uiText(
            'Biblioteka uległa zmianie. Porównaj ponownie, aby dokończyć synchronizację czasu.',
            'Library changed. Compare again to finish syncing playtime.'
          )
        );
      const game = await gameFor(id, current);
      const seconds = mergePlaytime(game, result.sessions);
      if (seconds) {
        // The general profile editor deliberately preserves counters and cannot update them.
        await saveLibraryFile(DATA_FILE(), { version: 1, games: current.games });
      }
      try {
        await call('sync-ack', { transport });
      } catch (error) {
        return {
          ...result,
          seconds,
          warning:
            uiText(
              'Zapisano na PC. Ponów synchronizację, aby potwierdzić czas na Androidzie.',
              'Saved on PC. Sync again to confirm playtime on Android.'
            ) +
            ' ' +
            error.message,
        };
      }
      return { ...result, seconds };
    })
  );
}

module.exports = { registerRetroid, mergePlaytime, localBridge, resonancePrefix };
