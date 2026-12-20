const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');

const DEFAULT_TIMEOUT_MS = 120_000;
const MAX_TIMEOUT_MS = 10 * 60_000;

function safeMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

async function assertExecutable(file, label) {
  let real;
  try {
    real = await fs.realpath(file);
    await fs.access(real, fs.constants.X_OK);
    const stat = await fs.stat(real);
    if (!stat.isFile()) throw new Error('to nie jest plik');
  } catch (error) {
    throw new Error(`${label} nie jest dostępnym plikiem wykonywalnym: ${file} (${safeMessage(error)})`, {
      cause: error,
    });
  }
  // Keep the selected path after validating its target. Some Wine packages
  // use argv[0] (often through a wineboot -> wine symlink) to choose behavior.
  return path.resolve(file);
}

function validateTimeout(timeoutMs) {
  if (timeoutMs === undefined) return DEFAULT_TIMEOUT_MS;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1_000 || timeoutMs > MAX_TIMEOUT_MS) {
    throw new Error(`Limit czasu musi wynosić od 1000 do ${MAX_TIMEOUT_MS} ms.`);
  }
  return timeoutMs;
}

function runWineboot({ command, args, cwd, env, logHandle, timeoutMs, spawnProcess }) {
  return new Promise((resolve, reject) => {
    let child;
    let settled = false;
    let timedOut = false;
    let logWrite = Promise.resolve();
    const record = (stream, chunk) => {
      const line = `[${stream}] ${chunk.toString()}`;
      logWrite = logWrite.then(() => logHandle.write(line));
      logWrite.catch(() => {});
    };
    const finish = async (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        await logWrite;
      } catch (writeError) {
        error ||= new Error(`Nie udało się zapisać pełnego logu: ${safeMessage(writeError)}`);
      }
      if (error) reject(error);
      else resolve();
    };
    const killProcessTree = (signal) => {
      if (!child || child.exitCode !== null || child.signalCode !== null) return;
      // On Linux Wine may start several helper processes. The detached child
      // owns a process group, so stop the group on timeout instead of leaving
      // a background wineboot descendant running against the new prefix.
      try {
        process.kill(-child.pid, signal);
      } catch {
        child.kill(signal);
      }
    };

    const timer = setTimeout(() => {
      timedOut = true;
      killProcessTree('SIGTERM');
      const forceKill = setTimeout(() => {
        killProcessTree('SIGKILL');
      }, 1_500);
      forceKill.unref?.();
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
      void finish(new Error(`Nie udało się uruchomić wineboot: ${safeMessage(error)}`));
      return;
    }

    child.stdout?.on('data', (chunk) => record('stdout', chunk));
    child.stderr?.on('data', (chunk) => record('stderr', chunk));
    child.once(
      'error',
      (error) => void finish(new Error(`Nie udało się uruchomić wineboot: ${safeMessage(error)}`))
    );
    child.once('close', (code, signal) => {
      if (timedOut)
        return void finish(
          new Error(`wineboot przekroczył limit ${timeoutMs} ms (sygnał ${signal || 'brak'}).`)
        );
      if (code !== 0)
        return void finish(
          new Error(`wineboot zakończył się kodem ${code ?? 'brak'} (sygnał ${signal || 'brak'}).`)
        );
      void finish();
    });
  });
}

function visiblePrefixPath(prefix, privateDir, home) {
  const relativePrefix = path.relative(privateDir, prefix);
  if (
    !relativePrefix ||
    relativePrefix === '..' ||
    relativePrefix.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relativePrefix)
  ) {
    throw new Error('Prefix musi znajdować się wewnątrz prywatnego katalogu Firejail.');
  }
  if (!path.isAbsolute(home) || home.includes('\0'))
    throw new Error('Brak prawidłowego katalogu HOME widocznego w Firejail.');
  return path.join(home, relativePrefix);
}

function isWithin(parent, candidate) {
  const relative = path.relative(parent, candidate);
  return (
    relative === '' ||
    (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative))
  );
}

function visibleRuntimePath(runtimePath, privateDir, home) {
  // --private replaces the host HOME with privateDir. A runtime from another
  // directory in host HOME would disappear in the namespace; refuse it before
  // creating the prefix rather than letting wineboot fail halfway through.
  if (isWithin(home, runtimePath)) {
    if (!isWithin(privateDir, runtimePath)) {
      throw new Error(
        `Runtime Wine jest w ukrytym katalogu HOME (${runtimePath}). Wybierz runtime systemowe albo umieść kopię w katalogu gry.`
      );
    }
    return path.join(home, path.relative(privateDir, runtimePath));
  }
  return runtimePath;
}

