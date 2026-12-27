import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash, randomUUID } from 'node:crypto';

/** Local ReShade preset and installation helpers for Electron's main process. */
export type ReShadeStatus = {
  installed: boolean;
  managed?: boolean;
  verifiedFormat?: boolean;
  proxy?: 'd3d9.dll' | 'dxgi.dll';
  presetPath: string | null;
  backupPath: string | null;
  shadersPath: string | null;
};

const damaged = () => new Error('Kopia jest niekompletna lub uszkodzona.');
async function fingerprint(dir: string, files: readonly string[]) {
  const hash = createHash('sha256');
  async function visit(name: string) {
    const file = path.join(dir, name);
    const stat = await fs.lstat(file);
    if (stat.isDirectory()) {
      hash.update(JSON.stringify(['dir', name]));
      for (const item of (await fs.readdir(file)).sort()) await visit(path.join(name, item));
    } else if (stat.isFile()) {
      hash.update(JSON.stringify(['file', name, stat.size]));
      const handle = await fs.open(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
      try {
        for await (const part of handle.createReadStream({ autoClose: false })) hash.update(part);
      } finally {
        await handle.close();
      }
    } else throw damaged();
  }
  for (const file of files) {
    if (await lstatOptional(path.join(dir, file))) await visit(file);
    else hash.update(JSON.stringify(['absent', file]));
  }
  return hash.digest('hex');
}

export async function binaryBits(file: string, dll = false) {
  const handle = await fs.open(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const bytes = Buffer.alloc(64);
    if (
      !(await handle.stat()).isFile() ||
      (await handle.read(bytes, 0, 64, 0)).bytesRead !== 64 ||
      bytes.readUInt16LE(0) !== 0x5a4d
    )
      return null;
    const offset = bytes.readUInt32LE(60);
    if (
      offset < 64 ||
      (await handle.read(bytes, 0, 26, offset)).bytesRead !== 26 ||
      bytes.readUInt32LE(0) !== 0x4550
    )
      return null;
    if (Boolean(bytes.readUInt16LE(22) & 0x2000) !== dll) return null;
    const machine = bytes.readUInt16LE(4),
      magic = bytes.readUInt16LE(24);
    return machine === 0x14c && magic === 0x10b ? 32 : machine === 0x8664 && magic === 0x20b ? 64 : null;
  } finally {
    await handle.close();
  }
}
async function checkBits(exe: string, dll: string) {
  const bits = await binaryBits(exe);
  if (!bits || bits !== (await binaryBits(dll, true)))
    throw new Error('Sprawdź format i zgodność EXE oraz DLL ReShade (32 lub 64 bity).');
}

const d3d9Marker = 'firejail-game-manager-d3d9\n';
const managedFiles = (proxy: string) =>
  [proxy, 'ReShade.ini', 'ReShadePreset.ini', 'reshade-shaders'] as const;

export type ReShadeSafety = { verifyGameStopped: (exe: string) => Promise<boolean> };
async function assertGameStopped(exe: string, safety?: ReShadeSafety): Promise<void> {
  // Linux /proc cmdline does not reliably expose Windows paths launched by Wine,
  // nor processes hidden behind a Firejail mount namespace. Fail closed.
  if (!safety || !(await safety.verifyGameStopped(exe)))
    throw new Error('Nie można potwierdzić, że gra Wine jest zamknięta. Zamknij ją i ponów operację.');
}

async function copyPath(source: string, destination: string): Promise<void> {
  await fs.cp(source, destination, { recursive: true, dereference: false, errorOnExist: true, force: false });
}

/** Install already extracted, trusted ReShade assets. No download or shell command is run here. */
export async function installReShade(
  gameExe: string,
  dllSource: string,
  shaderSource: string,
  safety?: ReShadeSafety,
  defaultPresetPath?: string,
  proxy: 'dxgi.dll' | 'd3d9.dll' = 'dxgi.dll'
): Promise<void> {
  if (proxy !== 'dxgi.dll' && proxy !== 'd3d9.dll') throw new Error('Nieobsługiwana biblioteka ReShade.');
  const exe = path.resolve(gameExe);
  const dir = path.dirname(exe);
  const backup = path.join(dir, '.steam-reshade-backup');
  if (!(await fs.stat(exe).catch(() => null)) || path.extname(exe).toLowerCase() !== '.exe')
    throw new Error('Wskazany plik gry .exe nie istnieje.');
  if (
    !(await exists(dllSource)) ||
    !(await exists(path.join(shaderSource, 'Shaders'))) ||
    !(await exists(path.join(shaderSource, 'Textures')))
  )
    throw new Error('Brakuje plików ReShade lub shaderów.');
  if (await exists(backup))
    throw new Error('Istnieje kopia ReShade lub kopia legacy; sprawdź jej zawartość przed zmianą.');
  await assertGameStopped(exe, safety);
  await checkBits(exe, dllSource);
  const txn = await fs.mkdtemp(path.join(dir, '.reshade-transaction-'));
  const stagedBackup = path.join(txn, 'backup');
  const stagedInstall = path.join(txn, 'install');
  await fs.mkdir(stagedBackup);
  await fs.mkdir(stagedInstall);
  const changed: string[] = [];
  let backupOwned = false;
  try {
    for (const file of managedFiles(proxy)) {
      const current = path.join(dir, file);
      const info = await lstatOptional(current);
      if (info && !(file === 'reshade-shaders' ? info.isDirectory() : info.isFile()))
        throw new Error('Plik docelowy nie jest zwykłym plikiem; przerwano dla bezpieczeństwa.');
      if (info) await copyPath(current, path.join(stagedBackup, file));
      else await fs.writeFile(path.join(stagedBackup, `${file}.absent`), '');
    }
    await fs.copyFile(dllSource, path.join(stagedInstall, proxy));
    await fs.cp(shaderSource, path.join(stagedInstall, 'reshade-shaders'), { recursive: true });
    if (!(await exists(path.join(dir, 'ReShade.ini'))))
      await fs.writeFile(
        path.join(stagedInstall, 'ReShade.ini'),
        '[GENERAL]\nCurrentPresetPath=ReShadePreset.ini\nEffectSearchPaths=.\\reshade-shaders\\Shaders\\**\nPresetPath=.\\ReShadePreset.ini\nTextureSearchPaths=.\\reshade-shaders\\Textures\\**\n\n[INPUT]\nKeyEffects=35,0,0,0\nKeyOverlay=46,0,0,0\n'
      );
    if (defaultPresetPath && !(await exists(path.join(dir, 'ReShadePreset.ini')))) {
      const presetStat = await fs.stat(defaultPresetPath).catch(() => null);
      if (!presetStat?.isFile() || path.extname(defaultPresetPath).toLowerCase() !== '.ini')
        throw new Error('Domyślny preset musi być istniejącym plikiem INI.');
      await fs.copyFile(defaultPresetPath, path.join(stagedInstall, 'ReShadePreset.ini'));
    }
    await checkBits(exe, path.join(stagedInstall, proxy));
    const digest = await fingerprint(stagedBackup, managedFiles(proxy));
    if (digest !== (await fingerprint(dir, managedFiles(proxy)))) throw damaged();
    await fs.writeFile(path.join(stagedBackup, 'installed'), 'winerift-v2 ' + proxy + ' ' + digest + '\n');
    // Both complete staged trees exist before touching game files.
    // Reserve the destination with exclusive mkdir so a concurrently created
    // legacy/user backup can never be replaced by rename().
    await fs.mkdir(backup);
    backupOwned = true;
    for (const entry of await fs.readdir(stagedBackup))
      await copyPath(path.join(stagedBackup, entry), path.join(backup, entry));
    if ((await fingerprint(backup, managedFiles(proxy))) !== digest) throw damaged();
    for (const file of [
      proxy,
      'reshade-shaders',
      ...((await exists(path.join(stagedInstall, 'ReShade.ini'))) ? ['ReShade.ini'] : []),
      ...((await exists(path.join(stagedInstall, 'ReShadePreset.ini'))) ? ['ReShadePreset.ini'] : []),
    ]) {
      const target = path.join(dir, file);
      changed.push(file);
      await fs.rm(target, { recursive: true, force: true });
      await fs.rename(path.join(stagedInstall, file), target);
    }
  } catch (error) {
    let rollbackFailed = false;
    for (const file of changed.reverse()) {
      const target = path.join(dir, file);
      await fs.rm(target, { recursive: true, force: true }).catch(() => {});
      if (backupOwned && (await exists(path.join(backup, file)))) {
        try {
          await copyPath(path.join(backup, file), target);
        } catch {
          rollbackFailed = true;
        }
      }
    }
    // Never delete a backup we did not create. Keep our complete backup if any
    // restoration failed so the user can recover files manually.
    if (backupOwned && !rollbackFailed) await fs.rm(backup, { recursive: true, force: true }).catch(() => {});
    if (rollbackFailed)
      throw new Error(
        `Instalacja nie powiodła się, a pełna kopia zapasowa została zachowana w ${backup}. Przywrócenie wymaga ręcznej interwencji.`,
        { cause: error }
      );
    throw error;
  } finally {
    await fs.rm(txn, { recursive: true, force: true });
  }
}

export async function managedProxy(dir: string) {
  return (await markerInfo(dir))?.proxy ?? null;
}
async function markerInfo(dir: string) {
  const backup = path.join(dir, '.steam-reshade-backup');
  if (!(await fs.lstat(backup).catch(() => null))?.isDirectory()) return null;
  const file = path.join(backup, 'installed');
  const stat = await fs.lstat(file).catch(() => null);
  if (!stat?.isFile() || stat.size > 128) return null;
  const marker = await fs.readFile(file, 'utf8').catch(() => '');
  const parsed = /^winerift-v2 (dxgi\.dll|d3d9\.dll) ([0-9a-f]{64})\n$/.exec(marker);
  if (parsed) return { proxy: parsed[1] as 'dxgi.dll' | 'd3d9.dll', digest: parsed[2] };
  if (marker === d3d9Marker) return { proxy: 'd3d9.dll' as const, digest: null };
  if (marker === 'firejail-game-manager\n') return { proxy: 'dxgi.dll' as const, digest: null };
  return null;
}

async function lstatOptional(file: string) {
  return fs.lstat(file).catch((error) => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
}

/** Validate and stage the whole restore before moving any live game files. */
export async function removeReShade(gameExe: string, safety?: ReShadeSafety): Promise<void> {
  const exe = await requireGameExe(gameExe);
  const dir = path.dirname(exe);
  const backup = path.join(dir, '.steam-reshade-backup');
  const marker = await markerInfo(dir);
  const proxy = marker?.proxy;
  if (!proxy)
    throw new Error('Kopia ReShade ma marker legacy lub nieznany; nie zostanie usunięta automatycznie.');
  await assertGameStopped(exe, safety);
  const txn = await fs.mkdtemp(path.join(dir, '.reshade-restore-'));
  const moved: { target: string; old: string; existed: boolean }[] = [];
  let keep = false;
  try {
    const files = managedFiles(proxy);
    for (const file of files) {
      const src = path.join(backup, file);
      const saved = await lstatOptional(src);
      const absent = await lstatOptional(src + '.absent');
      const valid = saved
        ? (file === 'reshade-shaders' ? saved.isDirectory() : saved.isFile()) && !absent
        : absent?.isFile() && absent.size === 0;
      if (!valid) throw new Error('Kopia jest niekompletna lub uszkodzona.');
      if (saved) await copyPath(src, path.join(txn, file));
    }
    if (marker.digest && (await fingerprint(txn, files)) !== marker.digest) throw damaged();
    try {
      for (const file of files) {
        const target = path.join(dir, file);
        const old = path.join(txn, file + '.previous');
        const existed = !!(await lstatOptional(target));
        if (existed) await fs.rename(target, old);
        moved.push({ target, old, existed });
        const staged = path.join(txn, file);
        if (await lstatOptional(staged)) await fs.rename(staged, target);
      }
      await fs.rename(backup, path.join(txn, 'backup'));
    } catch (error) {
      for (const { target, old, existed } of moved.reverse()) {
        try {
          await fs.rm(target, { recursive: true, force: true });
          if (existed) await fs.rename(old, target);
        } catch {
          keep = true;
        }
      }
      if (keep)
        throw new Error(`Nie udało się przywrócić wszystkich plików. Zachowano katalog: ${txn}`, {
          cause: error,
        });
      throw error;
    }
  } finally {
    if (!keep) await fs.rm(txn, { recursive: true, force: true });
  }
}

const exists = async (p: string) =>
  fs.access(p).then(
    () => true,
    () => false
  );

async function requireGameExe(gameExe: string): Promise<string> {
  const resolved = path.resolve(gameExe);
  const stat = await fs.stat(resolved).catch(() => null);
  if (!stat?.isFile()) throw new Error('Nie znaleziono pliku EXE gry.');
  return resolved;
}

async function reserveBackup(file: string): Promise<string | null> {
  const stat = await fs.lstat(file).catch(() => null);
  if (!stat) return null;
  if (!stat.isFile() || stat.isSymbolicLink())
    throw new Error('Plik docelowy nie jest zwykłym plikiem; przerwano dla bezpieczeństwa.');
  const backup = `${file}.before-${new Date().toISOString().replace(/[:.]/g, '-')}-${process.pid}`;
  await fs.copyFile(file, backup, 1);
  return backup;
}

function safeName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[^\p{L}\p{N}._ -]/gu, '')
    .replace(/[. ]+$/g, '');
  if (!cleaned || cleaned === '.' || cleaned === '..') throw new Error('Nazwa presetu jest nieprawidłowa.');
  return cleaned;
}

