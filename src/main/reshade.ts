import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';

/** Local ReShade preset and installation helpers for Electron's main process. */
export type ReShadeStatus = {
  installed: boolean;
  presetPath: string | null;
  backupPath: string | null;
  shadersPath: string | null;
};

const managedFiles = ['dxgi.dll', 'ReShade.ini', 'ReShadePreset.ini', 'reshade-shaders'] as const;

export type ReShadeSafety = { verifyGameStopped: (exe: string) => Promise<boolean> };
async function assertGameStopped(exe: string, safety?: ReShadeSafety): Promise<void> {
  // Linux /proc cmdline does not reliably expose Windows paths launched by Wine,
  // nor processes hidden behind a Firejail mount namespace. Fail closed.
  if (!safety || !(await safety.verifyGameStopped(exe))) throw new Error('Nie można potwierdzić, że gra Wine jest zamknięta. Zamknij ją i ponów operację.');
}

async function copyPath(source: string, destination: string): Promise<void> {
  await fs.cp(source, destination, { recursive: true, dereference: false, errorOnExist: true, force: false });
}

/** Install already extracted, trusted ReShade assets. No download or shell command is run here. */
export async function installReShade(gameExe: string, dllSource: string, shaderSource: string, safety?: ReShadeSafety, defaultPresetPath?: string): Promise<void> {
  const exe = path.resolve(gameExe);
  const dir = path.dirname(exe);
  const backup = path.join(dir, '.steam-reshade-backup');
  if (!(await fs.stat(exe).catch(() => null)) || path.extname(exe).toLowerCase() !== '.exe') throw new Error('Wskazany plik gry .exe nie istnieje.');
  if (!(await exists(dllSource)) || !(await exists(path.join(shaderSource, 'Shaders'))) || !(await exists(path.join(shaderSource, 'Textures')))) throw new Error('Brakuje plików ReShade lub shaderów.');
  if (await exists(backup)) throw new Error('Istnieje kopia ReShade lub kopia legacy; sprawdź jej zawartość przed zmianą.');
  await assertGameStopped(exe, safety);
  const txn = await fs.mkdtemp(path.join(dir, '.reshade-transaction-'));
  const stagedBackup = path.join(txn, 'backup');
  const stagedInstall = path.join(txn, 'install');
  await fs.mkdir(stagedBackup);
  await fs.mkdir(stagedInstall);
  const changed: string[] = [];
  let backupOwned = false;
  try {
    for (const file of managedFiles) {
      const current = path.join(dir, file);
      if (await exists(current)) await copyPath(current, path.join(stagedBackup, file));
      else await fs.writeFile(path.join(stagedBackup, `${file}.absent`), '');
    }
    await fs.copyFile(dllSource, path.join(stagedInstall, 'dxgi.dll'));
    await fs.cp(shaderSource, path.join(stagedInstall, 'reshade-shaders'), { recursive: true });
    if (!(await exists(path.join(dir, 'ReShade.ini')))) await fs.writeFile(path.join(stagedInstall, 'ReShade.ini'), '[GENERAL]\nCurrentPresetPath=ReShadePreset.ini\nEffectSearchPaths=.\\reshade-shaders\\Shaders\\**\nPresetPath=.\\ReShadePreset.ini\nTextureSearchPaths=.\\reshade-shaders\\Textures\\**\n\n[INPUT]\nKeyEffects=35,0,0,0\nKeyOverlay=46,0,0,0\n');
    if (defaultPresetPath && !(await exists(path.join(dir, 'ReShadePreset.ini')))) {
      const presetStat = await fs.stat(defaultPresetPath).catch(() => null);
      if (!presetStat?.isFile() || path.extname(defaultPresetPath).toLowerCase() !== '.ini') throw new Error('Domyślny preset musi być istniejącym plikiem INI.');
      await fs.copyFile(defaultPresetPath, path.join(stagedInstall, 'ReShadePreset.ini'));
    }
    await fs.writeFile(path.join(stagedBackup, 'installed'), 'firejail-game-manager\n');
    // Both complete staged trees exist before touching game files.
    // Reserve the destination with exclusive mkdir so a concurrently created
    // legacy/user backup can never be replaced by rename().
    await fs.mkdir(backup);
    backupOwned = true;
    for (const entry of await fs.readdir(stagedBackup)) await copyPath(path.join(stagedBackup, entry), path.join(backup, entry));
    for (const file of ['dxgi.dll', 'reshade-shaders', ...(await exists(path.join(stagedInstall, 'ReShade.ini')) ? ['ReShade.ini'] : []), ...(await exists(path.join(stagedInstall, 'ReShadePreset.ini')) ? ['ReShadePreset.ini'] : [])]) {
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
      if (backupOwned && await exists(path.join(backup, file))) {
        try { await copyPath(path.join(backup, file), target); }
        catch { rollbackFailed = true; }
      }
    }
    // Never delete a backup we did not create. Keep our complete backup if any
    // restoration failed so the user can recover files manually.
    if (backupOwned && !rollbackFailed) await fs.rm(backup, { recursive: true, force: true }).catch(() => {});
    if (rollbackFailed) throw new Error(`Instalacja nie powiodła się, a pełna kopia zapasowa została zachowana w ${backup}. Przywrócenie wymaga ręcznej interwencji.`);
    throw error;
  } finally { await fs.rm(txn, { recursive: true, force: true }); }
}

