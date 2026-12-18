const { app, BrowserWindow, ipcMain, dialog, shell, Menu } = require('electron');
app.setDesktopName('wine-game-manager.desktop');
const fs = require('node:fs/promises');
const path = require('node:path');
const {gameBinary,recommendedExe}=require('./unreal-exe.cjs');
const { spawn } = require('node:child_process');
const { randomUUID, createHash } = require('node:crypto');
const { withProfileBackup } = require('./profile-backup.cjs');
const { validateTrashTargets } = require('./safety.cjs');
const diagnosis=require('./launch-diagnosis.cjs');
const { findScriptLog, readTail, earlyLaunchFailure } = require('./diagnostics.cjs');
const { isTrackingReliable, watchProcessGroup } = require('./process-tracker.cjs');
const { spawnWithHandlers } = require('./launch-process.cjs');
const { elapsedSeconds, addPlaytime, setPlaytime } = require('./playtime.cjs');

let steamMetadata;
async function getSteamMetadata() {
  if (!steamMetadata) steamMetadata = import('../src/metadata.ts');
  return steamMetadata;
}

const DATA_FILE = () => path.join(app.getPath('userData'), 'library.json');
const MENU_FILE = path.join(app.getPath('home'), '.local/bin/gry-wine-menu');
const running = new Map();
const modStore=require('./mods.cjs').storeFor(app.getPath('userData'),app.getPath('home'));
const launchRoots=new Map();
const sessions=require('./active-session.cjs');
const launchLog=id=>path.join(app.getPath('userData'),'logs',createHash('sha256').update(id).digest('hex')+'.log');
const wizardSessions = require('./wizard-sessions.cjs').createWizardSessions(path.join(app.getPath('userData'), 'wizard-installations.json'));
let uiLanguage = 'pl';
ipcMain.on('ui:set-language', (_event, language) => {if(language === 'pl' || language === 'en') uiLanguage=language;});
const uiText=(pl,en)=>uiLanguage==='en'?en:pl;
let libraryQueue = Promise.resolve();
function serializeLibrary(task) {
  const result = libraryQueue.then(task);
  libraryQueue = result.then(() => undefined, () => undefined);
  return result;
}
const playtime = require('./session-commit.cjs').createSessionCommit(
  entry => serializeLibrary(() => addPlaytime({file:DATA_FILE(), ...entry}))
);
function revisionOf(data) { return createHash('sha256').update(JSON.stringify(data.games)).digest('hex'); }

function trackSession(gameId,session){
  // Begin immediately: Firejail/Wine launchers often wait for the game and
  // then exit as soon as the game closes, leaving no later point at which to
  // discover the process group.
  if (Number.isSafeInteger(session.pid)) session.stopWatch = watchProcessGroup({pgid: session.pid, graceMs: 5000, intervalMs: 1000, onEnd: ({reason, endedAt, trackingReliable, sawDescendant, error}) => {
    if (running.get(gameId) !== session) return;
    const reliable = isTrackingReliable({trackingReliable, exitCode: session.exitCode, exitSignal: session.exitSignal, sawDescendant});
    if (reason === 'process-check-failed') console.error('Unable to inspect game processes:', error);
    finishSession(gameId, null, { endedAt, trackingReliable: reliable, reason }).catch(error => console.error('Cannot save playtime:', error));
  }});
}

ipcMain.handle('library:last-launches',async()=>{
  const {games}=await readLibrary();
  const {lastLaunch}=require('./playtime.cjs');
  return Object.fromEntries(await Promise.all(games.map(async game=>
    [game.id,await lastLaunch(game,launchLog(game.id),running.get(game.id))])));
});

ipcMain.handle('game:running',event=>{
  for(const session of running.values())session.sender=event.sender;
  return [...running.keys()];
});

async function finishSession(gameId, sender = null, { endedAt = Date.now(), trackingReliable = true, reason = 'unknown' } = {}) {
  const session = running.get(gameId);
  if (!session || session.finished) return { recorded: false };
  session.finished = true;
  session.stopWatch?.();
  const seconds = elapsedSeconds(session.startedAt, endedAt);
  // A late rename of the live marker must not overwrite the completed one.
  await session.persisting;
  await diagnosis.recordExit(session,seconds).catch(error=>console.warn(error.message));
  if(session.modEntry&&/^bwrap: /im.test(await readTail(session.logFile).catch(()=>''))){
    trackingReliable=false;
    reason='overlay';
    const target=sender||session.sender;
    if(target&&!target.isDestroyed())target.send('game:launch-error',{id:gameId,message:uiText('Błąd Bubblewrap. Sprawdź diagnostykę lub wybierz „Graj bez modów”.','Bubblewrap failed. Check diagnostics or choose Play without mods.')});
  }
  if(session.modEntry && reason!=='process-check-failed')
    await modStore.finish(gameId,session.modEntry).catch(error=>console.warn('Mods:',error.message));
  launchRoots.delete(gameId);
  if (session.protonLog && seconds<=15 && reason==='process-group-exited') {
    const failure=earlyLaunchFailure(await readTail(session.protonLog).catch(()=>''),seconds);
    if (failure) { trackingReliable=false; reason=failure; }
  }
  let result;
  try {
    if (!trackingReliable || seconds < 2) {
      await sessions.clear(session.logFile).catch(error=>console.warn(error.message));
      result = {id:gameId, recorded:false, seconds:0, totalSeconds:null, trackingReliable:false, reason};
    } else {
      result = await playtime.finish(gameId, session, seconds);
    }
  } finally {
    running.delete(gameId);
  }
  const target = sender || session.sender;
  if (target && !target.isDestroyed()) target.send('game:playtime-ended', result);
  return result;
}

async function readLibrary() {
  try {
    const data = JSON.parse(await fs.readFile(DATA_FILE(), 'utf8'));
    if (!data || data.version !== 1 || !Array.isArray(data.games)) throw new Error('Nieprawidłowy format biblioteki gier. Plik pozostawiono bez zmian.');
    return { ...data, revision: revisionOf(data) };
  } catch (e) {
    if (e.code === 'ENOENT') { const empty = { version: 1, games: [] }; return { ...empty, revision: revisionOf(empty) }; }
    throw new Error(`Nie można odczytać biblioteki gier; plik nie został zmieniony: ${e.message}`);
  }
}
async function writeLibraryUnlocked(data, expectedRevision) {
  if (!data || !Array.isArray(data.games) || data.games.length > 2000) throw new Error('Nieprawidłowa biblioteka gier.');
  const current = await readLibrary();
  if (typeof expectedRevision !== 'string' || expectedRevision !== current.revision) throw new Error('Biblioteka została zmieniona. Odśwież widok przed zapisem.');
  const ids = new Set();
  for (const game of data.games) {
    if (!game || typeof game.id !== 'string' || !game.id || game.id.length > 200 || ids.has(game.id) || typeof game.name !== 'string' || !game.name.trim() || game.name.length > 300) throw new Error('Nieprawidłowy lub powtórzony wpis gry.');
    ids.add(game.id);
    if (game.launchScript != null && (typeof game.launchScript !== 'string' || !path.isAbsolute(game.launchScript))) throw new Error('Nieprawidłowa ścieżka skryptu.');
    for (const field of ['executable', 'workingDir', 'winePrefix', 'installDir', 'wineBinary', 'protonPath', 'protonCompatDataPath']) if (game[field] != null && (typeof game[field] !== 'string' || game[field].includes('\0'))) throw new Error(`Nieprawidłowe pole ${field}.`);
    if (game.args != null && (!Array.isArray(game.args) || game.args.some(arg => typeof arg !== 'string' || arg.includes('\0')))) throw new Error('Nieprawidłowe argumenty gry.');
  }
  const existingById = new Map(current.games.map(game => [game.id, game]));
  const mergedGames = data.games.map(game => {
    const previous = existingById.get(game.id);
    return previous ? { ...withProfileBackup(previous,game), playSessions:previous.playSessions, lastLaunchedAt:previous.lastLaunchedAt, playtimeSeconds: previous.playtimeSeconds || 0 } : game;
  });
  const file = DATA_FILE(); await fs.mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(temp, JSON.stringify({ version: 1, games: mergedGames }, null, 2), { mode: 0o600, flush: true });
  await fs.rename(temp, file);
}
function parseLegacyMenu(text) {
  const rows = [...text.matchAll(/"([^"]+)"\)\s*exec\s+"\$HOME\/(\.local\/bin\/[^"]+)"/g)];
  const seenScripts = new Set();
  return rows.flatMap(([, name, script]) => {
    const launchScript = path.join(app.getPath('home'), script);
    if (seenScripts.has(launchScript)) return [];
    seenScripts.add(launchScript);
    return [{ id: `legacy-${randomUUID()}`, name, launchScript, source: 'legacy', playtimeSeconds: 0 }];
  });
}