export function getReShadeStatus(gameExe: string): ReShadeStatus {
  const dir = path.dirname(path.resolve(gameExe));
  const backupPath = path.join(dir, '.steam-reshade-backup');
  const presetPath = path.join(dir, 'ReShadePreset.ini');
  const shadersPath = path.join(dir, 'reshade-shaders');
  return { installed: false, presetPath, backupPath, shadersPath };
}

export async function inspectReShade(gameExe: string): Promise<ReShadeStatus> {
  const exe = await requireGameExe(gameExe);
  const status = getReShadeStatus(exe);
  const dir = path.dirname(exe);
  const marker = await markerInfo(dir);
  const managed = marker?.proxy;
  const proxy = managed ?? 'dxgi.dll';
  const dll = (await fs.lstat(path.join(dir, proxy)).catch(() => null))?.isFile();
  const ini = dll && !managed ? await readConfig(dir).catch(() => '') : '';
  return {
    ...status,
    proxy,
    managed: !!managed,
    verifiedFormat: !!marker?.digest,
    installed: !!dll && (!!managed || /ReShade/i.test(ini)),
  };
}

const configBackupName = 'ReShade.ini.before-wgm-config';
const absentConfigBackupName = 'ReShade.ini.before-wgm-config.absent';

function setIniSection(contents: string, section: string, values: Record<string, string>): string {
  const newline = contents.includes('\r\n') ? '\r\n' : '\n';
  const lines = contents.replace(/\r\n/g, '\n').split('\n');
  const heading = '[' + section + ']';
  if (!lines.some((line) => new RegExp('^\\s*\\[' + section + '\\]\\s*$', 'i').test(line)))
    lines.push(heading);
  const start = lines.findIndex((line) => new RegExp('^\\s*\\[' + section + '\\]\\s*$', 'i').test(line));
  let end = lines.findIndex((line, index) => index > start && /^\s*\[[^\]]+\]\s*$/.test(line));
  if (end < 0) end = lines.length;
  for (const [key, value] of Object.entries(values)) {
    const matcher = new RegExp('^\\s*' + key + '\\s*=', 'i');
    const index = lines.findIndex((line, i) => i > start && i < end && matcher.test(line));
    if (index >= 0) lines[index] = key + '=' + value;
    else {
      lines.splice(end, 0, key + '=' + value);
      end++;
    }
  }
  return lines.join(newline);
}