/** Remove our ReShade files and restore the exact pre-install state from backup. */
export async function removeReShade(gameExe: string, safety?: ReShadeSafety): Promise<void> {
  const exe = path.resolve(gameExe);
  const dir = path.dirname(exe);
  const backup = path.join(dir, '.steam-reshade-backup');
  const marker = await fs.readFile(path.join(backup, 'installed'), 'utf8').catch(() => '');
  if (marker !== 'firejail-game-manager\n') throw new Error('Kopia ReShade ma marker legacy lub nieznany; nie zostanie usunięta automatycznie.');
  await assertGameStopped(exe, safety);
  for (const file of managedFiles) {
    const target = path.join(dir, file);
    await fs.rm(target, { recursive: true, force: true });
    const saved = path.join(backup, file);
    if (await exists(saved)) await copyPath(saved, target);
  }
  await fs.rm(backup, { recursive: true, force: true });
}

const exists = async (p: string) => fs.access(p).then(() => true, () => false);

async function requireGameExe(gameExe: string): Promise<string> {
  const resolved = path.resolve(gameExe);
  const stat = await fs.stat(resolved).catch(() => null);
  if (!stat?.isFile()) throw new Error('Nie znaleziono pliku EXE gry.');
  return resolved;
}

async function reserveBackup(file: string): Promise<string | null> {
  const stat = await fs.lstat(file).catch(() => null);
  if (!stat) return null;
  if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('Plik docelowy nie jest zwykłym plikiem; przerwano dla bezpieczeństwa.');
  const backup = `${file}.before-${new Date().toISOString().replace(/[:.]/g, '-')}-${process.pid}`;
  await fs.copyFile(file, backup, 1);
  return backup;
}

function safeName(name: string): string {
  const cleaned = name.trim().replace(/[^\p{L}\p{N}._ -]/gu, '').replace(/[. ]+$/g, '');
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
  const marker = await exists(path.join(status.backupPath!, 'installed'));
  const dll = await exists(path.join(path.dirname(gameExe), 'dxgi.dll'));
  const ini = await fs.readFile(path.join(path.dirname(gameExe), 'ReShade.ini'), 'utf8').catch(() => '');
  return { ...status, installed: marker && dll || (dll && /ReShade/i.test(ini)) };
}

const configBackupName = 'ReShade.ini.before-wgm-config';
const absentConfigBackupName = 'ReShade.ini.before-wgm-config.absent';