const policy=require('./integrations.cjs').integrations(app.getPath('userData'),globalThis.fetch,400,require('../package.json').libraryIntegrations === false);
ipcMain.handle('privacy:get',()=>({...policy.get(),root:require('./wizard-runtime.cjs').defaultRoot}));
ipcMain.handle('privacy:save',async (_event,prefs)=>{
  const result=policy.save(prefs);
  if(!result.hltb && steamMetadata) (await steamMetadata).resetMetadataSession();
  return result;
});
ipcMain.handle('privacy:clear',()=>policy.clear());
require('./image-cache-ipc.cjs').registerImageCacheIpc(ipcMain,policy);
const { registerReshadeIpc } = require('./reshade-ipc.cjs');
const {graphicsGate,applyGraphicsEnvironment,registerGraphics}=require('./graphics.cjs');
const gate=graphicsGate();
async function verifyGameStopped() {
  if (running.size) return false;
  try { await require('./reshade-process-guard.cjs').assertNoWineActivity(); return running.size === 0; } catch { return false; }
}
require('./runtime-manager.cjs').registerRuntimes({app,ipcMain,dialog,shell,gate,uiText,verifyGameStopped});
require('./mod-ipc.cjs').registerMods({ipcMain,dialog,shell,gate,store:modStore,readLibrary,verifyGameStopped,uiText});
registerReshadeIpc(ipcMain, {
  presetLibrary: path.join(app.getPath('userData'), 'presets'),
  verifyGameStopped, guardWrite:gate.write
});
registerGraphics(ipcMain,{readLibrary,verifyGameStopped,gate,presetLibrary:path.join(app.getPath('userData'),'presets')});
async function sourceReShade(game) {
  let exe=game.executable;
  if(!exe && game.launchScript){
    const scriptsDir=await fs.realpath(path.join(app.getPath('home'),'.local/bin'));
    const script=await fs.realpath(game.launchScript);
    if(!script.startsWith(scriptsDir+path.sep)||(await fs.stat(script)).size>256000)return null;
    exe=require('./script-profile.cjs').inspectLaunchScript(await fs.readFile(script,'utf8')).executablePathHint;
  }
  if(!exe)return null;
  exe=await gameBinary(exe);
  const api=await import('../src/main/reshade.ts');
  if(!(await api.inspectReShade(exe)).installed)return null;
  const dir=path.dirname(exe), ini=await fs.readFile(path.join(dir,'ReShade.ini'),'utf8');
  const match=ini.match(/^\s*CurrentPresetPath\s*=\s*(.*?)\s*$/im);
  const presetName=(match?.[1]||'ReShadePreset.ini').replace(/^\.\\/,'');
  if(!presetName||presetName.includes('/')||presetName.includes('\\')||path.extname(presetName).toLowerCase()!=='.ini')return null;
  const preset=path.join(dir,presetName), dll=path.join(dir,'dxgi.dll'), shaders=path.join(dir,'reshade-shaders');
  for(const file of [preset,dll,path.join(shaders,'Shaders'),path.join(shaders,'Textures')])await fs.access(file);
  return {preset,dll,shaders};
}
ipcMain.handle('reshade:source-games', async (_event, targetId) => {
  const library=await readLibrary(), results=[];
  for(const game of library.games){if(game.id===targetId)continue;try{if(await sourceReShade(game))results.push({id:game.id,name:game.name})}catch{}}
  return results;
});
ipcMain.handle('reshade:copy-from-game', gate.write(async (_event, targetId, sourceId) => serializeLibrary(async () => {
  const library=await readLibrary(), target=library.games.find(game=>game.id===targetId), source=library.games.find(game=>game.id===sourceId);
  if(!target||!source||target.id===source.id||!target.executable||target.launchScript)throw new Error('Automatyczna instalacja wymaga gry uruchamianej bezpośrednio przez Wine i innej gry źródłowej.');
  const assets=await sourceReShade(source);if(!assets)throw new Error('Nie znaleziono kompletnej instalacji ReShade i aktywnego presetu w grze źródłowej.');
  const verifyGameStopped=async()=>{if(running.size)return false;try{await require('./reshade-process-guard.cjs').assertNoWineActivity();return running.size===0}catch{return false}};
  const api=await import('../src/main/reshade.ts');
  const targetExe=await gameBinary(target.executable);
  if((await api.inspectReShade(targetExe)).installed)throw new Error('ReShade jest już wykryty w tej grze.');
  for(const name of ['ReShade.ini','ReShadePreset.ini'])if(await fs.access(path.join(path.dirname(targetExe),name)).then(()=>true).catch(()=>false))throw new Error(`Istnieje już ${name}. Użyj instalacji ręcznej, aby zachować obecną konfigurację.`);
  await api.installReShade(targetExe,assets.dll,assets.shaders,{verifyGameStopped},assets.preset);
  return {source:source.name};
})));
ipcMain.handle('reshade:choose-file', async (_event, kind) => {
  if (!['preset', 'dll', 'shaders'].includes(kind)) throw new Error('Nieprawidłowy rodzaj pliku.');
  const options = kind === 'shaders' ? {properties:['openDirectory']} : {properties:['openFile'], filters: kind === 'dll' ? [{name:uiText('Biblioteka DLL','DLL library'),extensions:['dll']}] : [{name:'Preset INI',extensions:['ini']}]};
  const result = await dialog.showOpenDialog(options);
  return result.canceled ? null : result.filePaths[0] ?? null;
});
ipcMain.handle('game:choose-executable', async () => {
  const result = await dialog.showOpenDialog({title:uiText('Wybierz plik EXE gry','Choose game EXE'), properties:['openFile'], filters:[{name:uiText('Program Windows','Windows program'),extensions:['exe']}]});
  return result.canceled ? null : result.filePaths[0] ?? null;
});
ipcMain.handle('wizard:detect-runtimes', () => require('./wizard-runtime.cjs').discoverRuntimes({home:app.getPath('home')}));
ipcMain.handle('wizard:choose-directory', async () => {
  const result = await dialog.showOpenDialog({title:uiText('Wybierz miejsce dla nowej gry','Choose a location for the new game'), properties:['openDirectory']});
  return result.canceled ? null : result.filePaths[0] ?? null;
});
async function hasOriginalDirectory(dir) {
  try {
    return (await fs.realpath(dir)) === dir && (await fs.stat(dir)).isDirectory();
  } catch { return false; }
}