async function readConfig(dir: string): Promise<string> {
  const file = path.join(dir, 'ReShade.ini');
  const stat = await fs.lstat(file).catch((error) => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  if (!stat) return '[GENERAL]\n';
  if (!stat.isFile() || stat.isSymbolicLink())
    throw new Error('ReShade.ini nie jest zwykłym plikiem; przerwano dla bezpieczeństwa.');
  const handle = await fs.open(
    file,
    fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK
  );
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > 1024 * 1024)
      throw new Error('Nieprawidłowy rozmiar pliku ReShade.ini.');
    return await handle.readFile('utf8');
  } finally {
    await handle.close();
  }
}

async function preserveConfig(dir: string): Promise<{ file: string; existed: boolean }> {
  const file = path.join(dir, 'ReShade.ini'),
    backup = path.join(dir, configBackupName);
  const absent = path.join(dir, absentConfigBackupName);
  const current = await fs.lstat(file).catch(() => null);
  if (current && (!current.isFile() || current.isSymbolicLink()))
    throw new Error('ReShade.ini nie jest zwykłym plikiem; przerwano dla bezpieczeństwa.');
  const existingBackup = await fs.lstat(backup).catch(() => null),
    existingAbsent = await fs.lstat(absent).catch(() => null);
  if (existingBackup && (!existingBackup.isFile() || existingBackup.isSymbolicLink()))
    throw new Error('Kopia konfiguracji ReShade nie jest zwykłym plikiem.');
  if (existingAbsent && (!existingAbsent.isFile() || existingAbsent.isSymbolicLink()))
    throw new Error('Znacznik kopii konfiguracji ReShade jest nieprawidłowy.');
  if (existingBackup && existingAbsent) throw new Error('Znaleziono sprzeczne kopie konfiguracji ReShade.');
  if (current) {
    if (!existingBackup && !existingAbsent) await fs.copyFile(file, backup, fsConstantsNoClobber());
  } else {
    if (existingBackup) throw new Error('Kopia konfiguracji ReShade zawiera plik, którego obecnie brakuje.');
    if (!existingAbsent) await fs.writeFile(absent, '', { flag: 'wx' });
  }
  return { file, existed: !!current };
}

