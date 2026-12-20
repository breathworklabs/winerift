const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { listProcessGroup } = require('./process-tracker.cjs');
const { buildProtonLaunchSpec, buildProtonSandboxArgs } = require('./proton-wizard.cjs');

const DEFAULT_INSTALL_TIMEOUT_MS = 6 * 60 * 60 * 1000;

function within(parent, candidate) {
  const relative = path.relative(parent, candidate);
  return (
    relative === '' ||
    (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative))
  );
}

function runtimePrefixPath(prefix, gameDir, home) {
  if (!within(gameDir, prefix) || prefix === gameDir)
    throw new Error('Prefix instalatora musi znajdować się wewnątrz katalogu gry.');
  return path.join(home, path.relative(gameDir, prefix));
}

async function waitForProcessGroupExit(
  pgid,
  { list = listProcessGroup, intervalMs = 250, emptyGraceMs = 1500, now = Date.now } = {}
) {
  let emptySince = null;
  for (;;) {
    const members = await list(pgid);
    if (members.length) emptySince = null;
    else {
      emptySince ??= now();
      if (now() - emptySince >= emptyGraceMs) return;
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

function runInstallerProcess({
  onSpawn,
  onStatus,
  command,
  args,
  cwd,
  env,
  logHandle,
  timeoutMs = DEFAULT_INSTALL_TIMEOUT_MS,
  stopSignal,
  spawnProcess = spawn,
  listGroup = listProcessGroup,
  groupEmptyGraceMs = 1500,
}) {
  return new Promise((resolve, reject) => {
    let child;
    let settled = false;
    let timedOut = false;
    let interrupted = false;
    let forceKillTimer;
    let logWrite = Promise.resolve();
    const record = (stream, chunk) => {
      logWrite = logWrite.then(() => logHandle.write(`[${stream}] ${chunk.toString()}`));
      logWrite.catch(() => {});
    };
    const killTree = (signal) => {
      if (!child || !Number.isInteger(child.pid) || child.pid <= 1) return;
      try {
        process.kill(-child.pid, signal);
      } catch {
        if (child.exitCode === null && child.signalCode === null) child.kill(signal);
      }
    };
    const finish = async (error) => {
      if (settled) return;
      settled = true;
      stopSignal?.removeEventListener('abort', stop);
      clearTimeout(timer);
      clearTimeout(forceKillTimer);
      try {
        await logWrite;
      } catch (writeError) {
        error ||= new Error(`Nie udało się zapisać pełnego logu instalatora: ${writeError.message}`);
      }
      if (error) reject(error);
      else resolve({ interrupted });
    };
    const terminate = () => {
      if (settled || forceKillTimer) return;
      killTree('SIGTERM');
      forceKillTimer = setTimeout(() => killTree('SIGKILL'), 1500);
      forceKillTimer.unref?.();
    };
    const stop = () => {
      if (timedOut || settled) return;
      interrupted = true;
      clearTimeout(timer);
      terminate();
    };
    const timer = setTimeout(() => {
      timedOut = true;
      terminate();
    }, timeoutMs);
    timer.unref?.();
    try {
      child = spawnProcess(command, args, {
        cwd,
        env,
        shell: false,
        detached: true,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (error) {
      void finish(new Error(`Nie udało się uruchomić instalatora: ${error.message}`));
      return;
    }
    onSpawn?.(child);
    child.stdout?.on('data', (chunk) => record('stdout', chunk));
    let pending = '';
    child.stderr?.on('data', (chunk) => {
      record('stderr', chunk);
      if (!onStatus || settled) return;
      const lines = (pending + chunk.toString()).split('\n');
      pending = lines.pop().slice(-300);
      for (const line of lines) {
        const match = /^\[WineRift\] (waiting|helpers) ([a-zA-Z0-9_. -]{1,250})$/.exec(line);
        if (match)
          onStatus({
            helpers: match[1] === 'helpers',
            processes: [...new Set(match[2].split(' '))].join(', '),
          });
      }
    });
    child.once(
      'error',
      (error) => void finish(new Error(`Nie udało się uruchomić instalatora: ${error.message}`))
    );
    child.once('close', async (code, signal) => {
      try {
        // Wine launchers can exit after handing work to a child process. Keep
        // the IPC request pending until the detached installer process group
        // has been empty for a short grace period.
        await waitForProcessGroupExit(child.pid, { list: listGroup, emptyGraceMs: groupEmptyGraceMs });
      } catch (error) {
        return void finish(
          new Error(`Nie udało się potwierdzić zakończenia procesów instalatora: ${error.message}`)
        );
      }
      if (timedOut)
        return void finish(
          new Error(`Instalator przekroczył limit ${timeoutMs} ms (sygnał ${signal || 'brak'}).`)
        );
      if (interrupted) return void finish();
      if (code !== 0)
        return void finish(
          new Error(`Instalator zakończył się kodem ${code ?? 'brak'} (sygnał ${signal || 'brak'}).`)
        );
      void finish();
    });
    stopSignal?.addEventListener('abort', stop, { once: true });
    if (stopSignal?.aborted) stop();
  });
}

async function runWineInstaller({
  onSpawn,
  onStatus,
  graphics,
  sourcePath,
  gameDir,
  winePrefix,
  wineBinary,
  firejailPath = '/usr/bin/firejail',
  network = false,
  home,
  timeoutMs = DEFAULT_INSTALL_TIMEOUT_MS,
  stopSignal,
  spawnProcess = spawn,
  listGroup = listProcessGroup,
  groupEmptyGraceMs = 1500,
} = {}) {
  if (
    ![sourcePath, gameDir, winePrefix, wineBinary, firejailPath, home].every(
      (value) => typeof value === 'string' && path.isAbsolute(value) && !value.includes('\0')
    )
  ) {
    throw new Error('Ścieżki instalatora, gry, Wine i HOME muszą być bezwzględne.');
  }
  if (typeof network !== 'boolean') throw new Error('Ustawienie sieci musi być wartością logiczną.');
  if (path.extname(sourcePath).toLowerCase() !== '.exe')
    throw new Error('Wskaż instalator Windows w formacie EXE.');
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > DEFAULT_INSTALL_TIMEOUT_MS)
    throw new Error(`Limit czasu instalacji musi wynosić od 1000 do ${DEFAULT_INSTALL_TIMEOUT_MS} ms.`);

  const [source, game, wine, firejail] = await Promise.all([
    (async () => {
      const real = await fs.realpath(sourcePath);
      if (!(await fs.stat(real)).isFile()) throw new Error('Instalator nie jest zwykłym plikiem.');
      return real;
    })(),
    fs.realpath(gameDir),
    (async () => {
      const real = await fs.realpath(wineBinary);
      if (!(await fs.stat(real)).isFile()) throw new Error('Wine nie jest zwykłym plikiem.');
      await fs.access(real, fs.constants.X_OK);
      return real;
    })(),
    (async () => {
      const real = await fs.realpath(firejailPath);
      if (!(await fs.stat(real)).isFile()) throw new Error('Firejail nie jest zwykłym plikiem.');
      await fs.access(real, fs.constants.X_OK);
      return real;
    })(),
  ]);
  const homeReal = await fs.realpath(home);
  const prefixReal = path.resolve(winePrefix);
  if (!within(game, prefixReal) || prefixReal === game)
    throw new Error('Prefix musi znajdować się wewnątrz nowego katalogu gry.');
  if (within(homeReal, source))
    throw new Error(
      'Instalator znajduje się w katalogu HOME ukrytym przez prywatny HOME Firejail. Przenieś go poza HOME.'
    );
  const visiblePrefix = runtimePrefixPath(prefixReal, game, homeReal);
  const args = ['--noprofile', `--private=${game}`];
  if (!network) args.push('--net=none');
  const launchArgs = [...args, wine, source];
  args.push(
    '--deterministic-exit-code',
    '/bin/bash',
    '-p',
    '-c',
    require('./installer-monitor.cjs').monitor,
    'wine-installer',
    wine,
    source
  );
  const logFile = path.join(game, `.wine-installer-${randomUUID()}.log`);
  const logHandle = await fs.open(logFile, 'wx', 0o600);
  try {
    await logHandle.writeFile(
      [
        `Czas: ${new Date().toISOString()}`,
        `Instalator: ${source}`,
        `Katalog roboczy: ${path.dirname(source)}`,
        `Firejail: ${firejail} ${launchArgs.join(' ')}`,
        `Prefix: ${prefixReal}`,
        `Prefix widoczny dla Wine: ${visiblePrefix}`,
        `Sieć: ${network ? 'włączona' : 'wyłączona'}`,
        '',
      ].join('\n')
    );
    if (graphics)
      await logHandle.writeFile('\nDXVK + VKD3D-Proton: ' + (graphics.source || graphics.error) + '\n');
    const { interrupted } = await runInstallerProcess({
      onSpawn,
      onStatus,
      command: firejail,
      args: await require('./private-home.cjs').guarded(args, game),
      cwd: path.dirname(source),
      env: {
        ...process.env,
        WINEPREFIX: visiblePrefix,
        PATH: `${path.dirname(wine)}${path.delimiter}${process.env.PATH || ''}`,
      },
      logHandle,
      timeoutMs,
      stopSignal,
      spawnProcess,
      listGroup,
      groupEmptyGraceMs,
    });
    await logHandle.writeFile(
      interrupted
        ? '\nInstalator zatrzymany przez użytkownika. Pliki mogą być niekompletne.\n'
        : '\nProces instalatora zakończył się kodem 0.\n'
    );
    return { interrupted, logFile, runtimeWinePrefix: visiblePrefix, sourcePath: source };
  } catch (error) {
    error.logFile = logFile;
    error.message = `${error.message} Katalog instalacji zachowano: ${game}. Log: ${logFile}`;
    throw error;
  } finally {
    await logHandle.close().catch(() => {});
  }
}

async function runProtonInstaller({
  onSpawn,
  sourcePath,
  gameDir,
  protonCompatDataPath,
  protonPath,
  firejailPath = '/usr/bin/firejail',
  network = false,
  home,
  steamClientPath,
  timeoutMs = DEFAULT_INSTALL_TIMEOUT_MS,
  stopSignal,
  spawnProcess = spawn,
  listGroup = listProcessGroup,
  groupEmptyGraceMs = 1500,
} = {}) {
  if (
    ![sourcePath, gameDir, protonCompatDataPath, protonPath, firejailPath, home].every(
      (value) => typeof value === 'string' && path.isAbsolute(value) && !value.includes('\0')
    )
  )
    throw new Error('Ścieżki instalatora, gry, Protona i HOME muszą być bezwzględne.');
  if (typeof network !== 'boolean') throw new Error('Ustawienie sieci musi być wartością logiczną.');
  if (path.extname(sourcePath).toLowerCase() !== '.exe')
    throw new Error('Wskaż instalator Windows w formacie EXE.');
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > DEFAULT_INSTALL_TIMEOUT_MS)
    throw new Error(`Limit czasu instalacji musi wynosić od 1000 do ${DEFAULT_INSTALL_TIMEOUT_MS} ms.`);
  const [source, game, proton, firejail, homeReal, client] = await Promise.all([
    (async () => {
      const real = await fs.realpath(sourcePath);
      if (!(await fs.stat(real)).isFile()) throw new Error('Instalator nie jest zwykłym plikiem.');
      return real;
    })(),
    fs.realpath(gameDir),
    (async () => {
      const real = await fs.realpath(protonPath);
      if (!(await fs.stat(real)).isFile()) throw new Error('Proton nie jest zwykłym plikiem.');
      await fs.access(real, fs.constants.X_OK);
      return real;
    })(),
    (async () => {
      const real = await fs.realpath(firejailPath);
      if (!(await fs.stat(real)).isFile()) throw new Error('Firejail nie jest zwykłym plikiem.');
      await fs.access(real, fs.constants.X_OK);
      return real;
    })(),
    fs.realpath(home),
    fs.realpath(steamClientPath || path.join(gameDir, 'proton-client')),
  ]);
  const compat = path.resolve(protonCompatDataPath);
  if (within(homeReal, proton))
    throw new Error(
      'Runtime Proton znajduje się w katalogu HOME ukrytym przez Firejail. Wybierz runtime poza HOME.'
    );
  if (!within(game, compat) || compat !== path.join(game, 'proton-prefix'))
    throw new Error('Katalog compatdata Protona musi być nowym katalogiem proton-prefix w katalogu gry.');
  if (within(homeReal, source))
    throw new Error('Instalator znajduje się w katalogu HOME ukrytym przez Firejail. Przenieś go poza HOME.');
  if (!within(game, client))
    throw new Error('Katalog klienta Protona musi być odizolowany wewnątrz katalogu gry.');
  const visibleClient = path.join(homeReal, path.relative(game, client));
  const launch = buildProtonLaunchSpec({
    protonPath: proton,
    compatDataPath: path.join(homeReal, path.relative(game, compat)),
    steamClientPath: visibleClient,
    executable: source,
  });
  const args = [
    ...buildProtonSandboxArgs({
      protonPath: proton,
      steamClientPath: visibleClient,
      privateDir: game,
      home: homeReal,
      network,
    }),
    launch.command,
    ...launch.args,
  ];
  const logFile = path.join(game, `.proton-installer-${randomUUID()}.log`);
  const logHandle = await fs.open(logFile, 'wx', 0o600);
  try {
    await logHandle.writeFile(
      [
        `Czas: ${new Date().toISOString()}`,
        `Instalator: ${source}`,
        `Firejail: ${firejail} ${args.join(' ')}`,
        `Compatdata: ${compat}`,
        `Sieć: ${network ? 'włączona' : 'wyłączona'}`,
        '',
      ].join('\n')
    );
    const { interrupted } = await runInstallerProcess({
      onSpawn,
      command: firejail,
      args: await require('./private-home.cjs').guarded(args, game),
      cwd: path.dirname(source),
      env: { ...process.env, ...launch.env },
      logHandle,
      timeoutMs,
      stopSignal,
      spawnProcess,
      listGroup,
      groupEmptyGraceMs,
    });
    await logHandle.writeFile(
      interrupted
        ? '\nInstalator zatrzymany przez użytkownika. Pliki mogą być niekompletne.\n'
        : '\nProces instalatora zakończył się kodem 0.\n'
    );
    return {
      interrupted,
      logFile,
      runtimeProtonCompatDataPath: launch.env.STEAM_COMPAT_DATA_PATH,
      sourcePath: source,
    };
  } catch (error) {
    error.logFile = logFile;
    error.message = `${error.message} Katalog instalacji zachowano: ${game}. Log: ${logFile}`;
    throw error;
  } finally {
    await logHandle.close().catch(() => {});
  }
}

async function findExecutableCandidates(root, { maxEntries = 30000, maxResults = 100 } = {}) {
  const candidates = [];
  const pending = [root];
  let visited = 0;
  while (pending.length && visited < maxEntries && candidates.length < maxResults) {
    const directory = pending.pop();
    let entries;
    try {
      entries = await fs.readdir(directory, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (++visited > maxEntries || candidates.length >= maxResults) break;
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== 'windows' && entry.name !== 'Windows' && entry.name !== 'uninstall')
          pending.push(full);
      } else if (entry.isFile() && path.extname(entry.name).toLowerCase() === '.exe') {
        candidates.push(full);
      }
    }
  }
  return candidates.sort((a, b) => a.localeCompare(b));
}

module.exports = {
  DEFAULT_INSTALL_TIMEOUT_MS,
  runWineInstaller,
  runProtonInstaller,
  findExecutableCandidates,
  runInstallerProcess,
  waitForProcessGroupExit,
};