function setIniSection(contents: string, section: string, values: Record<string,string>): string {
  const newline = contents.includes('\r\n') ? '\r\n' : '\n';
  const lines = contents.replace(/\r\n/g,'\n').split('\n');
  const heading='['+section+']';
  if (!lines.some(line=>new RegExp('^\\s*\\['+section+'\\]\\s*$','i').test(line))) lines.push(heading);
  const start=lines.findIndex(line=>new RegExp('^\\s*\\['+section+'\\]\\s*$','i').test(line));
  let end=lines.findIndex((line,index)=>index>start && /^\s*\[[^\]]+\]\s*$/.test(line));
  if(end<0) end=lines.length;
  for(const [key,value] of Object.entries(values)) {
    const matcher=new RegExp('^\\s*'+key+'\\s*=','i');
    const index=lines.findIndex((line,i)=>i>start&&i<end&&matcher.test(line));
    if(index>=0) lines[index]=key+'='+value;
    else {lines.splice(end,0,key+'='+value);end++;}
  }
  return lines.join(newline);
}

async function readConfig(dir:string):Promise<string> {
  const file=path.join(dir,'ReShade.ini');
  const stat=await fs.lstat(file).catch(error=>{if(error.code==='ENOENT')return null;throw error;});
  if(!stat)return '[GENERAL]\n';
  if(!stat.isFile()||stat.isSymbolicLink()) throw new Error('ReShade.ini nie jest zwykłym plikiem; przerwano dla bezpieczeństwa.');
  return fs.readFile(file,'utf8');
}

async function preserveConfig(dir:string):Promise<{file:string;existed:boolean}> {
  const file=path.join(dir,'ReShade.ini'),backup=path.join(dir,configBackupName);
  const absent=path.join(dir,absentConfigBackupName);
  const current=await fs.lstat(file).catch(()=>null);
  if(current&&(!current.isFile()||current.isSymbolicLink())) throw new Error('ReShade.ini nie jest zwykłym plikiem; przerwano dla bezpieczeństwa.');
  const existingBackup=await fs.lstat(backup).catch(()=>null),existingAbsent=await fs.lstat(absent).catch(()=>null);
  if(existingBackup&&(!existingBackup.isFile()||existingBackup.isSymbolicLink())) throw new Error('Kopia konfiguracji ReShade nie jest zwykłym plikiem.');
  if(existingAbsent&&(!existingAbsent.isFile()||existingAbsent.isSymbolicLink())) throw new Error('Znacznik kopii konfiguracji ReShade jest nieprawidłowy.');
  if(existingBackup&&existingAbsent) throw new Error('Znaleziono sprzeczne kopie konfiguracji ReShade.');
  if(current) {
    if(!existingBackup&&!existingAbsent) await fs.copyFile(file,backup,fsConstantsNoClobber());
  } else {
    if(existingBackup) throw new Error('Kopia konfiguracji ReShade zawiera plik, którego obecnie brakuje.');
    if(!existingAbsent) await fs.writeFile(absent,'',{flag:'wx'});
  }
  return {file,existed:!!current};
}

async function writeConfigAtomic(file:string,contents:string):Promise<void> {
  const temp=file+'.'+randomUUID()+'.tmp';
  try {await fs.writeFile(temp,contents,{flag:'wx'});await fs.rename(temp,file);}
  catch(error){await fs.rm(temp,{force:true});throw error;}
}

function validateHotkeys(overlay:number,effects:number):void {
  const supported=(key:number)=>[35,36,45,46].includes(key)||(key>=112&&key<=123);
  if(!Number.isInteger(overlay)||!supported(overlay)||!Number.isInteger(effects)||(effects!==0&&!supported(effects))||(overlay===effects&&effects!==0))
    throw new Error('Nieprawidłowy klawisz ReShade. Użyj End, Home, Insert, Delete lub F1–F12. Dla efektów wpisz 0, aby wyłączyć skrót.');
}

async function localConfigValues(dir:string):Promise<Record<string,string>> {
  const values:Record<string,string>={};
  if(await exists(path.join(dir,'ReShadePreset.ini'))) {
    const stat=await fs.lstat(path.join(dir,'ReShadePreset.ini'));
    if(!stat.isFile()||stat.isSymbolicLink()) throw new Error('ReShadePreset.ini nie jest zwykłym plikiem.');
    values.CurrentPresetPath='ReShadePreset.ini'; values.PresetPath='.\\ReShadePreset.ini';
  }
  if(await exists(path.join(dir,'reshade-shaders','Shaders'))) values.EffectSearchPaths='.\\reshade-shaders\\Shaders\\**';
  if(await exists(path.join(dir,'reshade-shaders','Textures'))) values.TextureSearchPaths='.\\reshade-shaders\\Textures\\**';
  return values;
}