async function buildWinebootLaunchSpec({
  wineBinary,
  wineboot,
  prefix,
  gameDir,
  sandbox,
  home = process.env.HOME,
} = {}) {
  if (!sandbox || sandbox.enabled !== true)
    throw new Error('Przygotowanie prefixu wymaga włączonego Firejail.');
  if (typeof sandbox.firejailPath !== 'string' || !path.isAbsolute(sandbox.firejailPath)) {
    throw new Error('Wybierz bezwzględną ścieżkę do Firejail.');
  }
  const firejail = await assertExecutable(sandbox.firejailPath, 'Firejail');
  const privateDir = await fs.realpath(sandbox.privateDir || gameDir);
  if (privateDir !== gameDir)
    throw new Error('W tym kroku prywatny katalog Firejail musi być nowym katalogiem gry.');
  if (sandbox.network !== undefined && typeof sandbox.network !== 'boolean')
    throw new Error('Ustawienie sieci Firejail musi być wartością logiczną.');
  if (!path.isAbsolute(home) || home.includes('\0'))
    throw new Error('Brak prawidłowego katalogu HOME widocznego w Firejail.');
  const visibleWineboot = visibleRuntimePath(wineboot, privateDir, home);
  const visibleWineBinary = visibleRuntimePath(wineBinary, privateDir, home);
  const visiblePrefix = visiblePrefixPath(prefix, privateDir, home);
  const args = ['--noprofile', `--private=${privateDir}`];
  if (sandbox.network !== true) args.push('--net=none');
  args.push(visibleWineboot, '--init');
  return {
    command: firejail,
    args,
    // Start inside the selected private directory so the inherited cwd does
    // not retain a handle to the host's real HOME after Firejail remounts it.
    cwd: privateDir,
    winePrefix: visiblePrefix,
    wineBinary: visibleWineBinary,
    firejailPath: firejail,
    privateDir,
    network: sandbox.network === true,
  };
}

/**
 * Creates a fresh, per-game Wine prefix and initializes it with the matching
 * runtime's wineboot. Existing game folders and prefixes are never reused.
 * A failed attempt deliberately leaves its directory and log in place so the
 * caller can show the error and offer a safe resume/inspection path.
 */
async function initializeWinePrefix({
  gameDir,
  runtime,
  sandbox,
  timeoutMs,
  spawnProcess = spawn,
  home = process.env.HOME,
} = {}) {
  const limit = validateTimeout(timeoutMs);
  if (typeof gameDir !== 'string' || !path.isAbsolute(gameDir) || gameDir.includes('\0')) {
    throw new Error('Katalog gry musi być podany jako bezwzględna ścieżka.');
  }
  if (
    !runtime ||
    runtime.kind !== 'wine' ||
    typeof runtime.path !== 'string' ||
    !path.isAbsolute(runtime.path)
  ) {
    throw new Error(
      'Wybierz wykryty runtime Wine. Inicjalizacja Protona nie jest obsługiwana przez ten krok.'
    );
  }

  const realGameDir = await fs.realpath(gameDir);
  const dirStat = await fs.stat(realGameDir);
  if (!dirStat.isDirectory()) throw new Error('Katalog gry nie jest katalogiem.');

  const wineBinary = await assertExecutable(runtime.path, 'Wine');
  const wineboot = await assertExecutable(path.join(path.dirname(wineBinary), 'wineboot'), 'wineboot');
  const prefix = path.join(realGameDir, 'prefix');

  // Resolve and validate sandbox settings before creating any prefix data.
  const launchSpec = await buildWinebootLaunchSpec({
    wineBinary,
    wineboot,
    prefix,
    gameDir: realGameDir,
    sandbox,
    home,
  });

  // mkdir without recursive is the atomic guard: never initialize or alter an
  // existing prefix, symlink, or similarly named user directory.
  await fs.mkdir(prefix, { mode: 0o700 });
  const logFile = path.join(realGameDir, `.wine-prefix-${randomUUID()}.log`);
  let logHandle;
  let stateHandle;
  const stateFile = path.join(prefix, '.wizard-prefix-state.json');
  const writeState = async (status) => {
    if (!stateHandle) return;
    const data = Buffer.from(
      `${JSON.stringify({ version: 1, status, runtime: wineBinary, updatedAt: new Date().toISOString(), logFile }, null, 2)}\n`
    );
    const { bytesWritten } = await stateHandle.write(data, 0, data.length, 0);
    if (bytesWritten !== data.length) throw new Error('Zapisano niepełny stan kreatora.');
    await stateHandle.truncate(bytesWritten);
    await stateHandle.sync();
  };
  try {
    stateHandle = await fs.open(stateFile, 'wx', 0o600);
    await writeState('initializing');
    logHandle = await fs.open(logFile, 'wx', 0o600);
    await logHandle.writeFile(
      [
        `Czas: ${new Date().toISOString()}`,
        `Runtime: ${wineBinary}`,
        `Firejail: ${launchSpec.command} ${launchSpec.args.join(' ')}`,
        `wineboot: ${wineboot} --init`,
        `Prefix: ${prefix}`,
        '',
      ].join('\n')
    );
    await runWineboot({
      command: launchSpec.command,
      args: await require('./private-home.cjs').guarded(launchSpec.args, launchSpec.privateDir),
      cwd: launchSpec.cwd,
      // Prefix creation must not wait for interactive Mono/Gecko downloads,
      // especially in the default network-isolated sandbox. This override is
      // scoped to wineboot and does not change the game's launch settings.
      env: {
        ...process.env,
        WINEDLLOVERRIDES: 'mscoree,mshtml=',
        WINEPREFIX: launchSpec.winePrefix,
        PATH: `${path.dirname(launchSpec.wineBinary)}${path.delimiter}${process.env.PATH || ''}`,
      },
      logHandle,
      timeoutMs: limit,
      spawnProcess,
    });
    await logHandle.writeFile('\nInicjalizacja prefixu zakończona powodzeniem.\n');
    await writeState('ready');
    return {
      gameDir: realGameDir,
      winePrefix: prefix,
      runtimeWinePrefix: launchSpec.winePrefix,
      runtimeKind: 'wine',
      wineBinary,
      firejailPath: launchSpec.firejailPath,
      network: launchSpec.network,
      logFile,
      stateFile,
    };
  } catch (error) {
    await writeState('failed').catch(() => {});
    const wrapped = new Error(
      `Nie udało się przygotować prefixu Wine: ${safeMessage(error)}. Katalog zachowano: ${prefix}. Log: ${logFile}`
    );
    wrapped.code = error.code;
    wrapped.logFile = logFile;
    wrapped.winePrefix = prefix;
    wrapped.cause = error;
    throw wrapped;
  } finally {
    await logHandle?.close().catch(() => {});
    await stateHandle?.close().catch(() => {});
  }
}