async function checkInstallation(session, runtimes) {
  if (!await hasOriginalDirectory(session.gameDir)) {
    throw new Error('Katalog gry jest niedostępny. Podłącz właściwy dysk i spróbuj ponownie.');
  }
  const proton = session.runtimeKind === 'proton';
  const prefix = proton ? session.protonCompatDataPath : session.winePrefix;
  if (prefix !== path.join(session.gameDir, proton ? 'proton-prefix' : 'prefix') || !await hasOriginalDirectory(prefix)) {
    throw new Error('Środowisko instalacji nie zostało w pełni przygotowane. Sprawdź log lub porzuć tę sesję.');
  }
  const binary = proton ? session.protonPath : session.wineBinary;
  if (!runtimes.some(runtime=>runtime.kind===session.runtimeKind && runtime.path===binary)) {
    throw new Error('Brak środowiska użytego podczas instalacji. Przywróć je i odśwież listę.');
  }
}

async function installationLog(session) {
  if (!await hasOriginalDirectory(session.gameDir)) return;
  const names = await fs.readdir(session.gameDir).catch(()=>[]);
  const candidates = [session.logFile, ...names.map(name=>path.join(session.gameDir,name))];
  // A crash can leave the prefix log in the session while the installer log is already on disk.
  if (session.stage === 'interrupted') {
    const installer = file => Number(typeof file === 'string' && path.basename(file).startsWith('.'+session.runtimeKind+'-installer-'));
    candidates.sort((a,b)=>installer(b)-installer(a));
  }
  for (const file of candidates) {
    if (typeof file !== 'string' || path.dirname(file)!==session.gameDir ||
        !/^\.(wine|proton)-(prefix|installer)-[a-z0-9-]+\.log$/i.test(path.basename(file))) continue;
    const stat = await fs.lstat(file).catch(()=>null);
    if (stat?.isFile() && !(stat.mode & 0o111)) return file;
  }
}