/** Configure overlay and effect shortcuts plus paths local to the game. */
export async function repairConfig(gameExe:string,overlay:number,effects:number,shortcutsOnly=false):Promise<string> {
  validateHotkeys(overlay,effects);
  const exe=await requireGameExe(gameExe),dir=path.dirname(exe),config=await readConfig(dir);
  const values=shortcutsOnly?{}:await localConfigValues(dir),saved=await preserveConfig(dir);
  try {await writeConfigAtomic(saved.file,setIniSection(shortcutsOnly?config:setIniSection(config,'GENERAL',values), 'INPUT',{KeyOverlay:overlay+',0,0,0',KeyEffects:effects+',0,0,0'}));}
  catch(error){throw new Error('Nie udało się naprawić ReShade.ini. Kopia ustawień: '+path.join(dir,configBackupName)+'. '+String(error));}
  return saved.file;
}

export async function hasConfigBackup(gameExe:string):Promise<boolean> {
  const exe=await requireGameExe(gameExe),dir=path.dirname(exe);
  for(const name of [configBackupName,absentConfigBackupName]) {
    const stat=await fs.lstat(path.join(dir,name)).catch(()=>null);
    if(stat?.isFile()&&!stat.isSymbolicLink()) return true;
  }
  return false;
}

export async function restoreConfig(gameExe:string):Promise<string> {
  const exe=await requireGameExe(gameExe),dir=path.dirname(exe),backup=path.join(dir,configBackupName),target=path.join(dir,'ReShade.ini');
  const stat=await fs.lstat(backup).catch(()=>null);
  if(stat?.isFile()&&!stat.isSymbolicLink()) {
    const temp=target+'.'+randomUUID()+'.restore';
    try {await fs.copyFile(backup,temp,fsConstantsNoClobber());await fs.rename(temp,target);}
    catch(error){await fs.rm(temp,{force:true});throw error;}
    await fs.rm(backup);return target;
  }
  const absent=path.join(dir,absentConfigBackupName),absentStat=await fs.lstat(absent).catch(()=>null);
  if(!absentStat?.isFile()||absentStat.isSymbolicLink()) throw new Error('Nie znaleziono prawidłowej kopii konfiguracji ReShade.');
  await fs.rm(target,{force:true});await fs.rm(absent);return target;
}

/** Save active game preset into the user's reusable preset library. */
export async function savePreset(gameExe: string, name: string, library = path.join(os.homedir(), '.local/share/firejail-game-manager/presets')): Promise<string> {
  const exe = await requireGameExe(gameExe);
  const dir=path.dirname(exe);
  const ini=await readConfig(dir).catch(()=>{throw new Error('Nie znaleziono ReShade.ini dla tej gry.');});
  const configured=ini.match(/^[ \t]*CurrentPresetPath[ \t]*=[ \t]*(.*)$/im)?.[1]?.trim()
    ||ini.match(/^[ \t]*PresetPath[ \t]*=[ \t]*(.*)$/im)?.[1]?.trim()||'ReShadePreset.ini';
  const source=path.resolve(dir,configured.replace(/\\/g,path.sep)),relative=path.relative(dir,source);
  if(path.isAbsolute(relative)||relative==='..'||relative.startsWith('..'+path.sep)) throw new Error('Aktywny preset wskazuje poza katalog gry.');
  if(path.extname(source).toLowerCase()!=='.ini') throw new Error('Aktywny preset ma nieprawidłowy format.');
  const sourceStat=await fs.lstat(source).catch(()=>null);
  if(!sourceStat?.isFile()||sourceStat.isSymbolicLink()) throw new Error('Nie znaleziono aktywnego pliku presetu.');
  if(!(await fs.realpath(source)).startsWith(await fs.realpath(dir)+path.sep)) throw new Error('Aktywny preset wskazuje poza katalog gry.');
  await fs.mkdir(library, { recursive: true });
  const destination = path.join(library, `${safeName(name)}.ini`);
  await fs.copyFile(source, destination, fsConstantsNoClobber());
  return destination;
}