async function writeConfigAtomic(file: string, contents: string): Promise<void> {
  const temp = file + '.' + randomUUID() + '.tmp';
  try {
    await fs.writeFile(temp, contents, { flag: 'wx' });
    await fs.rename(temp, file);
  } catch (error) {
    await fs.rm(temp, { force: true });
    throw error;
  }
}

function validateHotkeys(overlay: number, effects: number): void {
  const supported = (key: number) => [35, 36, 45, 46].includes(key) || (key >= 112 && key <= 123);
  if (
    !Number.isInteger(overlay) ||
    !supported(overlay) ||
    !Number.isInteger(effects) ||
    (effects !== 0 && !supported(effects)) ||
    (overlay === effects && effects !== 0)
  )
    throw new Error(
      'Nieprawidłowy klawisz ReShade. Użyj End, Home, Insert, Delete lub F1–F12. Dla efektów wpisz 0, aby wyłączyć skrót.'
    );
}

async function localConfigValues(dir: string): Promise<Record<string, string>> {
  const values: Record<string, string> = {};
  if (await exists(path.join(dir, 'ReShadePreset.ini'))) {
    const stat = await fs.lstat(path.join(dir, 'ReShadePreset.ini'));
    if (!stat.isFile() || stat.isSymbolicLink())
      throw new Error('ReShadePreset.ini nie jest zwykłym plikiem.');
    values.CurrentPresetPath = 'ReShadePreset.ini';
    values.PresetPath = '.\\ReShadePreset.ini';
  }
  if (await exists(path.join(dir, 'reshade-shaders', 'Shaders')))
    values.EffectSearchPaths = '.\\reshade-shaders\\Shaders\\**';
  if (await exists(path.join(dir, 'reshade-shaders', 'Textures')))
    values.TextureSearchPaths = '.\\reshade-shaders\\Textures\\**';
  return values;
}