/** Prepare a fresh Proton compatdata root. Proton itself creates pfx on its
 * first `run`; it must not be initialized with wineboot/WINEPREFIX. */
async function initializeProtonPrefix({ gameDir, runtime, sandbox, home = process.env.HOME } = {}) {
  if (
    !runtime ||
    runtime.kind !== 'proton' ||
    typeof runtime.path !== 'string' ||
    !path.isAbsolute(runtime.path)
  )
    throw new Error('Wybierz wykryty runtime Proton.');
  if (!sandbox || sandbox.enabled !== true)
    throw new Error('Przygotowanie prefixu wymaga włączonego Firejail.');
  const firejail = await assertExecutable(sandbox.firejailPath, 'Firejail');
  const privateDir = await fs.realpath(sandbox.privateDir || gameDir);
  if (privateDir !== gameDir) throw new Error('Prywatny katalog Firejail musi być katalogiem gry.');
  if (sandbox.network !== undefined && typeof sandbox.network !== 'boolean')
    throw new Error('Ustawienie sieci Firejail musi być wartością logiczną.');
  if (!path.isAbsolute(home) || home.includes('\0'))
    throw new Error('Brak prawidłowego katalogu HOME widocznego w Firejail.');
  const proton = await assertExecutable(runtime.path, 'Proton');
  if (isWithin(await fs.realpath(home), await fs.realpath(proton)))
    throw new Error(
      'Runtime Proton znajduje się w katalogu HOME ukrytym przez Firejail. Wybierz runtime poza HOME.'
    );
  const compatDataPath = path.join(privateDir, 'proton-prefix');
  const clientPath = path.join(privateDir, 'proton-client');
  // mkdir without recursive is the atomic guard: never reuse another prefix.
  await fs.mkdir(compatDataPath, { mode: 0o700 });
  try {
    await fs.mkdir(clientPath, { mode: 0o700 });
  } catch (error) {
    await fs.rmdir(compatDataPath).catch(() => {});
    throw error;
  }
  const stateFile = path.join(compatDataPath, '.wizard-prefix-state.json');
  const data = {
    version: 1,
    status: 'ready',
    runtime: proton,
    runtimeKind: 'proton',
    updatedAt: new Date().toISOString(),
  };
  try {
    await fs.writeFile(stateFile, `${JSON.stringify(data, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
  } catch (error) {
    await fs.rmdir(clientPath).catch(() => {});
    await fs.rm(compatDataPath, { recursive: true, force: true });
    throw error;
  }
  return {
    gameDir: privateDir,
    protonCompatDataPath: compatDataPath,
    protonClientPath: clientPath,
    runtimeKind: 'proton',
    protonPath: proton,
    firejailPath: firejail,
    network: sandbox.network === true,
    stateFile,
  };
}

module.exports = { initializeWinePrefix, initializeProtonPrefix, buildWinebootLaunchSpec };