// COPYFILE_EXCL avoids silently replacing a saved preset.
function fsConstantsNoClobber(): number { return 1; }

export async function listPresets(library = path.join(os.homedir(), '.local/share/firejail-game-manager/presets')): Promise<string[]> {
  const files = await fs.readdir(library, { withFileTypes: true }).catch(() => []);
  return files.filter(f => f.isFile() && f.name.toLowerCase().endsWith('.ini')).map(f => f.name);
}

/** Apply a preset and point ReShade at its local game copy. */
export async function applyPreset(gameExe: string, presetFile: string): Promise<string> {
  const exe = await requireGameExe(gameExe);
  const source = path.resolve(presetFile);
  const sourceStat=await fs.lstat(source).catch(()=>null);
  if(!sourceStat?.isFile()||sourceStat.isSymbolicLink()||path.extname(source).toLowerCase()!=='.ini') throw new Error('Plik presetu jest niedostępny lub ma nieprawidłowy format.');
  const dir=path.dirname(exe),destination=path.join(dir,'ReShadePreset.ini');
  if(source===destination) return destination;
  const config=path.join(dir,'ReShade.ini'),oldConfig=await readConfig(dir);
  const existingPreset=await fs.lstat(destination).catch(error=>error.code==='ENOENT'?null:Promise.reject(error));
  if(existingPreset&&(!existingPreset.isFile()||existingPreset.isSymbolicLink())) throw new Error('ReShadePreset.ini nie jest zwykłym plikiem; przerwano dla bezpieczeństwa.');
  const saved=await preserveConfig(dir);
  const presetBackup=existingPreset?await reserveBackup(destination):null;
  let replaced=false;
  const presetTemp=destination+'.'+randomUUID()+'.tmp',configTemp=config+'.'+randomUUID()+'.tmp';
  try {
    await fs.copyFile(source,presetTemp,fsConstantsNoClobber());
    const values={CurrentPresetPath:'ReShadePreset.ini',PresetPath:'.\\ReShadePreset.ini',...(await exists(path.join(dir,'reshade-shaders','Shaders'))?{EffectSearchPaths:'.\\reshade-shaders\\Shaders\\**'}:{}),...(await exists(path.join(dir,'reshade-shaders','Textures'))?{TextureSearchPaths:'.\\reshade-shaders\\Textures\\**'}:{})};
    const general=setIniSection(oldConfig,'GENERAL',values);
    const next=saved.existed?general:setIniSection(general,'INPUT',{KeyOverlay:'46,0,0,0',KeyEffects:'35,0,0,0'});
    await fs.writeFile(configTemp,next,{flag:'wx'});
    await fs.rename(presetTemp,destination);
    replaced=true;
    await fs.rename(configTemp,config);
  } catch(error) {
    await fs.rm(presetTemp,{force:true});await fs.rm(configTemp,{force:true});
    // The INI rename is the last step. On failure the prior INI is untouched.
    if(replaced) {
      if(presetBackup) await fs.copyFile(presetBackup,destination);
      else await fs.rm(destination,{force:true});
    }
    throw error;
  }
  return destination;
}

export async function importPreset(source: string, name?: string, library = path.join(os.homedir(), '.local/share/firejail-game-manager/presets')): Promise<string> {
  if (path.extname(source).toLowerCase() !== '.ini') throw new Error('Obsługiwane są presety INI.');
  const stat = await fs.stat(source).catch(() => null);
  if (!stat?.isFile()) throw new Error('Nie znaleziono pliku presetu.');
  const destination = path.join(library, `${safeName(name ?? path.basename(source, '.ini'))}.ini`);
  await fs.mkdir(library, { recursive: true });
  await fs.copyFile(source, destination, fsConstantsNoClobber());
  return destination;
}