/** Configure overlay and effect shortcuts plus paths local to the game. */
export async function repairConfig(
  gameExe: string,
  overlay: number,
  effects: number,
  shortcutsOnly = false
): Promise<string> {
  validateHotkeys(overlay, effects);
  const exe = await requireGameExe(gameExe),
    dir = path.dirname(exe),
    config = await readConfig(dir);
  const values = shortcutsOnly ? {} : await localConfigValues(dir),
    saved = await preserveConfig(dir);
  try {
    await writeConfigAtomic(
      saved.file,
      setIniSection(shortcutsOnly ? config : setIniSection(config, 'GENERAL', values), 'INPUT', {
        KeyOverlay: overlay + ',0,0,0',
        KeyEffects: effects + ',0,0,0',
      })
    );
  } catch (error) {
    throw new Error(
      'Nie udało się naprawić ReShade.ini. Kopia ustawień: ' +
        path.join(dir, configBackupName) +
        '. ' +
        String(error),
      { cause: error }
    );
  }
  return saved.file;
}

export async function hasConfigBackup(gameExe: string): Promise<boolean> {
  const exe = await requireGameExe(gameExe),
    dir = path.dirname(exe);
  for (const name of [configBackupName, absentConfigBackupName]) {
    const stat = await fs.lstat(path.join(dir, name)).catch(() => null);
    if (stat?.isFile() && !stat.isSymbolicLink()) return true;
  }
  return false;
}