ipcMain.handle('wizard:list-installations', async () => {
  const sessions = (await wizardSessions.list()).filter(session=>session.stage!=='saved');
  if (!sessions.length) return [];
  // Keep recovery and logs available even if the library is unreadable. Finish always rechecks it.
  const committed = new Set(await readLibrary().then(data=>data.games.map(game=>game.installerContextId)).catch(()=>[]));
  const runtimes = await require('./wizard-runtime.cjs').discoverRuntimes({home:app.getPath('home'),includeLegacy:true});
  const results = [];
  for (const session of sessions) {
    if (committed.has(session.contextId)) continue;
    const {contextId,name,gameDir,stage,error} = session;
    const item = {contextId,name,gameDir,stage,error,logFile:await installationLog(session),executableCandidates:[]};
    if (stage !== 'running') {
      try {
        await checkInstallation(session,runtimes);
        item.executableCandidates = await require('./wizard-installer.cjs').findExecutableCandidates(gameDir);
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
  if (typeof contextId !== 'string' || contextId.length > 200) throw new Error('Nieprawidłowa sesja instalacji.');
  return serializeLibrary(async () => {
    const session = await wizardSessions.get(contextId);
    if (!session) return {discarded:false};
    if (session.stage === 'running') throw new Error('Nie można porzucić instalacji, która jest aktualnie uruchomiona.');
    await wizardSessions.remove(contextId);
    return {discarded:true};
  });
});
ipcMain.handle('wizard:open-install-log', async (_event, contextId) => {
  if (typeof contextId !== 'string' || contextId.length > 200) throw new Error('Nieprawidłowa sesja instalacji.');
  const session = await wizardSessions.get(contextId);
  if (!session) throw new Error('Nie znaleziono sesji instalacji.');
  const validLog = await installationLog(session);
  if (!validLog) throw new Error('Nie znaleziono logu tej instalacji.');
  const openError = await shell.openPath(validLog);
  if (openError) throw new Error(`Nie można otworzyć logu: ${openError}`);
  return {opened:true};
});
const installerStops = new Map();
ipcMain.handle('wizard:stop-installer', event => {
  const controller = installerStops.get(event.sender);
  if (!controller) return false;
  controller.abort();
  return true;
});

ipcMain.handle('wizard:prepare-installer', gate.launch(async (event, request) => {
  if (!request || request.mode !== 'installer' || typeof request.name !== 'string' || !request.name.trim() || request.name.length > 300 || typeof request.network !== 'boolean') throw new Error('Nieprawidłowe ustawienia kreatora.');
  const {installDir, sourcePath, runtimeId, winePrefix} = request;
  const runtimeKind = require('./wizard-contract.cjs').validateWizardRuntimePaths(request);
  if (path.extname(sourcePath).toLowerCase() !== '.exe') throw new Error('Wskaż instalator Windows w formacie EXE.');
  const source = await fs.realpath(sourcePath);
  if (!(await fs.stat(source)).isFile()) throw new Error('Instalator nie jest zwykłym plikiem.');
  const home = await fs.realpath(app.getPath('home'));
  if (source === home || source.startsWith(home + path.sep)) throw new Error('Instalator znajduje się w katalogu HOME ukrytym przez Firejail. Wybierz instalator poza katalogiem domowym.');
  const runtimes = await require('./wizard-runtime.cjs').discoverRuntimes({home:app.getPath('home')});
  const runtime = runtimes.find(item=>item.kind===runtimeKind && item.path===runtimeId);
  if (!runtime) throw new Error(`Wybrana wersja ${runtimeKind === 'proton' ? 'Protona' : 'Wine'} nie jest dostępna.`);
  const firejailPath = '/usr/bin/firejail';
  await fs.access(firejailPath, fs.constants.X_OK);
  const parent = await require('./wizard-runtime.cjs').resolveInstallParent(installDir,home);
  const gameDir = await require('./wizard-runtime.cjs').createGameDirectory(parent, path.basename(installDir));
  const contextId = randomUUID();
  const session = {contextId,name:request.name.trim(),gameDir,stage:'running',runtimeKind,runtimePath:runtime.path,network:request.network,createdAt:Date.now()};
  await wizardSessions.put(session);
  let prepared;
  try { prepared = await (runtimeKind === 'proton' ? require('./wizard-prefix.cjs').initializeProtonPrefix({gameDir,runtime,sandbox:{enabled:true,firejailPath,network:request.network},home:app.getPath('home')}) : require('./wizard-prefix.cjs').initializeWinePrefix({gameDir,runtime,sandbox:{enabled:true,firejailPath,network:request.network},home:app.getPath('home')})); }
  catch (error) { await wizardSessions.put({...session,stage:'interrupted',logFile:error.logFile,error:error.message}); throw new Error(`${error.message} Katalog gry zachowano: ${gameDir}`); }
  Object.assign(session,{winePrefix:prepared.winePrefix,wineBinary:runtimeKind==='wine'?runtime.path:undefined,protonPath:runtimeKind==='proton'?runtime.path:undefined,protonCompatDataPath:prepared.protonCompatDataPath,logFile:prepared.logFile});
  await wizardSessions.put(session);
  let graphics, installation;
  const controller = new AbortController();
  const stopSignal = controller.signal;
  try {
    if (runtimeKind === 'wine') {
      graphics = await require('./wizard-graphics.cjs').configureGraphics(prepared.winePrefix, runtimes);
    }
    if (installerStops.has(event.sender)) throw new Error('Instalator jest już uruchomiony.');
    installerStops.set(event.sender, controller);
    if (!event.sender.isDestroyed()) event.sender.send('wizard:installer-stage', 'install');
    const onStatus = status => {
      if (!event.sender.isDestroyed()) event.sender.send('wizard:installer-stage',status);
    };
    installation = await (runtimeKind === 'proton' ? require('./wizard-installer.cjs').runProtonInstaller({stopSignal,sourcePath:source,gameDir,protonCompatDataPath:prepared.protonCompatDataPath,protonPath:runtime.path,firejailPath,network:request.network,home:app.getPath('home')}) : require('./wizard-installer.cjs').runWineInstaller({onStatus,graphics,stopSignal,sourcePath:source,gameDir,winePrefix:prepared.winePrefix,wineBinary:runtime.path,firejailPath,network:request.network,home:app.getPath('home')}));
  } catch (error) {
    await wizardSessions.put({...session,stage:'interrupted',logFile:error.logFile||session.logFile,error:error.message});
    throw new Error(`${error.message} ${runtimeKind === 'proton' ? 'Compatdata' : 'Prefix'}: ${prepared.protonCompatDataPath || prepared.winePrefix}`);
  } finally { if (installerStops.get(event.sender)===controller) installerStops.delete(event.sender); }
  const executableCandidates = await require('./wizard-installer.cjs').findExecutableCandidates(gameDir);
  Object.assign(session,{stage:installation.interrupted?'interrupted':'ready',logFile:installation.logFile,executableCandidates,error:null});
  await wizardSessions.put(session);
  return {completed:!installation.interrupted,interrupted:!!installation.interrupted,graphics,contextId,gameDir,executableCandidates,recommendedExe:recommendedExe(executableCandidates),logFile:installation.logFile};
}));
ipcMain.handle('wizard:finish-installer', async (_event, request) => {
  if (!request || typeof request.contextId !== 'string' || typeof request.executable !== 'string' || !path.isAbsolute(request.executable) || request.executable.includes('\0')) throw new Error('Nieprawidłowe dane zakończenia instalacji.');
  return serializeLibrary(async () => {
    const libraryBefore = await readLibrary();
    const existing = libraryBefore.games.find(game=>game.installerContextId===request.contextId);
    if (existing) return {completed:true,gameId:existing.id};
    let context = await wizardSessions.get(request.contextId);
    if (!context) throw new Error('Sesja instalacji nie jest już dostępna.');
    if (!['ready','interrupted'].includes(context.stage)) throw new Error('Ta instalacja nie jest gotowa do zapisania. Sprawdź log albo uruchom nową instalację.');
    await checkInstallation(context,await require('./wizard-runtime.cjs').discoverRuntimes({home:app.getPath('home'),includeLegacy:true}));
    const executable = await fs.realpath(request.executable);
    if (!executable.startsWith(context.gameDir + path.sep)) throw new Error('Wybierz plik EXE z katalogu tej instalacji.');
    if (path.extname(executable).toLowerCase() !== '.exe' || !(await fs.stat(executable)).isFile()) throw new Error('Wybrany plik nie jest plikiem EXE.');
    const game = {id:context.gameId||randomUUID(),installerContextId:request.contextId,name:context.name,executable,workingDir:path.dirname(executable),...(context.runtimeKind === 'proton' ? {runtimeKind:'proton',protonPath:context.protonPath,protonCompatDataPath:context.protonCompatDataPath} : {runtimeKind:'wine',wineBinary:context.wineBinary,winePrefix:context.winePrefix}),installDir:context.gameDir,firejail:{enabled:true,privateDir:context.gameDir,network:context.network},wizardManaged:true,playtimeSeconds:0};
    context={...context,gameId:game.id};
    await wizardSessions.put(context);
    const library=await readLibrary();
    const duplicate=library.games.find(item=>item.installerContextId===request.contextId);
    if (!duplicate) { await require('./game-version.cjs').setInitialVersion(game); library.games.push(game); await writeLibraryUnlocked(library,library.revision); }
    if (!duplicate) {
      try { await wizardSessions.put({...context,stage:'saved'}); await wizardSessions.remove(request.contextId); }
      catch (error) { console.error('Gra została zapisana, ale nie udało się posprzątać sesji instalacji:',error); }
    }
    return {completed:true,gameId:duplicate?.id||game.id};
  });
});

ipcMain.handle('wizard:prepare-existing', gate.launch(async (event, request) => {
  if (!request || request.mode !== 'existing' || typeof request.name !== 'string' || !request.name.trim() || request.name.length > 300 || typeof request.network !== 'boolean') throw new Error('Nieprawidłowe ustawienia kreatora.');
  const {installDir, sourcePath, runtimeId} = request;
  const runtimeKind = require('./wizard-contract.cjs').validateWizardRuntimePaths(request);
  if (path.extname(sourcePath).toLowerCase() !== '.exe') throw new Error('Wskaż plik EXE gry.');
  let source = await fs.realpath(sourcePath);
  if (!(await fs.stat(source)).isFile()) throw new Error('Plik EXE nie jest zwykłym plikiem.');
  const home = await fs.realpath(app.getPath('home'));
  const runtimes = await require('./wizard-runtime.cjs').discoverRuntimes({home:app.getPath('home')});
  const runtime = runtimes.find(item=>item.kind===runtimeKind && item.path===runtimeId);
  if (!runtime) throw new Error(`Wybrana wersja ${runtimeKind === 'proton' ? 'Protona' : 'Wine'} nie jest dostępna.`);
  await fs.access('/usr/bin/firejail', fs.constants.X_OK);
  const parent = await require('./wizard-runtime.cjs').resolveInstallParent(installDir,home);
  const leaf = path.basename(installDir);
  const {planHomeGame,copyHomeGame}=require('./home-game.cjs');
  const plan=await planHomeGame({source,home,parent,userData:app.getPath('userData'),dialog,uiText});
  if (plan) {
    const answer=await dialog.showMessageBox({
      type:'question',defaultId:1,cancelId:1,
      buttons:[uiText('Kopiuj grę','Copy game'),uiText('Anuluj','Cancel')],
      message:uiText('Skopiować cały wybrany folder gry?','Copy the entire selected game folder?'),
      detail:[plan.root,'→ '+path.join(parent,leaf.trim(),'game'),Math.ceil(plan.bytes/1048576)+' MiB',
        uiText('Gra otrzyma dostęp do wszystkich plików w kopii. Oryginał pozostanie bez zmian.',
               'The game will have access to every file in the copy. Original files will stay in place.')].join('\n')
    });
    if (answer.response!==0) throw new Error('Anulowano import gry.');
  }
  const gameDir = await require('./wizard-runtime.cjs').createGameDirectory(parent, leaf);
  if (plan) {
    try {
      source=await copyHomeGame(plan,gameDir,percent=>{
        if (!event.sender.isDestroyed()) event.sender.send('wizard:installer-stage',percent);
      });
    }
    catch (error) { await fs.rmdir(gameDir).catch(()=>{}); throw error; }
  }
  if (!event.sender.isDestroyed()) event.sender.send('wizard:installer-stage','prefix');
  let prepared;
  try { prepared = await (runtimeKind === 'proton' ? require('./wizard-prefix.cjs').initializeProtonPrefix({gameDir,runtime,sandbox:{enabled:true,firejailPath:'/usr/bin/firejail',network:request.network},home:app.getPath('home')}) : require('./wizard-prefix.cjs').initializeWinePrefix({gameDir,runtime,sandbox:{enabled:true,firejailPath:'/usr/bin/firejail',network:request.network},home:app.getPath('home')})); }
  catch (error) { throw new Error(`${error.message} Katalog gry zachowano: ${gameDir}`); }
  source=await gameBinary(source);
  const game = {id:randomUUID(),name:request.name.trim(),...(plan?{installDir:gameDir}:{}),executable:source,workingDir:path.dirname(source),...(runtimeKind === 'proton' ? {runtimeKind:'proton',protonPath:runtime.path,protonCompatDataPath:prepared.protonCompatDataPath} : {runtimeKind:'wine',wineBinary:runtime.path,winePrefix:prepared.winePrefix}),firejail:{enabled:true,privateDir:gameDir,network:request.network},wizardManaged:true,playtimeSeconds:0};
  await require('./game-version.cjs').setInitialVersion(game);
  try { await serializeLibrary(async()=>{const library=await readLibrary();library.games.push(game);await writeLibraryUnlocked(library,library.revision)}); }
  catch (error) { throw new Error(`Prefix przygotowano, ale nie udało się zapisać gry: ${error.message}. Katalog zachowano: ${gameDir}`); }
  return {completed:true,gameId:game.id,gameDir,copied:!!plan};
}));
ipcMain.handle('game:detect-version', async (_event, id) => {const library=await readLibrary();const game=library.games.find(item=>item.id===id);if(!game)throw new Error('Nie znaleziono gry.');return require('./game-version.cjs').detectLibraryVersion(game,app.getPath('home'));});
if (process.env.FLATPAK_ID === 'io.github.breathworklabs.WineRift') {
  const portable = require('./flatpak.cjs');
  const data = process.env.XDG_DATA_HOME;
  ipcMain.handle('portable:list', () => portable.discover(data));
  ipcMain.handle('portable:add', gate.write((_, file) => serializeLibrary(async () => {
    const library = await readLibrary();
    const game = await portable.prepare(data, file, library.games);
    library.games.push(game);
    await writeLibraryUnlocked(library,library.revision);
  })));
}
ipcMain.handle('library:get', readLibrary);
ipcMain.handle('images:artwork', (_event,appId)=>{
  if(!Number.isSafeInteger(appId)||appId<=0) throw Error('Invalid Steam AppID');
  return policy.run('images',appId,async request=>(await getSteamMetadata()).getSteamArtwork(appId,undefined,request));
});
ipcMain.handle('metadata:steam-search', async (_event, query) => {
  if (typeof query !== 'string' || query.length > 200) throw new Error('Nieprawidłowa fraza wyszukiwania.');
  return policy.run('metadata',query,async request=>(await getSteamMetadata()).searchSteamGames(query,undefined,request));
});
ipcMain.handle('metadata:steam-details', async (_event, appId) => {
  if (!Number.isSafeInteger(appId) || appId <= 0) throw new Error('Nieprawidłowy Steam AppID.');
  return policy.run('metadata',appId,async request=>(await getSteamMetadata()).getSteamGame(appId,undefined,request,policy.get().images));
});
ipcMain.handle('metadata:steam-news', async (_event, appId) => {
  if (!Number.isSafeInteger(appId) || appId <= 0) throw new Error('Nieprawidłowy Steam AppID.');
  return policy.run('news',appId,async request=>(await import('../src/updates.ts')).fetchSteamNews(appId,undefined,request));
});
ipcMain.handle('metadata:hltb-search', (_event,query)=>{
  if(typeof query!=='string'||query.length>200) throw Error('Invalid query');
  return policy.run('hltb',query,async request=>(await getSteamMetadata()).searchHowLongToBeat(query,undefined,request));
});
ipcMain.handle('link:open', async (_event, rawUrl) => {
  let url;
  try { url = new URL(rawUrl); } catch { throw new Error('Nieprawidłowy link.'); }
  if (url.protocol !== 'https:' || !['store.steampowered.com', 'steamdb.info', 'steamcommunity.com', 'steamstore-a.akamaihd.net', 'howlongtobeat.com'].includes(url.hostname)) throw new Error('Ten adres nie jest obsługiwany.');
  await shell.openExternal(url.toString());
});
ipcMain.handle('library:save', async (_event, data) => serializeLibrary(async () => { await writeLibraryUnlocked(data, data?.revision); return true; }));
ipcMain.handle('library:import-legacy', async () => serializeLibrary(async () => {
  const source = await fs.readFile(MENU_FILE, 'utf8');
  const current = await readLibrary();
  const known = new Set(current.games.map(g => g.launchScript));
  const imported = parseLegacyMenu(source).filter(g => !known.has(g.launchScript));
  current.games.push(...imported); await writeLibraryUnlocked(current, current.revision); return { games: imported, total: current.games.length };
}));

async function inspectLaunch(game) {
  return require('./game-preflight.cjs').inspectGame(game);
}

ipcMain.handle('game:install-dependency',gate.write(async (_,id,key)=>serializeLibrary(async()=>{
  const game=(await readLibrary()).games.find(item=>item.id===id);
  if(!game)throw new Error('Nie znaleziono zapisanej gry.');
  return require('./dependency-install.cjs').install(game,key,{
    verifyStopped:verifyGameStopped,
    confirm:async(name,prefix)=>{
      const answer=await dialog.showMessageBox({
        type:'question',message:game.name+' — '+name,
        detail:uiText('Pobrać pakiet z Microsoft i uruchomić Winetricks w zapisanym prefixie gry? Zmiana jest natychmiastowa. Anulowanie edycji profilu jej nie cofnie.',
          'Download from Microsoft and run Winetricks in the saved game prefix? Changes apply immediately and cancelling profile edits will not undo them.')+'\n\n'+prefix,
        buttons:[uiText('Zainstaluj','Install'),uiText('Anuluj','Cancel')],defaultId:1,cancelId:1
      });
      return answer.response===0;
    }
  });
})));

ipcMain.handle('game:dependencies', async (_event,id)=>{
  const game=(await readLibrary()).games.find(item=>item.id===id);
  if (!game) throw new Error('Nie znaleziono zapisanej gry.');
  return require('./profile-dependencies.cjs').checkDependencies(game);
});

ipcMain.handle('game:preflight', async (_event,id)=>{
  const game = (await readLibrary()).games.find(item=>item.id===id);
  if (!game) throw new Error('Nie znaleziono zapisanej gry.');
  return inspectLaunch(game);
});

ipcMain.handle('game:repair-exe', async (_event,id)=>{
  const result = await dialog.showOpenDialog({
    title:uiText('Wybierz plik EXE gry','Choose game EXE'), properties:['openFile'],
    filters:[{name:uiText('Program Windows','Windows program'),extensions:['exe']}]
  });
  if (result.canceled || !result.filePaths[0]) return null;
  return serializeLibrary(async()=>{
    const library=await readLibrary();
    const game=library.games.find(item=>item.id===id);
    if (!game?.wizardManaged || game.launchScript) throw new Error('Nie znaleziono zapisanej gry.');
    if (running.has(id)) throw new Error('Ta gra jest już śledzona jako uruchomiona.');
    const executable=await fs.realpath(result.filePaths[0]);
    if (game.installDir && !executable.startsWith(await fs.realpath(game.installDir)+path.sep)) {
      throw new Error('Wybierz plik EXE z katalogu tej instalacji.');
    }
    const updated={...game,executable,workingDir:path.dirname(executable)};
    const checks=await inspectLaunch(updated);
    if (!checks.find(item=>item.key==='exe')?.ok || path.extname(executable).toLowerCase()!=='.exe') {
      throw new Error('Wybrany plik nie jest plikiem EXE.');
    }
    Object.assign(game,updated);
    await writeLibraryUnlocked(library,library.revision);
    return readLibrary();
  });
});

const startingGames=new Set();
ipcMain.handle('game:launch',gate.launch(async(event,game)=>{
  if (!game || typeof game.id !== 'string') throw new Error('Nieprawidłowa gra.');
  if(startingGames.has(game.id)||running.has(game.id))throw new Error('Ta gra jest już śledzona jako uruchomiona.');
  startingGames.add(game.id);
  try{return await startGame(event,game)}
  finally{startingGames.delete(game.id);if(!running.has(game.id))launchRoots.delete(game.id)}
}));

async function startGame(event,game){
  if (playtime.pending(game.id)) {
    let recovered;
    try { recovered = await playtime.retry(game.id); }
    catch { throw new Error(uiText('Nie można zapisać poprzedniej sesji. Sprawdź wolne miejsce i uprawnienia do zapisu biblioteki.', 'Cannot save the previous session. Check free space and library write permissions.')); }
    if (!event.sender.isDestroyed()) event.sender.send('game:playtime-ended', {...recovered, reason:'save-recovered'});
  }
  const vanilla=game.withoutMods===true;
  const library = await readLibrary();
  game = library.games.find(item => item.id === game.id);
  if (!game) throw new Error('Nie znaleziono zapisanej gry.');
  if (running.has(game.id)) throw new Error('Ta gra jest już śledzona jako uruchomiona.');
  if (game.wizardManaged && !game.launchScript) {
    const checks=await inspectLaunch(game);
    if (checks.some(item=>!item.ok)) return {blocked:true};
  }
  if(game.wizardManaged && !game.launchScript && game.executable){
    const dir=await require('./mods.cjs').rootFor(game,path.join(app.getPath('userData'),'mods'))
      .catch(()=>path.dirname(game.executable));
    for(const other of launchRoots.values()){
      if(dir===other || dir.startsWith(other+path.sep) || other.startsWith(dir+path.sep))
        throw new Error('Ta gra jest już śledzona jako uruchomiona.');
    }
    launchRoots.set(game.id,dir);
  }
  const fps=await require('./fps-overlay.cjs').fpsOverlay(game);
  let command, args = [], options = {};
  if (game.launchScript) {
    command = game.launchScript;
    if (!path.isAbsolute(command)) throw new Error('Ścieżka skryptu musi być bezwzględna.');
    const scriptsDir = path.resolve(app.getPath('home'), '.local/bin') + path.sep;
    if (!path.resolve(command).startsWith(scriptsDir)) throw new Error('Skrypty gry muszą znajdować się w ~/.local/bin.');
    const realScript = await fs.realpath(command);
    if (!realScript.startsWith(scriptsDir)) throw new Error('Skrypt gry wskazuje poza ~/.local/bin.');
    await fs.access(realScript, fs.constants.X_OK);
    command = realScript;
    options = { cwd: path.dirname(realScript) };
  } else {
    if (!game.executable || !path.isAbsolute(game.executable)) throw new Error('Wskaż bezwzględną ścieżkę do EXE.');
    await fs.access(game.executable);
    const gameArgs = Array.isArray(game.args) ? game.args : [];
    if (game.runtimeKind === 'proton') {
      if (!game.wizardManaged || !game.protonPath || !game.protonCompatDataPath || !game.firejail?.enabled || !game.firejail.privateDir) throw new Error('Nieprawidłowa konfiguracja Protona w kreatorze.');
      const { buildProtonLaunchSpec, buildProtonSandboxArgs } = require('./proton-wizard.cjs');
      const privateDir = await fs.realpath(game.firejail.privateDir);
      const compatData = await fs.realpath(game.protonCompatDataPath);
      const relative = path.relative(privateDir, compatData);
      if (!relative || relative !== 'proton-prefix') throw new Error('Nieprawidłowy katalog compatdata Protona.');
      const proton = await fs.realpath(game.protonPath);
      const clientDir = await fs.realpath(path.join(privateDir, 'proton-client'));
      const clientRelative = path.relative(privateDir, clientDir);
      if (clientRelative !== 'proton-client') throw new Error('Nieprawidłowy katalog klienta Protona.');
      const steamClientPath = path.join(app.getPath('home'), clientRelative);
      const launch = buildProtonLaunchSpec({ protonPath: proton, compatDataPath: path.join(app.getPath('home'), relative), steamClientPath, executable: game.executable, args: gameArgs });
      const sandboxArgs = buildProtonSandboxArgs({ protonPath: proton, steamClientPath, privateDir, home: app.getPath('home'), network: game.firejail.network !== false });
      command = 'firejail';
      args = [...sandboxArgs, ...fps.prefix, launch.command, ...launch.args];
      options = { cwd: game.workingDir || path.dirname(game.executable), env: { ...process.env, ...launch.env } };
      // Record Steam initialization warnings without enabling a full Proton trace.
      options.env.WINEDEBUG ??= 'warn+seh';
    } else {
      const wine = game.wineBinary || 'wine';
      args = [game.executable, ...gameArgs];
      if (game.firejail?.enabled) {
        command = 'firejail';
        args = ['--noprofile', ...(game.firejail.privateDir ? [`--private=${game.firejail.privateDir}`] : []), ...(game.firejail.network === false ? ['--net=none'] : []), ...fps.prefix, wine, ...args];
      } else [command,...args] = [...fps.prefix,wine,...args];
      let prefix = game.winePrefix;
      if (game.wizardManaged && game.firejail?.enabled && game.firejail.privateDir && prefix) {
        const relative = path.relative(game.firejail.privateDir, prefix);
        if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) throw new Error('Nieprawidłowy prefix kreatora.');
        prefix = path.join(app.getPath('home'), relative);
      }
      options = { cwd: game.workingDir || path.dirname(game.executable), env: { ...process.env, ...(prefix ? { WINEPREFIX: prefix } : {}) } };
    }
    await applyGraphicsEnvironment(game,options.env);
  }
  if(game.showFps===true&&!fps.missing){
    options.env={...(options.env||process.env),...fps.env};
    delete options.env.DISABLE_MANGOHUD;
  }
  const logDir = path.join(app.getPath('userData'), 'logs');
  await fs.mkdir(logDir, { recursive: true });
  const logFile=launchLog(game.id);
  const setup=vanilla||!game.wizardManaged||game.launchScript?null:await modStore.prepare(game,g=>saves.scan(g));
  let log;
  try {
    if(setup){
      const index=args.findIndex(arg=>!arg.startsWith('--'));
      const exeIndex=game.runtimeKind==='proton'?index+fps.prefix.length+2:index+fps.prefix.length+1;
      if(command!=='firejail'||index<0||args[exeIndex]!==game.executable)throw new Error('Nieprawidłowa konfiguracja Firejail.');
      args[exeIndex]=setup.executable;
      args.splice(index,0,...setup.args);
      options.cwd=setup.cwd;
    }
    log=await fs.open(logFile,'w',0o600);
  const startedAt = Date.now();
  let session;
  const child = spawnWithHandlers(spawn, command, args, { ...options, detached: true, stdio: ['ignore', log.fd, log.fd] }, {
    onError: err => {
      if (!event.sender.isDestroyed()) event.sender.send('game:launch-error', { id: game.id, message: err.message });
      finishSession(game.id, null, { trackingReliable: false }).catch(error => console.error('Cannot save playtime:', error));
    },
    onExit: (code, signal) => {
      if (running.get(game.id) !== session) return;
      session.exitCode = code;
      session.exitSignal = signal;
    },
  });
  session = { modEntry:setup?.entry, pid: child.pid, startedAt, logFile,launchSignature:diagnosis.signature(game), protonLog:game.runtimeKind==='proton' && !game.launchScript ? logFile : undefined, sender: event.sender, exitCode: null, exitSignal: null };
  running.set(game.id, session);
  trackSession(game.id,session);
  session.persisting = sessions.persist(session).catch(error=>console.warn('Cannot persist active game:',error.message));
  await session.persisting;
  await log.close();
  child.unref();
  return { pid: child.pid, startedAt, fpsUnavailable:fps.missing };
  } catch(error) {
    await log?.close().catch(()=>{});
    if(setup&&!running.has(game.id))await modStore.finish(game.id,setup.entry).catch(console.warn);
    throw error;
  }
}

ipcMain.handle('game:force-stop', async (event,id) => {
  const session=running.get(id);
  if (!session || session.finished || session.stopping) return false;
  session.stopping=true;
  const current=()=>running.get(id)===session && !session.finished;
  try {
    await session.persisting;
    const game=(await readLibrary()).games.find(item=>item.id===id);
    if (!game || !current()) return false;
    const options={
      type:'warning', defaultId:1, cancelId:1,
      message:uiText('Wymusić zatrzymanie gry','Force stop')+' “'+game.name+'”?',
      detail:uiText('Niezapisany postęp może zostać utracony. WineRift zakończy procesy tej sesji.',
        'Unsaved progress may be lost. WineRift will end processes in this session.'),
      buttons:[uiText('Wymuś zatrzymanie','Force stop'),uiText('Anuluj','Cancel')]
    };
    const parent=BrowserWindow.fromWebContents(event.sender);
    const answer=await (parent?dialog.showMessageBox(parent,options):dialog.showMessageBox(options));
    if (answer.response!==0 || !current()) return false;
    const result=await require('./force-stop.cjs').stopGroup(session,current);
    if (result==='unverified') throw new Error(uiText('Nie można potwierdzić tożsamości procesu gry.','Could not verify the game process identity.'));
    if (result==='timeout') throw new Error(uiText('Procesy gry nadal działają.','Game processes are still running.'));
    // The existing tracker owns playtime, mod cleanup and the end notification.
    return true;
  } finally { session.stopping=false; }
});

ipcMain.handle('game:playtime:stop', async (event, id) => {
  if (typeof id !== 'string') throw new Error('Nieprawidłowa gra.');
  if(running.get(id)?.stopping || running.get(id)?.modEntry)throw new Error('Ta gra jest już śledzona jako uruchomiona.');
  return finishSession(id, event.sender);
});

ipcMain.handle('game:playtime:set', async (_event, id, seconds) => serializeLibrary(async () => {
  if (typeof id !== 'string' || !Number.isSafeInteger(seconds) || seconds < 0 || seconds > 3155760000) throw new Error('Nieprawidłowy czas gry.');
  if (running.has(id)) throw new Error('Zakończ sesję gry przed zmianą czasu.');
  return setPlaytime({ file: DATA_FILE(), gameId: id, seconds });
}));
ipcMain.handle('game:script-profile', async (_event, id) => {
  const game=(await readLibrary()).games.find(item=>item.id===id);
  if (!game?.launchScript) throw new Error('Gra nie ma skryptu uruchamiającego.');
  const scriptsDir=await fs.realpath(path.join(app.getPath('home'), '.local/bin'));
  const script=await fs.realpath(game.launchScript);
  if (!script.startsWith(scriptsDir + path.sep)) throw new Error('Skrypt znajduje się poza katalogiem ~/.local/bin.');
  const stat=await fs.stat(script);
  if (stat.size>256000) throw new Error('Skrypt jest zbyt duży do analizy.');
  return require('./script-profile.cjs').inspectLaunchScript(await fs.readFile(script,'utf8'));
});
async function gameScriptLog(game){
  if(!game.launchScript)return null;
  try{
    const scriptsDir=await fs.realpath(path.join(app.getPath('home'),'.local/bin'));
    const scriptPath=await fs.realpath(game.launchScript);
    if(!scriptPath.startsWith(scriptsDir+path.sep))return null;
    const stat=await fs.stat(scriptPath);
    if(!stat.isFile()||stat.size>1024*1024)return null;
    return findScriptLog(await fs.readFile(scriptPath,'utf8'));
  }catch(e){if(e.code!=='ENOENT')throw e;return null}
}

ipcMain.handle('game:diagnose',async (_,id)=>{
  const game=(await readLibrary()).games.find(item=>item.id===id);
  if(!game)throw new Error('Nie znaleziono gry.');
  if(running.has(id))return {state:'running',items:[]};
  const file=launchLog(id);
  return diagnosis.diagnose(game,file,await gameScriptLog(game));
});

ipcMain.handle('game:diagnostics', async (_event, id) => {
  const library = await readLibrary();
  const game = library.games.find(item => item.id === id);
  if (!game) throw new Error('Nie znaleziono gry.');
  const logs = [];
  const ownLog=launchLog(id);
  try { const text = await readTail(ownLog); if (text) logs.push({source:'Uruchamianie z aplikacji', text}); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  const scriptLog=await gameScriptLog(game);
  if(scriptLog){
    try{
      const text=await readTail(scriptLog);
      if(text)logs.push({source:scriptLog,text});
    }catch(e){if(e.code!=='ENOENT')throw e}
  }
  return logs;
});

const saves=require('./save-backups.cjs').createSaveStore(app.getPath('userData'),app.getPath('home'));
async function saveGameById(id){
  const game=(await readLibrary()).games.find(item=>item.id===id);
  if(!game)throw new Error('Nie znaleziono gry.');
  return game;
}
ipcMain.handle('saves:history',(_event,id)=>saves.history(id));
ipcMain.handle('saves:scan',async(_event,id)=>saves.scan(await saveGameById(id)));
ipcMain.handle('saves:open',async(_event,id)=>{
  await saves.read(id);
  const error=await shell.openPath(saves.location(id));
  if(error)throw new Error(error);
});
ipcMain.handle('saves:change',gate.write(async(_event,id,action,backupId)=>serializeLibrary(async()=>{
  const game=await saveGameById(id);
  if(action==='choose'||action==='clear'){
    let dir='';
    if(action==='choose'){
      const choice=await dialog.showOpenDialog({properties:['openDirectory'],title:uiText('Wybierz folder zapisów gry','Choose a save folder')});
      if(choice.canceled)return false;
      dir=await fs.realpath(choice.filePaths[0]);
    }
    await saves.setFolder(id,dir);
    return true;
  }
  if(action==='restore'){
    const info=await saves.read(backupId);
    if(info.gameId!==id)throw new Error('Nie znaleziono gry.');
    const answer=await dialog.showMessageBox({type:'warning',defaultId:1,cancelId:1,
      buttons:[uiText('Przywróć','Restore'),uiText('Anuluj','Cancel')],
      message:game.name+' — '+new Date(info.created).toLocaleString(),
      detail:uiText('Zastąpimy pliki z kopii w ich pierwotnych lokalizacjach. Najpierw zabezpieczymy bieżące zapisy. Pozostałe pliki pozostaną na miejscu.',
        'Files will be replaced at their original locations after backing up current saves. Other files will stay in place.')});
    if(answer.response!==0)return false;
  }
  if(!await verifyGameStopped())throw new Error('Zamknij gry, Wine, Proton i Firejail przed zmianą zapisów.');
  if(action==='restore')await saves.restore(game,backupId);
  else if(action==='backup'){
    if(!await saves.backup(game,'manual'))throw new Error('Nie znaleziono plików zapisów.');
  }else throw new Error('Nieprawidłowa operacja na zapisach.');
  return true;
})));

ipcMain.handle('game:delete', gate.write(async (event, request) => serializeLibrary(async () => {
  const { id, deleteInstall = false, deletePrefix = false } = request || {};
  if (typeof id !== 'string' || !id || (deleteInstall !== true && deleteInstall !== false) || (deletePrefix !== true && deletePrefix !== false)) throw new Error('Nieprawidłowe żądanie usunięcia.');
  if (running.has(id)) throw new Error('Nie można usuwać gry podczas jej uruchamiania. Zakończ grę i spróbuj ponownie.');
  const library = await readLibrary(); const game = library.games.find(g => g.id === id);
  if (!game) throw new Error('Nie znaleziono gry.');
  const options = { game, games: library.games, installDir: deleteInstall, winePrefix: deletePrefix, home: app.getPath('home'), userData: app.getPath('userData') };
  async function checkTargets(snapshot, selected) {
    if (!deleteInstall && !deletePrefix) return [];
    const pending = (await wizardSessions.list()).filter(item=>item.stage!=='saved' && item.contextId!==selected.installerContextId);
    const games = [...snapshot.games, ...pending.map(item=>({name:item.name,installDir:item.gameDir}))];
    return validateTrashTargets({...options,game:selected,games});
  }
  let targets = await checkTargets(library,game);
  if (targets.length) {
    const identity = async target => {
      const stat = await fs.lstat(target,{bigint:true});
      return [stat.dev,stat.ino,stat.birthtimeNs].join('/');
    };
    const preview=await saves.scan(game);
    const backupNote=preview.files.length
      ?uiText('Najpierw utworzymy kopię wykrytych zapisów. Liczba plików — ','Detected saves will be backed up first. Files — ')+preview.files.length
      :uiText('Nie znaleziono zapisów. Kontynuacja przeniesie pliki do kosza bez kopii. Możesz anulować i wskazać folder zapisów.','No saves found. Continuing will move files to the trash without a backup. Cancel to choose a save folder.');
    const confirmedTargets = [...targets];
    const identities = await Promise.all(targets.map(identity));
    const answer = await dialog.showMessageBox({ ...(BrowserWindow.getFocusedWindow() ? { parent: BrowserWindow.getFocusedWindow() } : {}), type: 'warning', buttons: [uiText('Do kosza','Move to trash'), uiText('Anuluj','Cancel')], defaultId: 1, cancelId: 1, detail:backupNote,title: uiText('Usuń pliki gry','Remove game files'), message: `${uiText('Wybrane katalogi zostaną przeniesione do kosza.','The selected directories will be moved to the trash.')}\n\n${targets.join('\n')}` });
    if (answer.response !== 0) return { cancelled: true };
    if (running.has(id)) throw new Error('Gra zaczęła działać w trakcie potwierdzania usunięcia.');
    const latest = await readLibrary();
    const currentGame = latest.games.find(g => g.id === id);
    if (!currentGame) throw new Error('Wpis gry zmienił się podczas potwierdzania usunięcia.');
    targets = await checkTargets(latest,currentGame);
    if (!await verifyGameStopped()) throw new Error('Zamknij Wine, Proton i Firejail przed przeniesieniem plików do kosza.');
    if (targets.length !== confirmedTargets.length || targets.some((target, index) => target !== confirmedTargets[index])) throw new Error('Ścieżki zmieniły się podczas potwierdzania. Niczego nie usunięto; sprawdź konfigurację i spróbuj ponownie.');
    if(JSON.stringify(await saves.scan(currentGame))!==JSON.stringify(preview))throw new Error('Lista zapisów zmieniła się. Sprawdź ją ponownie.');
    if(preview.files.length && !await saves.backup(currentGame,'delete'))throw new Error('Nie znaleziono plików zapisów.');
    if(!await verifyGameStopped())throw new Error('Zamknij gry, Wine, Proton i Firejail przed zmianą zapisów.');
    const moved = [];
    try {
      for (const [index,target] of targets.entries()) {
        if (await fs.realpath(target)!==target || await identity(target)!==identities[index]) {
          throw new Error('Katalog zmienił się po potwierdzeniu. Sprawdź ścieżki i spróbuj ponownie.');
        }
        await shell.trashItem(target);
        moved.push(target);
      }
      latest.games = latest.games.filter(g => g.id !== id);
      await writeLibraryUnlocked(latest, latest.revision);
    } catch (error) {
      if (!moved.length) throw error;
      throw new Error(`Nie ukończono usuwania. Przywróć z kosza przeniesione katalogi:\n${moved.join('\n')}\n${error.message}`);
    }
    return { removed: true, trashed: targets };
  }
  library.games = library.games.filter(g => g.id !== id);
  await writeLibraryUnlocked(library, library.revision);
  return { removed: true, trashed: [] };
})));

function createWindow() {
  const win = new BrowserWindow({ width: 1439, height: 970, icon: path.join(__dirname, '../public/icon.png'), webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
  // External links go through the allowlisted IPC handler, never the privileged UI.
  win.webContents.setWindowOpenHandler(() => ({action: "deny"}));
  win.webContents.on("will-navigate", event => event.preventDefault());
  win.webContents.session.setPermissionRequestHandler((_contents, _permission, respond) => respond(false));
  require('./mouse-back.cjs').bindElectronMouseBack(win);
  if (!app.isPackaged && process.env.VITE_DEV_SERVER_URL) win.loadURL(process.env.VITE_DEV_SERVER_URL); else win.loadFile(path.join(__dirname, '../dist/index.html'));
}
app.whenReady().then(async () => {
  if(!app.requestSingleInstanceLock()){app.quit();return}
  app.on('second-instance',()=>{
    const win=BrowserWindow.getAllWindows()[0];
    if(win?.isMinimized())win.restore();
    win?.focus();
  });
  Menu.setApplicationMenu(null);
  const presetDir = path.join(app.getPath('userData'), 'presets');
  await fs.mkdir(presetDir, {recursive:true});
  for (const [name,file] of Object.entries({'Domyślny':'default-preset',Vivid:'default-preset',Natural:'natural',Balanced:'balanced',Sharp:'sharp'})) {
    try { await fs.copyFile(path.join(__dirname, '../assets', file+'.ini'), path.join(presetDir, name+'.ini'), fs.constants.COPYFILE_EXCL); }
    catch (error) { if (error.code !== 'EEXIST') console.error('Nie można przygotować presetu:',name,error); }
  }
  try { await wizardSessions.recover(); } catch (error) { console.error('Nie można odzyskać sesji kreatora:', error); }
  try{
    const library=await readLibrary();
    for(const game of library.games){
      if(typeof game.id!=='string'||running.has(game.id))continue;
      const session=await sessions.recover(launchLog(game.id)).catch(e=>{console.warn(e.message);return null});
      if(session?.completed){
        await playtime.restore(game.id,session).catch(error=>console.warn('Pending playtime:',error.message));
        continue;
      }
      if(session){
        if(game.wizardManaged && game.executable)launchRoots.set(game.id,await require('./mods.cjs').rootFor(game,path.join(app.getPath('userData'),'mods')).catch(()=>path.dirname(game.executable)));
        running.set(game.id,session);trackSession(game.id,session);
        const entries=session.modId?await modStore.listSessions(game.id).catch(()=>[]):[];
        session.modEntry=entries.find(entry=>entry.id===session.modId);
      }
    }
    if(await verifyGameStopped())for(const game of library.games.filter(g=>g.wizardManaged))await modStore.recover(game);
  }catch(e){console.warn(e.message)}
  createWindow();
});
