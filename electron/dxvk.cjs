const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { randomUUID, createHash } = require('node:crypto');

const DLLS = ['d3d8.dll', 'd3d9.dll', 'd3d10core.dll', 'd3d11.dll', 'dxgi.dll'];
const BACKUP_NAME = '.dxvk-backup';
const UPDATE_PREFIX = '.dxvk-update-';
const DEFAULT_TIMEOUT_MS = 10 * 60_000;

function isWithin(parent, candidate) {
  const relative = path.relative(parent, candidate);
  return (
    relative !== '' &&
    relative !== '..' &&
    !relative.startsWith('..' + path.sep) &&
    !path.isAbsolute(relative)
  );
}
async function realDirectory(candidate) {
  if (typeof candidate !== 'string' || !path.isAbsolute(candidate) || candidate.includes('\0')) return null;
  try {
    const real = await fs.realpath(candidate);
    return (await fs.stat(real)).isDirectory() ? real : null;
  } catch {
    return null;
  }
}
async function executable(candidate) {
  if (typeof candidate !== 'string' || !path.isAbsolute(candidate) || candidate.includes('\0')) return false;
  try {
    const real = await fs.realpath(candidate);
    const stat = await fs.stat(real);
    await fs.access(real, fs.constants.X_OK);
    return stat.isFile();
  } catch {
    return false;
  }
}
function inspectDll(buffer) {
  const text = buffer.toString('latin1');
  return text.includes('DXVK') || /dxvk[- ]v?\d+\.\d+/i.test(text);
}
function overrideLines(text) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((line) =>
    /^\[(?:HKEY_CURRENT_USER\\)?Software\\+Wine\\+DllOverrides\](?:\s+\d+)?$/i.test(line)
  );
  if (start < 0) return [];
  let end = start + 1;
  while (end < lines.length && !/^\[/.test(lines[end])) end++;
  return lines
    .slice(start + 1, end)
    .filter((line) => /^"\*?(?:d3d8|d3d9|d3d10core|d3d11|dxgi)"=/i.test(line));
}
function mergeOverrides(current, original) {
  const saved = overrideLines(original);
  const lines = current.split(/\r?\n/);
  const header = /^\[(?:HKEY_CURRENT_USER\\)?Software\\+Wine\\+DllOverrides\](?:\s+\d+)?$/i;
  const start = lines.findIndex((line) => header.test(line));
  if (start < 0) {
    if (!saved.length) return current;
    const prefix = current && !current.endsWith('\n') ? current + '\n' : current;
    return prefix + '\n[Software\\\\Wine\\\\DllOverrides]\n' + saved.join('\n') + '\n';
  }
  let end = start + 1;
  while (end < lines.length && !/^\[/.test(lines[end])) end++;
  const keep = lines
    .slice(start + 1, end)
    .filter((line) => !/^"\*?(?:d3d8|d3d9|d3d10core|d3d11|dxgi)"=/i.test(line));
  lines.splice(start + 1, end - start - 1, ...keep.filter(Boolean), ...saved, '');
  return lines.join('\n');
}
function isEligible(game) {
  return (
    !!game &&
    game.wizardManaged === true &&
    game.runtimeKind !== 'proton' &&
    !game.launchScript &&
    game.firejail?.enabled === true &&
    typeof game.firejail.privateDir === 'string' &&
    typeof game.winePrefix === 'string' &&
    path.isAbsolute(game.firejail.privateDir) &&
    path.isAbsolute(game.winePrefix)
  );
}
async function inspectDxvk(
  game,
  { firejailPath = '/usr/bin/firejail', winetricksPath = '/usr/bin/winetricks' } = {}
) {
  if (!isEligible(game)) return { detected: false, canInstall: false, backup: false };
  const privateDir = await realDirectory(game.firejail.privateDir);
  const prefix = await realDirectory(game.winePrefix);
  const backupPath = path.join(game.firejail.privateDir, BACKUP_NAME);
  const backupStat = await fs.lstat(backupPath).catch(() => null);
  const backup = !!backupStat?.isDirectory() && !backupStat.isSymbolicLink();
  if (
    !privateDir ||
    !prefix ||
    privateDir !== game.firejail.privateDir ||
    !isWithin(privateDir, prefix) ||
    path.relative(privateDir, prefix) !== 'prefix'
  ) {
    return { detected: false, canInstall: false, backup: false };
  }
  const updates = (await fs.readdir(privateDir))
    .filter((x) => /^\.dxvk-update-[1-9]\d{0,7}$/.test(x))
    .map((x) => Number(x.slice(UPDATE_PREFIX.length)));
  const level = updates.reduce((max, n) => Math.max(max, n), 0);
  const system = path.join(prefix, 'drive_c/windows/system32');
  const wow = path.join(prefix, 'drive_c/windows/syswow64');
  const reg = path.join(prefix, 'user.reg');
  if (
    (await realDirectory(system)) !== system ||
    (await realDirectory(wow)) !== wow ||
    !(await fs.lstat(reg).catch(() => null))?.isFile()
  )
    return { detected: false, canInstall: false, backup: false };
  const registry = await fs.readFile(reg, 'utf8');
  const overrides = overrideLines(registry);
  const versions = new Set();
  let identified = 0;
  let markers = 0;
  for (const name of ['d3d11', 'dxgi']) {
    const file = path.join(system, name + '.dll');
    const stat = await fs.lstat(file).catch(() => null);
    if (!stat?.isFile() || stat.size > 64 * 1024 * 1024) continue;
    const data = await fs.readFile(file);
    if (!inspectDll(data)) continue;
    const version = data.toString('latin1').match(/DXVK[: ]+\x00?v?(\d+\.\d+(?:\.\d+)?)(?=\x00|\s|$)/i);
    if (version) {
      identified++;
      versions.add(version[1]);
    }
    if (
      overrides.some((line) =>
        line
          .toLowerCase()
          .replace('*', '')
          .startsWith('"' + name + '"="native')
      )
    )
      markers++;
  }
  const detected = markers === 2;
  const toolsReady =
    (await executable(firejailPath)) &&
    (await executable(game.wineBinary)) &&
    (await executable(winetricksPath));
  const canInstall = !detected && !backupStat && !level && toolsReady;
  return {
    detected,
    canInstall,
    backup,
    level,
    canUpdate: detected && toolsReady && identified === 2 && versions.size === 1,
    ...(versions.size === 1 ? { version: [...versions][0] } : {}),
  };
}
async function validateGame(game, mode, toolPaths = {}) {
  const state = await inspectDxvk(game, toolPaths);
  if (mode === 'update' && !state.canUpdate) throw new Error('Nie można potwierdzić wydania DXVK.');
  if (mode === 'install' && state.detected) throw new Error('DXVK jest już zainstalowany.');
  if (mode === 'restore' && !state.backup && !state.level)
    throw new Error('Nie znaleziono kopii DXVK do przywrócenia.');
  if (mode === 'install' && !state.canInstall)
    throw new Error('DXVK wymaga gry z kreatora Wine, aktywnego Firejail i dostępnego prefixu.');
  const privateDir = await fs.realpath(game.firejail.privateDir);
  const prefix = await fs.realpath(game.winePrefix);
  if (path.relative(privateDir, prefix) !== 'prefix')
    throw new Error('Prefix Wine musi znajdować się w katalogu prefix gry.');
  const userReg = path.join(prefix, 'user.reg');
  if (!(await fs.stat(userReg).catch(() => null))?.isFile())
    throw new Error('Prefix Wine nie ma pliku user.reg.');
  return { privateDir, prefix, state };
}
function run(command, args, { cwd, env, timeoutMs = DEFAULT_TIMEOUT_MS, spawnProcess = spawn } = {}) {
  return new Promise((resolve, reject) => {
    let child,
      forceKill,
      settled = false,
      timedOut = false,
      output = '';
    const finish = (error, result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(forceKill);
      error ? reject(error) : resolve(result);
    };
    const timer = setTimeout(() => {
      timedOut = true;
      if (child?.pid)
        try {
          process.kill(-child.pid, 'SIGTERM');
        } catch {}
      forceKill = setTimeout(() => {
        if (child?.pid)
          try {
            process.kill(-child.pid, 'SIGKILL');
          } catch {}
      }, 1500);
      forceKill.unref?.();
    }, timeoutMs);
    timer.unref?.();
    try {
      child = spawnProcess(command, args, {
        cwd,
        env,
        shell: false,
        detached: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (error) {
      finish(error);
      return;
    }
    for (const stream of [child.stdout, child.stderr])
      stream?.on('data', (chunk) => {
        output = (output + chunk.toString()).slice(-64 * 1024);
      });
    child.once('error', (error) => finish(error));
    child.once('close', (code, signal) => {
      if (timedOut) return finish(new Error('Instalacja DXVK przekroczyła limit czasu.'));
      if (code !== 0)
        return finish(
          new Error(
            'Winetricks zakończył się kodem ' +
              (code ?? 'brak') +
              ' (sygnał ' +
              (signal || 'brak') +
              ').' +
              (output.trim() ? '\n' + output.trim().slice(-3000) : '')
          )
        );
      finish(null, { output });
    });
  });
}
const targets = [
  'user.reg',
  'winetricks.log',
  ...DLLS.flatMap((name) =>
    ['system32', 'syswow64'].map((folder) => path.join('drive_c', 'windows', folder, name))
  ),
];
const hash = (data) => createHash('sha256').update(data).digest('hex');

async function localFile(root, relative) {
  const file = path.join(root, relative);
  const stat = await fs.lstat(file).catch((error) => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  if (!stat) return null;
  if (!stat.isFile() || stat.size > 128 * 1024 * 1024 || (await fs.realpath(file)) !== file)
    throw new Error('Nieprawidłowy plik DXVK lub dowiązanie symboliczne.');
  return fs.readFile(file);
}
async function createBackup(game, prefix, name = BACKUP_NAME) {
  const dir = path.join(game.firejail.privateDir, name);
  await fs.mkdir(dir, { mode: 0o700 });
  try {
    const files = {},
      modes = {};
    for (const relative of targets) {
      const data = await localFile(prefix, relative);
      files[relative] = data === null ? null : hash(data);
      if (data !== null) {
        modes[relative] = (await fs.stat(path.join(prefix, relative))).mode & 0o777;
        const dest = path.join(dir, relative);
        await fs.mkdir(path.dirname(dest), { recursive: true, mode: 0o700 });
        await fs.writeFile(dest, data, { mode: 0o600, flag: 'wx', flush: true });
      }
    }
    await fs.writeFile(path.join(dir, 'manifest.json'), JSON.stringify({ version: 1, files, modes }), {
      flag: 'wx',
      mode: 0o600,
      flush: true,
    });
    return dir;
  } catch (error) {
    await fs.rm(dir, { recursive: true, force: true });
    throw error;
  }
}

async function restoreBackup(prefix, dir) {
  const manifest = JSON.parse((await localFile(dir, 'manifest.json'))?.toString() || 'null');
  if (manifest?.version !== 1 || !manifest.files || !manifest.files['user.reg'])
    throw new Error('Nieprawidłowa kopia DXVK.');
  const plan = [];
  for (const relative of targets) {
    const sum = manifest.files[relative];
    const saved = await localFile(dir, relative);
    if ((saved === null ? null : hash(saved)) !== sum) throw new Error('Plik kopii DXVK jest uszkodzony.');
    const current = await localFile(prefix, relative);
    let data = saved;
    if (relative === 'user.reg') {
      if (!current) throw new Error('Prefix Wine nie ma pliku user.reg.');
      data = mergeOverrides(current.toString(), saved.toString());
    } else if (relative === 'winetricks.log') {
      const dxvk = /^dxvk(?:[0-9]+)?$/i;
      const lines = (current?.toString() || '').split(/\r?\n/).filter((line) => line && !dxvk.test(line));
      lines.push(...(saved?.toString() || '').split(/\r?\n/).filter((line) => dxvk.test(line)));
      data = lines.length ? lines.join('\n') + '\n' : saved;
    }
    plan.push({
      file: path.join(prefix, relative),
      data,
      mode: (manifest.modes?.[relative] ?? 0o600) & 0o777,
    });
  }
  // Stage all writes before replacing any files. Keep the backup on any failure.
  const staged = [];
  try {
    for (const item of plan)
      if (item.data !== null) {
        item.temp = item.file + '.restore-' + randomUUID();
        await fs.writeFile(item.temp, item.data, { flag: 'wx', mode: 0o600, flush: true });
        staged.push(item.temp);
        await fs.chmod(item.temp, item.mode);
      }
    for (const item of plan) {
      if (item.temp) await fs.rename(item.temp, item.file);
      else await fs.rm(item.file, { force: true });
    }
  } finally {
    await Promise.all(staged.map((file) => fs.rm(file, { force: true })));
  }
  await fs.rm(dir, { recursive: true, force: true });
}

async function installDxvk(
  game,
  {
    progress = () => {},
    release,
    allowNetwork = false,
    firejailPath = '/usr/bin/firejail',
    winetricksPath = '/usr/bin/winetricks',
    spawnProcess = spawn,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    preparePackage = require('./dxvk-package.cjs').withDxvkPackage,
    verifyStopped = async () => true,
  } = {}
) {
  const tools = { firejailPath, winetricksPath };
  const mode = release ? 'update' : 'install';
  await validateGame(game, mode, tools);
  return preparePackage({ allowNetwork, release, progress }, async ({ root, verb }) => {
    const { privateDir, prefix, state } = await validateGame(game, mode, tools);
    if (release && !require('./dxvk-package.cjs').newer(release.version, state.version))
      throw new Error('Nie można potwierdzić wydania DXVK.');
    const wine = await fs.realpath(game.wineBinary);
    const visiblePrefix = path.join(process.env.HOME, 'prefix');
    if (!(await verifyStopped()))
      throw new Error('Nie można potwierdzić, że gra Wine/Proton/Firejail jest zamknięta.');
    progress('backup');
    const backup = await createBackup(
      game,
      prefix,
      release ? UPDATE_PREFIX + (state.level + 1) : BACKUP_NAME
    );
    try {
      const args = [
        '--noprofile',
        '--net=none',
        '--private=' + privateDir,
        '--env=WINEPREFIX=' + visiblePrefix,
        '--env=WINE=' + wine,
        '--env=W_CACHE=' + root,
        winetricksPath,
        '-q',
        ...(release ? ['--force'] : []),
        verb,
      ];
      progress('install');
      await run(firejailPath, await require('./private-home.cjs').guarded(args, privateDir), {
        cwd: privateDir,
        env: process.env,
        timeoutMs,
        spawnProcess,
      });
      progress('inspect');
      const after = await inspectDxvk(game, tools);
      if (!after.detected || (release && (!after.canUpdate || after.version !== release.version)))
        throw new Error('Winetricks nie zainstalował DXVK lub nie ustawił nadpisania bibliotek.');
      return after;
    } catch (error) {
      progress('rollback');
      try {
        await restoreBackup(prefix, backup);
      } catch (rollbackError) {
        throw new Error(
          error.message +
            ' Nie udało się przywrócić kopii DXVK: ' +
            rollbackError.message +
            '. Zachowano ją w ' +
            backup,
          { cause: rollbackError }
        );
      }
      throw error;
    }
  });
}
async function restoreDxvk(game) {
  const { prefix, privateDir, state } = await validateGame(game, 'restore');
  await restoreBackup(prefix, path.join(privateDir, state.level ? UPDATE_PREFIX + state.level : BACKUP_NAME));
  return await inspectDxvk(game);
}
module.exports = {
  inspectDxvk,
  installDxvk,
  restoreDxvk,
  isWithin,
  run,
  createBackup,
  restoreBackup,
  mergeOverrides,
};