export async function restoreConfig(gameExe: string): Promise<string> {
  const exe = await requireGameExe(gameExe),
    dir = path.dirname(exe),
    backup = path.join(dir, configBackupName),
    target = path.join(dir, 'ReShade.ini');
  const stat = await fs.lstat(backup).catch(() => null);
  if (stat?.isFile() && !stat.isSymbolicLink()) {
    const temp = target + '.' + randomUUID() + '.restore';
    try {
      await fs.copyFile(backup, temp, fsConstantsNoClobber());
      await fs.rename(temp, target);
    } catch (error) {
      await fs.rm(temp, { force: true });
      throw error;
    }
    await fs.rm(backup);
    return target;
  }
  const absent = path.join(dir, absentConfigBackupName),
    absentStat = await fs.lstat(absent).catch(() => null);
  if (!absentStat?.isFile() || absentStat.isSymbolicLink())
    throw new Error('Nie znaleziono prawidłowej kopii konfiguracji ReShade.');
  await fs.rm(target, { force: true });
  await fs.rm(absent);
  return target;
}

/** Save active game preset into the user's reusable preset library. */
export async function savePreset(
  gameExe: string,
  name: string,
  library = path.join(os.homedir(), '.local/share/firejail-game-manager/presets')
): Promise<string> {
  const exe = await requireGameExe(gameExe);
  const dir = path.dirname(exe);
  const ini = await readConfig(dir).catch(() => {
    throw new Error('Nie znaleziono ReShade.ini dla tej gry.');
  });
  const configured =
    ini.match(/^[ \t]*CurrentPresetPath[ \t]*=[ \t]*(.*)$/im)?.[1]?.trim() ||
    ini.match(/^[ \t]*PresetPath[ \t]*=[ \t]*(.*)$/im)?.[1]?.trim() ||
    'ReShadePreset.ini';
  const source = path.resolve(dir, configured.replace(/\\/g, path.sep)),
    relative = path.relative(dir, source);
  if (path.isAbsolute(relative) || relative === '..' || relative.startsWith('..' + path.sep))
    throw new Error('Aktywny preset wskazuje poza katalog gry.');
  if (path.extname(source).toLowerCase() !== '.ini')
    throw new Error('Aktywny preset ma nieprawidłowy format.');
  const sourceStat = await fs.lstat(source).catch(() => null);
  if (!sourceStat?.isFile() || sourceStat.isSymbolicLink())
    throw new Error('Nie znaleziono aktywnego pliku presetu.');
  if (!(await fs.realpath(source)).startsWith((await fs.realpath(dir)) + path.sep))
    throw new Error('Aktywny preset wskazuje poza katalog gry.');
  await fs.mkdir(library, { recursive: true });
  const destination = path.join(library, `${safeName(name)}.ini`);
  await fs.copyFile(source, destination, fsConstantsNoClobber());
  return destination;
}

// COPYFILE_EXCL avoids silently replacing a saved preset.
function fsConstantsNoClobber(): number {
  return 1;
}

export async function listPresets(
  library = path.join(os.homedir(), '.local/share/firejail-game-manager/presets')
): Promise<string[]> {
  const files = await fs.readdir(library, { withFileTypes: true }).catch(() => []);
  return files.filter((f) => f.isFile() && f.name.toLowerCase().endsWith('.ini')).map((f) => f.name);
}

/** Apply a preset and point ReShade at its local game copy. */
export async function applyPreset(gameExe: string, presetFile: string): Promise<string> {
  const exe = await requireGameExe(gameExe);
  const source = path.resolve(presetFile);
  const sourceStat = await fs.lstat(source).catch(() => null);
  if (!sourceStat?.isFile() || sourceStat.isSymbolicLink() || path.extname(source).toLowerCase() !== '.ini')
    throw new Error('Plik presetu jest niedostępny lub ma nieprawidłowy format.');
  const dir = path.dirname(exe),
    destination = path.join(dir, 'ReShadePreset.ini');
  if (source === destination) return destination;
  const config = path.join(dir, 'ReShade.ini'),
    oldConfig = await readConfig(dir);
  const existingPreset = await fs
    .lstat(destination)
    .catch((error) => (error.code === 'ENOENT' ? null : Promise.reject(error)));
  if (existingPreset && (!existingPreset.isFile() || existingPreset.isSymbolicLink()))
    throw new Error('ReShadePreset.ini nie jest zwykłym plikiem; przerwano dla bezpieczeństwa.');
  const saved = await preserveConfig(dir);
  const presetBackup = existingPreset ? await reserveBackup(destination) : null;
  let replaced = false;
  const presetTemp = destination + '.' + randomUUID() + '.tmp',
    configTemp = config + '.' + randomUUID() + '.tmp';
  try {
    await fs.copyFile(source, presetTemp, fsConstantsNoClobber());
    const values = {
      CurrentPresetPath: 'ReShadePreset.ini',
      PresetPath: '.\\ReShadePreset.ini',
      ...((await exists(path.join(dir, 'reshade-shaders', 'Shaders')))
        ? { EffectSearchPaths: '.\\reshade-shaders\\Shaders\\**' }
        : {}),
      ...((await exists(path.join(dir, 'reshade-shaders', 'Textures')))
        ? { TextureSearchPaths: '.\\reshade-shaders\\Textures\\**' }
        : {}),
    };
    const general = setIniSection(oldConfig, 'GENERAL', values);
    const next = saved.existed
      ? general
      : setIniSection(general, 'INPUT', { KeyOverlay: '46,0,0,0', KeyEffects: '35,0,0,0' });
    await fs.writeFile(configTemp, next, { flag: 'wx' });
    await fs.rename(presetTemp, destination);
    replaced = true;
    await fs.rename(configTemp, config);
  } catch (error) {
    await fs.rm(presetTemp, { force: true });
    await fs.rm(configTemp, { force: true });
    // The INI rename is the last step. On failure the prior INI is untouched.
    if (replaced) {
      if (presetBackup) await fs.copyFile(presetBackup, destination);
      else await fs.rm(destination, { force: true });
    }
    throw error;
  }
  return destination;
}

export async function importPreset(
  source: string,
  name?: string,
  library = path.join(os.homedir(), '.local/share/firejail-game-manager/presets')
): Promise<string> {
  if (path.extname(source).toLowerCase() !== '.ini') throw new Error('Obsługiwane są presety INI.');
  const stat = await fs.stat(source).catch(() => null);
  if (!stat?.isFile()) throw new Error('Nie znaleziono pliku presetu.');
  const destination = path.join(library, `${safeName(name ?? path.basename(source, '.ini'))}.ini`);
  await fs.mkdir(library, { recursive: true });
  await fs.copyFile(source, destination, fsConstantsNoClobber());
  return destination;
}
