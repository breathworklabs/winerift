import {GameMods,type ModsApi} from './GameMods';
import {PlayStats} from './PlayStats';
import type {PlaySession} from './playStatsData';
import {LibrarySortMenu} from './LibrarySortMenu';
import {duration,readSort,sortLibrary,type LibrarySort} from './librarySort';
import {LaunchDiagnosis,type Diagnose} from './LaunchDiagnosis';
import {RuntimeManager,type RuntimeAPI} from './RuntimeManager';
import { SaveBackups, type SaveAPI } from './SaveBackups';
import { useCoverUpdates } from './useCoverUpdates';
import { Settings, Star, Save, ChartColumn, Grid3X3 } from 'lucide-react';
import { tr, localizeError } from './i18n';
import { FirejailHelp } from './FirejailHelp';
import { GameHover } from './components/GameHover';
import { useEffect, useRef, useState } from 'react';
import { languages, libraryCount, readLanguage, translate, type Language } from './i18n';
import { AddGameWizard, type AddGameConfig, type AddGameStageReport, type PendingInstallation } from './AddGameWizard';
import { bindMouseNavigation, type NavigationDirection } from './mouse-back';
import { createRoot } from 'react-dom/client';
import './style.css';
import { SteamSearch, type SteamMatch } from './SteamSearch';
import { ReShadeStatusBadge } from './components/ReShadeStatusBadge';
import type { GraphicsApi } from './components/GraphicsPanel';
import type { ReshadeApi } from './components/ReshadePresets';
import { ReshadeSettings } from './components/ReshadeSettings';
import type { ReshadeInstallProps } from './components/ReshadeInstallPanel';
import { ProfileRequirements, type InspectDependencies } from './ProfileRequirements';
import type { GameLaunchSettings } from './profileTemplates';
import { ProfileTemplates } from './ProfileTemplates';
import { validateLaunchProfile, type LaunchProfile } from './profileTemplates';
import { GameUpdates } from './GameUpdates';
import { HowLongToBeat, type HltbMatch } from './HowLongToBeat';
import { DeleteGameDialog } from './DeleteGameDialog';
import type { SteamNewsItem } from './updates';
import { ScriptProfilePreview, type ScriptProfile } from './ScriptProfilePreview';
import { LaunchCheck, type LaunchCheckItem } from './LaunchCheck';
type Game = GameLaunchSettings & { showFps?:boolean; wizardManaged?:boolean; favorite?: boolean; hltb?: HltbMatch; installedVersion?: string; versionSource?:string; versionDate?:number; id: string; name: string; launchScript?: string; executable?: string; runtimeKind?: 'wine'|'proton'; protonPath?: string; protonCompatDataPath?: string; winePrefix?: string; wineBinary?: string; workingDir?: string; playtimeSeconds?: number; playSessions?: PlaySession[]; steam?: SteamMatch; installDir?: string; firejail?: {enabled: boolean; privateDir?: string; network?: boolean} };
import {Integrations,offline,type PrivacyAPI,type Preferences} from './Integrations';
type API = { localCover(id:string):Promise<string|null>; getSteamArtwork(id:number):Promise<Pick<SteamMatch,'portraitImage'|'heroImage'>>; privacy:PrivacyAPI; runtimes:RuntimeAPI;
 mods:ModsApi;
 saves:SaveAPI;
 installDependency:(id:string,key:string)=>Promise<boolean>; checkDependencies:InspectDependencies;
 inspectLaunch(id:string):Promise<LaunchCheckItem[]>;
 repairExe(id:string):Promise<{games:Game[];revision:string}|null>;
 listInstallations():Promise<PendingInstallation[]>;
 discardInstallation(id:string):Promise<void>;
 openInstallLog(id:string):Promise<void>;
 portable?: {list():Promise<{root:string;files:string[]}>;add(file:string):Promise<void>};
 setLanguage(language:Language):void; onMouseNavigation(callback:(direction:NavigationDirection)=>void):()=>void; chooseExecutable():Promise<string|null>; chooseWizardDirectory():Promise<string|null>; prepareExistingGame(config:AddGameConfig):Promise<{completed:boolean;gameId:string;copied:boolean}>; stopInstaller():Promise<boolean>; prepareInstallerGame(config:AddGameConfig):Promise<{interrupted?:boolean;graphics?:{source?:string;error?:string};contextId:string;gameDir:string;executableCandidates:string[]}>; onInstallerStage(callback:(stage:'install'|'prefix'|number|{helpers:boolean;processes:string})=>void):()=>void; finishInstallerGame(request:{contextId:string;executable:string}):Promise<{completed:boolean;gameId:string}>; detectRuntimes():Promise<Array<{kind:'wine'|'proton';label:string;path:string}>>; cacheSteamImage(url:string, kind:'header'|'portrait'|'hero'):Promise<string>; reshade: GraphicsApi & ReshadeApi & Pick<ReshadeInstallProps, 'chooseDll' | 'chooseShaderDirectory' | 'install' | 'remove'> & {sourceGames(id:string):Promise<Array<{id:string;name:string}>>;copyFromGame(target:string,source:string):Promise<{source:string}>}; detectGameVersion(id:string):Promise<{version:string;source:string;loggedAt?:number}|null>; getLibrary(): Promise<{games: Game[]; revision: string}>; saveLibrary(value: {games: Game[]; revision: string}): Promise<void>; importLegacyMenu(): Promise<{games: Game[]; total: number}>; lastLaunches():Promise<Record<string,number>>; runningGames():Promise<string[]>; launchGame(game: Game & {withoutMods?:boolean}): Promise<{blocked?:boolean;fpsUnavailable?:boolean}>; deleteGame(request: {id:string;deleteInstall?:boolean;deletePrefix?:boolean}): Promise<{cancelled?:boolean;removed?:boolean}>; getSteamNews(appId:number):Promise<SteamNewsItem[]>;  searchHltb(query:string):Promise<HltbMatch[]>; searchSteamGames(query:string):Promise<SteamMatch[]>; getSteamGame(appId:number):Promise<SteamMatch|null>; openExternalLink(url:string):Promise<void>; forceStop(id:string):Promise<boolean>; stopPlaytime(id:string):Promise<unknown>; setPlaytime(id:string,seconds:number):Promise<unknown>; diagnose:Diagnose; getDiagnostics(id:string):Promise<Array<{source:string;text:string}>>; getScriptProfile(id:string):Promise<ScriptProfile>; onPlaytimeEnded(cb:(result:{id:string; seconds?:number; trackingReliable?:boolean; reason?:string})=>void):()=>void; onLaunchError(cb:(e:{id:string; message:string})=>void):()=>void };
declare global { interface Window { gameManager?: API } }
function isHomeProtonRuntime(path:string){return path.startsWith('/home/')||path.startsWith('/root/')}

// Compare only editable fields. Cover art and playtime are saved separately.
function editValues(g:Game){
 return JSON.stringify([g.name,g.executable??'',g.launchScript??'',g.workingDir??'',g.installDir??'',
   !!g.firejail?.enabled,g.firejail?.privateDir??'',g.firejail?.network!==false,!!g.showFps,
   g.wineBinary,g.protonPath,g.args??[],[...(g.dependencies??[])].sort()]);
}
function App(){
 const [settingsOpen,setSettingsOpen]=useState(false);
 const [language,setLanguage]=useState<Language>(()=>readLanguage(localStorage.getItem('wine-library-language')));
 const [theme,setTheme]=useState<'dark'|'light'>(()=>localStorage.getItem('wine-library-theme')==='light'?'light':'dark');
 const t=(key:Parameters<typeof translate>[1])=>translate(language,key);
 useEffect(()=>{document.documentElement.dataset.theme=theme;localStorage.setItem('wine-library-theme',theme)},[theme]);
 useEffect(()=>{document.documentElement.lang=language;localStorage.setItem('wine-library-language',language);window.gameManager?.setLanguage?.(language)},[language]);
 const [revision,setRevision]=useState(''), [games,setGames]=useState<Game[]>([]), [selected,setSelected]=useState<Game|null>(null), [query,setQuery]=useState(''), [error,setError]=useState(''), [editing,setEditing]=useState(false), [steamMessage,setSteamMessage]=useState(''), [launching,setLaunching]=useState<Record<string, 'starting' | 'running' | 'stopping'>>({});
 const [favoritesOnly,setFavoritesOnly]=useState(false), [favoriteBusy,setFavoriteBusy]=useState(false);
 const [notices,setNotices]=useState<Array<{id:string;title:string;message:string;kind:'success'|'error'}>>([]);
 const gamesRef=useRef(games);gamesRef.current=games;
 function notify(id:string,title:string,message:string,kind:'success'|'error'='success'){setNotices(current=>[...current.filter(item=>item.id!==id),{id,title,message,kind}]);if(kind==='success')window.setTimeout(()=>setNotices(current=>current.filter(item=>item.id!==id)),6000)}
 type View = {id:string|null; editing:boolean; settings:boolean; favorites:boolean; tab:'overview'|'mods'|'stats'|'updates'|'completion'|'reshade'|'saves'|'diagnostics'};
 const history=useRef<View[]>([]);
 const forwardHistory=useRef<View[]>([]);
 const [historyCount,setHistoryCount]=useState(0), [forwardCount,setForwardCount]=useState(0);
 const [importBusy,setImportBusy]=useState(false), [importMessage,setImportMessage]=useState(''), [importError,setImportError]=useState(false);
 useEffect(()=>{if(!importMessage||importBusy||importError)return;const timer=window.setTimeout(()=>setImportMessage(''),6000);return ()=>window.clearTimeout(timer)},[importMessage,importBusy,importError]);
 const [savedGameId,setSavedGameId]=useState('');
 const [refreshFailure,setRefreshFailure]=useState('');
 const portableDialog=useRef<HTMLDialogElement>(null);
 const [portable,setPortable]=useState<{root:string;files:string[]}>();
 const [wizardOpen,setWizardOpen]=useState(false);
 const [runtimes,setRuntimes]=useState<Array<{kind:'wine'|'proton';label:string;path:string}>>([]);
 const [runtimeError,setRuntimeError]=useState('');
 const [profileStore]=useState(()=>{try{const data=JSON.parse(localStorage.getItem('wine-launch-profiles-v1')||'[]');if(!Array.isArray(data))throw new Error(tr("Nieprawidłowy format profili"));return {profiles:data.map(validateLaunchProfile),error:false}}catch{return {profiles:[] as LaunchProfile[],error:true}}});
 const [profiles,setProfiles]=useState<LaunchProfile[]>(profileStore.profiles);

 const steamAutoAttempted=useRef(new Set<string>());
 const hltbAttempted=useRef(new Set<string>());
 const [hltbLoading,setHltbLoading]=useState<string|null>(null), [hltbUnavailable,setHltbUnavailable]=useState<string|null>(null);
 const [cachedImages,setCachedImages]=useState<Record<string,string>>({});
 const [logs,setLogs]=useState<Array<{source:string;text:string}>|null>(null), [logBusy,setLogBusy]=useState(false), [timeEditing,setTimeEditing]=useState(false), [timeMinutes,setTimeMinutes]=useState('0'), [deleting,setDeleting]=useState(false), [detailTab,setDetailTab]=useState<'overview'|'mods'|'stats'|'updates'|'completion'|'reshade'|'saves'|'diagnostics'>('overview'), [profile,setProfile]=useState<ScriptProfile|null>(null);
 const api=window.gameManager;
 const [prefs,setPrefs]=useState<Preferences>(offline);
 const [root,setRoot]=useState('');
 useEffect(()=>{api?.privacy.get().then(value=>{setRoot(value.root);setPrefs(value)}).catch(e=>setError(localizeError(e)))},[api]);
 const missingArt=JSON.stringify(prefs.images?games.filter(g=>g.steam?.appId&&!g.steam.portraitImage).map(g=>g.steam!.appId):[]);
 useEffect(()=>{if(missingArt!=='[]')void repairCovers()},[missingArt,prefs]);
 const showStats=!selected && !settingsOpen && detailTab==='stats';
 const coverUpdates=useCoverUpdates(games,api,prefs.news && !selected && !settingsOpen && !showStats,prefs.cache);
 const [sortMode,setSortMode]=useState<LibrarySort>(()=>readSort(localStorage.getItem('wine-library-sort')));
 const [launchTimes,setLaunchTimes]=useState<Record<string,number>>({});
 useEffect(()=>{
   if(!api || sortMode!=='recent')return;
   let active=true;
   api.lastLaunches().then(times=>{if(active)setLaunchTimes(times)}).catch(e=>{if(active)setError(localizeError(e))});
   return ()=>{active=false};
 },[api,sortMode,games,launching]);
 const ordered=sortLibrary(games,sortMode,launchTimes,coverUpdates);
 const matches=ordered.filter(g=>g.name.toLowerCase().includes(query.toLowerCase()));
 const visibleGames=matches.filter(g=>!favoritesOnly||g.favorite);
 const dateFormat=new Intl.DateTimeFormat(language==='pl'?'pl-PL':'en-GB',{dateStyle:'medium',timeStyle:'short'});
 const current = selected ? games.find(g=>g.id===selected.id) ?? selected : null;
 const [modRevision,setModRevision]=useState(0);
 const [modCount,setModCount]=useState(0);
 const supportsMods=!!(current?.wizardManaged&&!current.launchScript&&current.firejail?.enabled);
 useEffect(()=>{
   let active=true;
   setModCount(0);
   if(supportsMods&&api&&current)api.mods.list(current.id).then(state=>{
     if(active)setModCount(state.mods.filter(m=>m.enabled).length)
   }).catch(()=>{});
   return ()=>{active=false}
 },[api,supportsMods,current?.id,current?.executable,modRevision]);
 const dirty=!!(editing&&!settingsOpen&&selected&&current&&editValues(selected)!==editValues(current));
 const [saving,setSaving]=useState(false);
 const [leave,setLeave]=useState<null|(()=>void)>(null);
 const leaveDialog=useRef<HTMLDialogElement>(null);
 function navigate(action:()=>void){
   if(saving||leave)return;
   if(!dirty){action();return}
   setLeave(()=>action);
   leaveDialog.current?.showModal();
 }
 useEffect(()=>{
   if(!dirty||wizardOpen||leave||saving)return;
   function shortcut(event:KeyboardEvent){
     if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='s'){
       event.preventDefault();
       if(!event.repeat)void save();
     }
   }
   window.addEventListener('keydown',shortcut);
   return ()=>window.removeEventListener('keydown',shortcut);
 });
 function currentView():View{return {id:selected?.id??null,editing,settings:settingsOpen,favorites:favoritesOnly,tab:detailTab}}
 function remember(){history.current.push(currentView());setHistoryCount(history.current.length);forwardHistory.current=[];setForwardCount(0)}
 function restoreView(view:View){setSettingsOpen(view.settings);setFavoritesOnly(view.favorites);setDetailTab(view.tab);setSelected(view.id ? games.find(g=>g.id===view.id)??null : null);setEditing(view.id ? view.editing : false);setError('');setSteamMessage('')}
 function back(){const previous=history.current.pop();if(!previous)return;forwardHistory.current.push(currentView());setHistoryCount(history.current.length);setForwardCount(forwardHistory.current.length);restoreView(previous)}
 function forward(){const next=forwardHistory.current.pop();if(!next)return;history.current.push(currentView());setHistoryCount(history.current.length);setForwardCount(forwardHistory.current.length);restoreView(next)}
 const navigationRef=useRef<(direction:NavigationDirection)=>void>(()=>{});
 navigationRef.current=direction=>{if(wizardOpen)return;if(deleting){if(direction==='back')setDeleting(false);return}navigate(direction==='back'?back:forward)};
 useEffect(()=>bindMouseNavigation(direction=>navigationRef.current(direction),window,callback=>api?.onMouseNavigation(callback)),[]);
 useEffect(()=>{
   if(!api||!editing||!selected||selected.launchScript)return;
   let active=true;
   setRuntimeError('');
   api.detectRuntimes().then(value=>{if(active)setRuntimes(value)})
     .catch(reason=>{if(active)setRuntimeError(localizeError(reason))});
   return ()=>{active=false};
 },[editing,selected?.id,selected?.launchScript,api]);
 function openEdit(){remember();setSelected(current=>games.find(game=>game.id===current?.id)??current);setEditing(true)}
 async function addGame(){
   if(!api)return;
   if(api.portable){
     try {
       setPortable(await api.portable.list());
       portableDialog.current?.showModal();
     } catch(e){setError(localizeError(e))}
     return;
   }
   setRuntimeError('');setError('');try{setRuntimes(await api.detectRuntimes())}catch(e){setRuntimes([]);notify("runtime",tr("Dodaj grę"),`${tr("Nie udało się wykryć środowisk: ")} ${localizeError(e)}`, "error")}setWizardOpen(true)}
 function library(favorites=false){if(settingsOpen||selected||showStats||favoritesOnly!==favorites)remember();setDetailTab('overview');setSettingsOpen(false);setFavoritesOnly(favorites);setSelected(null);setEditing(false);setError('')}
 async function showSavedGame(id:string) {
  if (!api) return;
  setWizardOpen(false);
  setRefreshFailure('');
  setSavedGameId(id);
  try {
   const latest = await api.getLibrary();
   const game = latest.games.find(item=>item.id===id);
   if (!game) throw new Error(tr("Nie znaleziono gry."));
   setGames(latest.games);
   setRevision(latest.revision);
   setSavedGameId('');
   setQuery('');
   pick(game);
   notify('added',tr("Gra została dodana do biblioteki."),game.name);
  } catch (reason) {
   setRefreshFailure(localizeError(reason));
  }
 }
 async function refresh(){if(api) {const library=await api.getLibrary(); setGames(library.games); setRevision(library.revision)}}
 useEffect(()=>{
   if(!api)return;
   let active=true;
   api.runningGames().then(ids=>{
     if(active&&ids.length)setLaunching(prev=>({...Object.fromEntries(ids.map(id=>[id,'running' as const])),...prev}));
   }).catch(e=>setError(localizeError(e)));
   return ()=>{active=false};
 },[api]);
 useEffect(()=>{refresh().catch(e=>setError(localizeError(e))); const offError=api?.onLaunchError(e=>{setLaunching(current=>{const next={...current};delete next[e.id];return next});notify(`launch-error-${e.id}`,tr("Błąd uruchamiania"),localizeError(e),'error')}); const offTime=api?.onPlaytimeEnded((result)=>{
    if(result.reason==='save-recovered'){
      notify(`ended-${result.id}`,tr("Zapisano czas poprzedniej sesji"),`${gamesRef.current.find(g=>g.id===result.id)?.name||tr('Gra')} · ${result.seconds} s`);
      refresh().catch(e=>setError(localizeError(e)));
      return;
    }
    setLaunching(current=>{const next={...current};delete next[result.id];return next});const name=gamesRef.current.find(g=>g.id===result.id)?.name||tr('Gra');if(result.reason==='save-pending'||result.reason==='save-memory-only'){
    const message=result.reason==='save-pending'
      ?tr("WineRift ponowi zapis przy następnym starcie aplikacji lub gry.")
      :tr("Wynik jest tylko w pamięci. Zwolnij miejsce i ponownie uruchom grę przed zamknięciem WineRift.");
    notify(`ended-${result.id}`,tr("Nie udało się zapisać czasu gry"),`${name} · ${result.seconds} s. ${message}`,'error');
  }else if(result.reason==='steam-client-missing'||result.reason==='disk-full'){
    const message=result.reason==='disk-full'?tr("Brak miejsca lub przekroczony limit dysku przy starcie Protona."):tr("Proton nie załadował biblioteki klienta Steam. Sprawdź log w Diagnostyce.");
    notify(`ended-${result.id}`,tr("Błąd uruchamiania"),name+' · '+message,'error');
  }else if(result.trackingReliable===false)notify(`ended-${result.id}`,tr("Nie udało się zmierzyć czasu"),`${name}: ${result.reason==='process-check-failed'?tr('Nie udało się sprawdzić procesów gry; czas sesji nie został zapisany.'):tr('Nie udało się wiarygodnie ustalić czasu sesji; czas nie został zapisany.')}`,'error');else notify(`ended-${result.id}`,tr("Pomiar zakończony"),`${name}: ${tr('zapisano')} ${Math.floor((result.seconds??0)/60)} min ${Math.floor((result.seconds??0)%60)} s.`);refresh().catch(e=>setError(localizeError(e)))}); return ()=>{offError?.();offTime?.()}},[]);
 const [localCovers,setLocalCovers]=useState<Record<string,string>>({});
 const coverIds=JSON.stringify(games.map(game=>game.id).sort());
 useEffect(()=>{
  if(!api?.localCover)return;
  let cancelled=false;
  const ids:string[]=JSON.parse(coverIds);
  void Promise.all(ids.map(async id=>[id,await api.localCover(id).catch(()=>null)] as const))
   .then(entries=>{if(!cancelled)setLocalCovers(Object.fromEntries(entries.filter((pair):pair is readonly [string,string]=>!!pair[1])))});
  return ()=>{cancelled=true};
 },[coverIds]);
 function artwork(game:Game,kind:'portraitImage'|'headerImage'|'heroImage'){
  const url=game.steam?.[kind];
  return localCovers[game.id] || (prefs.images && url ? cachedImages[url] : undefined);
 }
 const imageJobs=(prefs.images?games:[]).flatMap(game=>game.steam ? ([['header',game.steam.headerImage],['portrait',game.steam.portraitImage],['hero',game.steam.heroImage]] as const).filter((entry):entry is readonly ['header'|'portrait'|'hero',string]=>Boolean(entry[1])) : []);
 const imageKey=JSON.stringify(imageJobs.sort(([a],[b])=>Number(b==='portrait')-Number(a==='portrait')));
 const [artStatus,setArtStatus]=useState('');
 const loadedArt=useRef(new Set<string>());
 useEffect(()=>{
  if(!api)return;
  loadedArt.current.clear();
  if(!prefs.images){setCachedImages({});setArtStatus('')}
 },[prefs.images,prefs.cache]);
 useEffect(()=>{
  if(!api||!prefs.images)return;
  let cancelled=false;
  const queue=JSON.parse(imageKey) as Array<['header'|'portrait'|'hero',string]>;
  const jobs=queue.filter(([,url])=>!loadedArt.current.has(url));
  let index=0,done=0,failed=0;
  function report(){
   setArtStatus(done<jobs.length?tr('Pobieranie grafik…')+' '+done+' / '+jobs.length:
    failed?tr('Nie udało się pobrać grafik')+' ('+failed+')':tr('Grafiki wczytane'));
  }
  async function worker(){
   while(!cancelled&&index<jobs.length){
    const [kind,url]=jobs[index++];
    try{
     const local=await api!.cacheSteamImage(url,kind);
     if(cancelled)return;
     loadedArt.current.add(url);
     setCachedImages(current=>current[url]===local?current:{...current,[url]:local});
    }catch{failed++}
    done++;
    if(!cancelled)report();
   }
  }
  if(queue.length)report();else setArtStatus('');
  void Promise.all(Array.from({length:Math.min(4,jobs.length)},()=>worker()));
  return ()=>{cancelled=true};
 },[imageKey,prefs]);
 async function act(fn:()=>Promise<unknown>){try{setError('');await fn();await refresh()}catch(e){setError(localizeError(e))}}
 async function importGames(){
  if(!api||importBusy)return;
  setImportBusy(true);setImportMessage(tr('Importowanie gier…'));setImportError(false);
  try {const result=await api.importLegacyMenu();await refresh();setImportMessage(result.games.length ? language==='en'?`Imported games: ${result.games.length}. In library: ${result.total}.`:`Zaimportowano gier: ${result.games.length}. W bibliotece: ${result.total}.` : tr('Nie znaleziono nowych gier do zaimportowania.'))}
  catch(e){setImportError(true);setImportMessage(`${tr("Import nie powiódł się: ")} ${localizeError(e)}`)}
  finally{setImportBusy(false)}
 }
 async function toggleFavorite(game:Game){
  if(!api||favoriteBusy)return;
  setFavoriteBusy(true);
  try{const latest=await api.getLibrary();const found=latest.games.find(g=>g.id===game.id);if(!found)throw new Error(tr("Nie znaleziono gry."));const favorite=!found.favorite;await api.saveLibrary({revision:latest.revision,games:latest.games.map(g=>g.id===game.id?{...g,favorite}:g)});await refresh();setSelected(current=>current?.id===game.id?{...current,favorite}:current);notify(`favorite-${game.id}`,favorite?tr("Dodano do ulubionych"):tr("Usunięto z ulubionych"),game.name)}catch(e){notify(`favorite-error-${game.id}`,tr("Nie udało się zmienić ulubionych"),localizeError(e),'error')}finally{setFavoriteBusy(false)}
 }
 const [checkRevision,setCheckRevision]=useState(0);
 async function repairExecutable(id:string) {
   const latest=await api?.repairExe(id);
   if(!latest)return;
   setGames(latest.games);
   setRevision(latest.revision);
   setSelected(current=>current?.id===id?latest.games.find(item=>item.id===id)??current:current);
   setNotices(current=>current.filter(item=>item.id!=='launch-error-'+id));
 }
 async function forceStop(id:string) {
  if (!api || launching[id]!=='running') return;
  setLaunching(prev=>({...prev,[id]:'stopping'}));
  try {
   if(await api.forceStop(id)) return;
  } catch(e) {
   notify('stop-'+id,tr("Nie udało się zatrzymać gry"),localizeError(e),'error');
  }
  setLaunching(prev=>prev[id]==='stopping'?{...prev,[id]:'running'}:prev);
 }
 async function launch(game: Game,withoutMods=false) {
  if (!api || launching[game.id]) return;
  setError('');
  setLaunching(current=>({...current,[game.id]:'starting'}));
  try {
   setCheckRevision(value=>value+1);
   const result=await api.launchGame({...game,withoutMods});
   if(result.fpsUnavailable)notify('fps-'+game.id,game.name,tr('Nie znaleziono MangoHud. Gra uruchamia się bez licznika FPS.'),'error');
   if(result.blocked){
     setLaunching(current=>{const next={...current};delete next[game.id];return next});
     return;
   }
   setLaunching(current=>current[game.id] === 'starting' ? {...current,[game.id]:'running'} : current);
  } catch(e) {
   setLaunching(current=>{const next={...current};delete next[game.id];return next});
   notify(`launch-error-${game.id}`,tr("Błąd uruchamiania"),`${game.name}: ${localizeError(e)}`,'error');
  }
 }
 async function showLogs(game: Game) {
  if (!api) return;
  setLogBusy(true);setError('');
  try { setLogs(await api.getDiagnostics(game.id)); } catch(e) {setError(`${tr("Nie udało się odczytać logu: ")} ${localizeError(e)}`)} finally {setLogBusy(false)}
 }
 async function saveTime(game:Game) {
  if (!api) return;
  const minutes=Number(timeMinutes);
  if (!Number.isSafeInteger(minutes) || minutes < 0 || minutes > 52596000) {setError(tr("Podaj poprawną liczbę minut."));return}
  try {setError('');await api.setPlaytime(game.id,minutes*60+((current?.playtimeSeconds??0)%60));await refresh();setTimeEditing(false)} catch(e) {setError(`${tr("Nie udało się zapisać czasu: ")} ${localizeError(e)}`)}
 }
 async function saveHltb(gameId:string, hltb:HltbMatch) {
  if (!api) throw new Error(tr("Aplikacja jest niedostępna."));
  const latest=await api.getLibrary();
  if (!latest.games.some(g=>g.id===gameId)) throw new Error(tr("Nie znaleziono gry."));
  await api.saveLibrary({revision:latest.revision,games:latest.games.map(g=>g.id===gameId?{...g,hltb}:g)});
  await refresh();
 }
 async function saveVersion(gameId:string, version:string) {
  if (!api) throw new Error(tr("Aplikacja jest niedostępna."));
  const latest=await api.getLibrary();
  if (!latest.games.some(g=>g.id===gameId)) throw new Error(tr("Nie znaleziono gry."));
  await api.saveLibrary({revision:latest.revision,games:latest.games.map(g=>g.id===gameId?{...g,installedVersion:version,versionSource:version?'manual':undefined,versionDate:Date.now()}:g)});
  await refresh();
 }
 async function repairCovers() {
  if (!api) return;
  try {
   const first = await api.getLibrary();
   const old = first.games.filter(g => g.steam && !g.steam.portraitImage);
   const fixes = new Map<number, Pick<SteamMatch,'portraitImage'|'heroImage'>>();
   for (const game of old) {
    try { const result = await api.getSteamArtwork(game.steam!.appId); if (result?.portraitImage) fixes.set(game.steam!.appId,result); } catch { /* Retry on next launch. */ }
   }
   if (!fixes.size) return;
   const latest = await api.getLibrary();
   const games = latest.games.map(g => g.steam && !g.steam.portraitImage && fixes.has(g.steam.appId) ? {...g, steam: {...g.steam,portraitImage:fixes.get(g.steam.appId)!.portraitImage,heroImage:g.steam.heroImage||fixes.get(g.steam.appId)!.heroImage}} : g);
   await api.saveLibrary({games, revision: latest.revision});
   await refresh();
  } catch { /* Leave existing entries intact; retry on next launch. */ }
 }
 async function chooseSteam(steam: SteamMatch) {
  if (!selected || !api) return;
  setSteamMessage('');
  try { steam = await api.getSteamGame(steam.appId) ?? steam; } catch { /* Use search result when details are unavailable. */ }
  const updated = {...selected, steam};
  setSelected(updated);
  try {
   const library = await api.getLibrary();
   const existing = library.games.find(game => game.id === selected.id);
   if (!existing) { setSteamMessage(tr("Wybrano okładkę. Zapisz grę, aby ją zachować.")); return; }
   await api.saveLibrary({revision: library.revision, games: library.games.map(game => game.id === selected.id ? {...game, steam} : game)});
   await refresh();
   setSteamMessage(tr("Okładka i połączenie ze Steam zostały zapisane."));
  } catch(e) { setSteamMessage(`${tr("Nie udało się zapisać okładki: ")} ${localizeError(e)}`); }
 }
 async function save(){
  if(!dirty||saving||!selected||!api||!selected.name.trim())return;
  setSaving(true);
  try{await act(async()=>{
   const previous=games.find(g=>g.id===selected.id);
   if(!previous) throw new Error(tr('Nie znaleziono gry.'));
   const {steam,hltb,playtimeSeconds,installedVersion,versionSource,versionDate}=previous;
   const updated={...previous,...selected,steam,hltb,playtimeSeconds,installedVersion,versionSource,versionDate};
   await api.saveLibrary({revision,games:games.map(game=>game.id===selected.id?updated:game)});
   const latest=await api.getLibrary();
   setGames(latest.games);setRevision(latest.revision);
   setSelected(latest.games.find(game=>game.id===selected.id)??updated);if(history.current.at(-1)?.id===selected.id && !history.current.at(-1)?.editing){history.current.pop();setHistoryCount(history.current.length)}setEditing(false);
   notify('saved-'+updated.id,updated.name,tr('Zapisano ustawienia gry.'));
  })}finally{setSaving(false)}
 }
 useEffect(()=>{
  if(!prefs.metadata||!api||!selected||selected.steam||steamAutoAttempted.current.has(selected.id))return;
  const game=selected;steamAutoAttempted.current.add(game.id);
  void (async()=>{try{const matches=await api.searchSteamGames(game.name);const exact=matches.filter(item=>item.name.trim().toLocaleLowerCase()===game.name.trim().toLocaleLowerCase());if(exact.length!==1)return;const steam=await api.getSteamGame(exact[0].appId);if(!steam||steam.type!=='game')return;const latest=await api.getLibrary();const found=latest.games.find(item=>item.id===game.id);if(!found||found.steam||found.name!==game.name)return;await api.saveLibrary({revision:latest.revision,games:latest.games.map(item=>item.id===game.id?{...item,steam}:item)});await refresh();setSelected(item=>item?.id===game.id&&!item.steam?{...item,steam}:item);notify(`steam-auto-${game.id}`,tr("Grafika gry dodana"),`Dopasowano ${steam.name} ze Steam.`)}catch{/* Brak pewnego dopasowania nie blokuje korzystania z gry. */}})();
 },[selected?.id,selected?.steam,prefs.metadata]);

 useEffect(()=>{if(!api||!selected?.launchScript)return;let cancelled=false;void api.getScriptProfile(selected.id).then(result=>{if(!cancelled)setProfile(result)}).catch(()=>{});return ()=>{cancelled=true}},[selected?.id,selected?.launchScript]);

 const diagnosis=api&&current&&<LaunchDiagnosis key={current.id} api={api} game={current} compact={detailTab==='overview'}
   revision={checkRevision} running={!!launching[current.id]} onEdit={openEdit}
   onDetails={()=>{remember();setDetailTab('diagnostics')}} onGraphics={()=>{remember();setDetailTab('reshade')}}
   onRefresh={()=>{setLogs(null);setCheckRevision(n=>n+1)}}/>;
 async function checkLocalVersion(id:string) {
  if(!api)return;
  const result=await api.detectGameVersion(id);
  if(!result)return;
  const latest=await api.getLibrary();
  const game=latest.games.find(g=>g.id===id);
  // Older libraries did not record provenance. Preserve those values like manual edits.
  if(!game || game.executable!==current?.executable || (game.installedVersion && (!game.versionSource || game.versionSource==='manual')))return;
  if(game.installedVersion===result.version && game.versionSource===result.source && (!result.loggedAt || result.loggedAt===game.versionDate))return;
  await api.saveLibrary({revision:latest.revision,games:latest.games.map(g=>g.id===id?
    {...g,installedVersion:result.version,versionSource:result.source,versionDate:result.loggedAt??Date.now()}:g)});
  await refresh();
 }
 useEffect(()=>{
   if(current && (!current.installedVersion || (current.versionSource && current.versionSource!=='manual')))
     void checkLocalVersion(current.id).catch(()=>{});
 },[current?.id,current?.executable,current?.versionSource==='manual',current?.installedVersion==='']);



 useEffect(()=>{
  if(!prefs.hltb || !api || !selected || editing || current?.hltb || !games.some(g=>g.id===selected.id) || hltbAttempted.current.has(selected.id)) return;
  const id=selected.id, name=selected.name; let cancelled=false;
  hltbAttempted.current.add(id);setHltbLoading(id);setHltbUnavailable(null);
  const normalize=(text:string)=>text.normalize('NFKC').trim().toLocaleLowerCase();
  api.searchHltb(name).then(async results=>{
   if(cancelled)return;
   const exact=results.filter(item=>normalize(item.name)===normalize(name));
   if(exact.length===1){const latest=await api.getLibrary();if(cancelled)return;const game=latest.games.find(g=>g.id===id);if(game&&!game.hltb){await api.saveLibrary({revision:latest.revision,games:latest.games.map(g=>g.id===id?{...g,hltb:{...exact[0],checkedAt:new Date().toISOString()}}:g)});await refresh()}}
   else if(!cancelled)setHltbUnavailable(id);
  }).catch(()=>{if(!cancelled)setHltbUnavailable(id)}).finally(()=>{if(!cancelled)setHltbLoading(null)});
  return ()=>{cancelled=true;hltbAttempted.current.delete(id)};
 },[prefs.hltb,selected?.id,editing,current?.hltb?.id]);

 const pick=(g:Game)=>{setSettingsOpen(false);setDetailTab('overview');setProfile(null);setLogs(null);setTimeEditing(false);if(settingsOpen || selected?.id!==g.id || editing)remember();setSelected(g);setSteamMessage('');setEditing(false);setError('')};
 return <main className="app-shell">
  {api?.portable&&<dialog ref={portableDialog} className="leave-editor" aria-labelledby="portable-title">
    <h2 id="portable-title">WineRift · Flatpak</h2>
    <p>{language==='pl'?'Skopiuj folder gry do poniższego katalogu i ponownie kliknij Dodaj grę.':'Copy your game folder here and click Add game again.'}</p>
    <code style={{overflowWrap:'anywhere'}}>{portable?.root}</code>
    <p>{language==='pl'?'Tylko zaufane gry offline. Gry mają osobne prefixy, ale współdzielą dane aplikacji bez Firejaila.':'Trusted offline games only. Games have separate prefixes but share app data without Firejail.'}</p>
    {portable?.files.map(file=><button key={file} className="secondary" style={{display:'block',marginBottom:8,overflowWrap:'anywhere',whiteSpace:'normal'}} onClick={async()=>{
      portableDialog.current?.close();
      try{await api.portable!.add(file);await refresh()}catch(e){setError(localizeError(e))}
    }}>{file}</button>)}
    <button className="secondary" onClick={()=>portableDialog.current?.close()}>{language==='pl'?'Zamknij':'Close'}</button>
  </dialog>}
  <dialog ref={leaveDialog} className="leave-editor" aria-labelledby="leave-title" onCancel={()=>setLeave(null)}>
    <h2 id="leave-title">{tr('Niezapisane zmiany')}</h2>
    <p>{tr('Jeśli wyjdziesz teraz, utracisz zmiany w ustawieniach gry.')}</p>
    <div className="delete-actions">
      <button onClick={()=>{leaveDialog.current?.close();setLeave(null)}}>{tr('Wróć do edycji')}</button>
      <button onClick={()=>{leaveDialog.current?.close();setLeave(null);setSelected(current);leave?.()}}>{tr('Wyjdź bez zapisywania')}</button>
    </div>
  </dialog>
  <div className="toast-stack" aria-label={tr("Powiadomienia")}>{importMessage&&<div className={`status-toast ${importError?'status-toast-error':importBusy?'status-toast-busy':'status-toast-success'}`} role={importError?'alert':'status'}><span className="status-toast-icon" aria-hidden="true">{importBusy?'':importError?'!':'✓'}</span><div className="status-toast-content"><strong>{importBusy?tr("Importowanie gier"):importError?tr("Błąd importu"):tr("Import zakończony")}</strong><p>{importMessage}</p></div>{!importBusy&&<button className="status-toast-close" aria-label={tr("Zamknij powiadomienie")} onClick={()=>setImportMessage('')}>×</button>}</div>}{Object.entries(launching).map(([id,state])=><div className={`status-toast ${state==='starting'?'status-toast-busy':'status-toast-tracking'}`} role="status" key={id}><span className="status-toast-icon" aria-hidden="true">{state==='starting'?'':'●'}</span><div className="status-toast-content"><strong>{state==='starting'?tr("Uruchamianie gry"):tr("Pomiar czasu gry")}</strong><p>{games.find(g=>g.id===id)?.name||'Gra'}: {state==='starting'?tr("trwa uruchamianie…"):tr("pomiar trwa. Czas zapisze się po zakończeniu gry.")}</p></div></div>)}{notices.map(notice=><div className={`status-toast status-toast-${notice.kind}`} role={notice.kind==='error'?'alert':'status'} key={notice.id}><span className="status-toast-icon" aria-hidden="true">{notice.kind==='error'?'!':'✓'}</span><div className="status-toast-content"><strong>{notice.title}</strong><p>{notice.message}</p></div><button className="status-toast-close" aria-label={tr("Zamknij powiadomienie")} onClick={()=>setNotices(current=>current.filter(item=>item.id!==notice.id))}>×</button></div>)}</div>
  <aside className="sidebar"><div className="brand"><img className="brand-icon" src="./icon.png" alt=""/><div><strong>WINERIFT</strong><small>{t('collection')}</small></div></div><button className="nav-all" onClick={()=>navigate(()=>library(false))}><Grid3X3 size={16} aria-hidden/>{t('library')}<span>{games.length}</span></button><button className={`nav-favorites ${favoritesOnly&&!selected?'active':''}`} onClick={()=>navigate(()=>library(true))}><Star size={16} aria-hidden/>{t('favorites')}<span>{games.filter(g=>g.favorite).length}</span></button><button className={`nav-favorites nav-stats ${showStats?'active':''}`} aria-current={showStats?'page':undefined}
    onClick={()=>navigate(()=>{if(showStats)return;remember();setSelected(null);setEditing(false);setSettingsOpen(false);setFavoritesOnly(false);setDetailTab('stats');setError('')})}>
    <ChartColumn size={16} aria-hidden/>{tr('Statystyki')}</button><div className="sidebar-heading">{t('yourGames')} <button title={tr("Dodaj grę")} onClick={()=>navigate(()=>{if(editing)setSelected(current);void addGame()})}>＋</button></div><input className="sidebar-search" placeholder={t('search')} value={query} onChange={e=>setQuery(e.target.value)}/><div className="game-list">{matches.map(g=><button key={g.id} className={`game-row ${current?.id===g.id?'active':''} ${g.favorite?'game-row-favorite':''}`} onClick={()=>navigate(()=>pick(g))}>{artwork(g,'headerImage')?<img src={artwork(g,'headerImage')} alt=""/>:<span className="mini-placeholder">🎮</span>}<span className="game-row-name">{g.name}</span>{g.favorite&&<span className="game-row-star" aria-label={tr("Ulubiona")}>★</span>}</button>)}</div><div className="import-area"><button className="import" disabled={importBusy} onClick={importGames}>{importBusy?tr("◌　Importowanie…"):`＋　${t('importGames')}`}</button><button className={`settings-nav ${settingsOpen?'active':''}`} onClick={()=>navigate(()=>{if(!settingsOpen){remember();setSettingsOpen(true);setError('')}})}>⚙　{t('settings')}</button></div></aside>
  <section className="content"><div className="topbar"><button aria-label={tr("Wstecz")} title={tr("Wstecz")} disabled={!historyCount} onClick={()=>navigate(back)}>‹</button><button aria-label={tr("Dalej")} title={tr("Dalej")} disabled={!forwardCount} onClick={()=>navigate(forward)}>›</button><nav className="breadcrumbs" aria-label={language==='en'?'Breadcrumb':tr("Ścieżka nawigacji")}><button type="button" className="breadcrumb-link" onClick={()=>navigate(()=>library(false))} aria-current={!settingsOpen&&!selected&&!showStats&&!favoritesOnly?'page':undefined}>{t('library')}</button>{settingsOpen?<><span className="breadcrumb-separator" aria-hidden="true">/</span><span className="breadcrumb-current" aria-current="page">{t('settings')}</span></>:selected?<><span className="breadcrumb-separator" aria-hidden="true">/</span>{editing||detailTab!=='overview'?<button type="button" className="breadcrumb-link breadcrumb-game" onClick={()=>navigate(()=>{remember();setSelected(current);setEditing(false);setDetailTab('overview')})}>{selected.name}</button>:<span className="breadcrumb-current breadcrumb-game" aria-current="page">{selected.name}</span>}{(editing||detailTab!=='overview')&&<><span className="breadcrumb-separator" aria-hidden="true">/</span><span className="breadcrumb-current" aria-current="page">{editing?t('settings'):detailTab==='mods'?tr('Mody'):detailTab==='stats'?tr('Statystyki'):detailTab==='updates'?tr('Aktualizacje'):detailTab==='completion'?tr('Czas ukończenia'):detailTab==='saves'?tr('Zapisy'):detailTab==='diagnostics'?tr('Diagnostyka'):'ReShade'}</span></>}</>:showStats?<><span className="breadcrumb-separator" aria-hidden="true">/</span><span aria-current="page">{tr('Statystyki')}</span></>:favoritesOnly?<><span className="breadcrumb-separator" aria-hidden="true">/</span><span className="breadcrumb-current" aria-current="page">{t('favorites')}</span></>:null}</nav><div className="top-spacer"/></div>
  {savedGameId && refreshFailure && <div className="error global-error" role="alert">
    {tr("Gra zapisana. Nie udało się odświeżyć biblioteki.")} {refreshFailure}{' '}
    <button className="secondary" onClick={()=>showSavedGame(savedGameId)}>{tr("Odśwież bibliotekę")}</button>
  </div>}
  {!api&&<p className="error">{tr("Uruchom aplikację w Electronie, aby korzystać z biblioteki.")}</p>}{error&&<p className="error global-error" role="alert">{error}</p>}
  {api&&root&&!prefs.configured&&!settingsOpen&&<Integrations artStatus={artStatus} api={api.privacy} value={prefs} change={setPrefs} clear={()=>{loadedArt.current.clear();setArtStatus('');setCachedImages({})}}/>}
  {settingsOpen ? <div className="settings-view"><div className="content-heading"><div className="eyebrow">WINERIFT</div><h1>{t('settings')}</h1><p>{t('settingsIntro')}</p></div>{api&&root&&<Integrations artStatus={artStatus} api={api.privacy} value={prefs} change={setPrefs} clear={()=>{loadedArt.current.clear();setArtStatus('');setCachedImages({})}}/>}<section className="settings-panel"><h2>{t('appearance')}</h2><label htmlFor="app-theme">{t('theme')}</label><p>{t('themeHelp')}</p><select id="app-theme" value={theme} onChange={event=>setTheme(event.target.value as 'dark'|'light')}><option value="dark">{t('dark')}</option><option value="light">{t('light')}</option></select></section><section className="settings-panel"><h2>{t('language')}</h2><label htmlFor="app-language">{t('languageHelp')}</label><select id="app-language" value={language} onChange={event=>{const next=event.target.value as Language;localStorage.setItem('wine-library-language',next);setLanguage(next)}}>{languages.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}</select></section>{api&&<RuntimeManager api={api.runtimes}/>}{api&&<SaveBackups api={api.saves}/>}</div> : showStats ? <div className="library-view"><PlayStats games={games} language={language} onGame={id=>{
   const game=games.find(g=>g.id===id);
   if(game){pick(game);setDetailTab('stats')}
 }}/></div> : !selected ? <div className="library-view"><div className="library-title">
    <div className="rift-brand">
     <div className="rift-label" lang="en">Open source</div>
     <h1>Wine<span>Rift</span></h1>
     <p>{tr("Twoja biblioteka gier Windows na Linuksie")}</p>
    </div>
    <div className="library-actions"><p>{libraryCount(language,games.length)}</p><button className="secondary" onClick={()=>navigate(()=>{if(editing)setSelected(current);void addGame()})}>{tr("＋ Dodaj grę")}</button></div></div><div className="section-label library-toolbar">
    <div>{favoritesOnly?tr("ULUBIONE GRY"):tr("WSZYSTKIE GRY")} <span>{visibleGames.length}</span></div>
    <LibrarySortMenu value={sortMode} onChange={mode=>{
      setSortMode(mode);
      localStorage.setItem('wine-library-sort',mode);
    }}/>
  </div><div className="library-games">{favoritesOnly&&!games.some(g=>g.favorite)&&<p className="favorites-empty">{tr("Nie masz jeszcze ulubionych gier. Otwórz grę i kliknij gwiazdkę, aby ją dodać.")}</p>}<div className="grid">{visibleGames.map(g=><GameHover key={g.id} game={g} getScriptProfile={api?.getScriptProfile} inspect={api?.reshade.inspect}>{overlay=><button className={`card ${g.favorite?'card-favorite':''}`} onClick={()=>navigate(()=>pick(g))}><div className="poster">{coverUpdates[g.id]&&!launching[g.id]&&<span className="cover-update" title={coverUpdates[g.id]}>↑ {tr("Nowsza wersja")}</span>}{g.favorite&&<span className="favorite-badge" aria-label={tr("Ulubiona")}>★</span>}{artwork(g,'portraitImage')?<img src={artwork(g,'portraitImage')} alt="" onError={e=>{e.currentTarget.style.display='none'}}/>:<div className="poster-placeholder">🎮<span>{g.name}</span></div>}{launching[g.id]&&<small className="launch-status">● {tr("Uruchomiono")}</small>}{overlay}</div><strong>{g.name}</strong></button>}</GameHover>)}</div></div></div>
  : editing ? <div className="edit-view"><div className="eyebrow">{tr("USTAWIENIA")}</div><h1>{tr("Konfiguracja gry")}</h1><div className="edit-card"><div className="field-grid">{(['name','executable','launchScript','workingDir','installDir'] as const).map((field,i)=><label key={field}>{[tr("Nazwa"),tr("Plik EXE"),tr("Skrypt uruchamiania"),tr("Katalog roboczy"),tr("Katalog instalacji")][i]}<input value={selected[field]??''} onChange={e=>setSelected({...selected,[field]:e.target.value})}/>{field==='executable'&&<button type="button" className="time-edit" onClick={async()=>{try{const file=await api?.chooseExecutable();if(file)setSelected(current=>current?{...current,executable:file}:current)}catch(e){setError(localizeError(e))}}}>{tr("Wybierz plik EXE…")}</button>}</label>)}</div><div className="firejail-toggle"><label className="check"><input type="checkbox" checked={!!selected.firejail?.enabled} onChange={e=>setSelected({...selected,firejail:{...selected.firejail,enabled:e.target.checked}})}/>{tr("Włącz Firejail")}</label><FirejailHelp/></div>{selected.firejail?.enabled&&<div className="field-grid"><label>{tr("Katalog prywatny")}<input value={selected.firejail.privateDir??''} onChange={e=>setSelected({...selected,firejail:{...selected.firejail!,privateDir:e.target.value}})}/></label></div>}{selected.firejail?.enabled&&<label className="check network-setting"><input type="checkbox" checked={selected.firejail.network!==false} onChange={e=>setSelected({...selected,firejail:{...selected.firejail!,network:e.target.checked}})}/><span>{tr("Dostęp do sieci")}<small>{tr("Włącz, jeśli gra potrzebuje połączenia z internetem.")}</small></span></label>}<label className="check network-setting fps-setting"><input type="checkbox" checked={selected.showFps===true} onChange={event=>setSelected({...selected,showFps:event.target.checked})}/><span>{tr('Pokaż FPS')}<small>{selected.launchScript?tr('MangoHud dla Vulkan. Skrypt gry może nadpisać to ustawienie.'):tr('MangoHud wyświetli licznik w lewym górnym rogu przy następnym uruchomieniu.')}</small></span></label><div className="wizard-runtimes"><h3>{tr("Środowisko uruchamiania")}</h3>{selected.launchScript?<><p>{tr("Środowisko jest ustawione w skrypcie uruchamiania.")}</p><p><strong>{profile?.runtime==='proton'?'Proton':profile?.runtime==='wine'?'Wine':tr("Nie udało się ustalić środowiska")}</strong></p><p>{tr("Aby zmienić środowisko tej gry, zmień jej skrypt uruchamiania.")}</p></>:<><p>{tr("Wybierz wykryte środowisko używane do uruchomienia gry.")}</p>{runtimeError&&<p className="error">{runtimeError}</p>}<label>{selected.runtimeKind==='proton'?'Proton':'Wine'}<select value={selected.runtimeKind==='proton'?selected.protonPath??'':selected.wineBinary??''} onChange={e=>setSelected(selected.runtimeKind==='proton'?{...selected,protonPath:e.target.value}:{...selected,wineBinary:e.target.value})}>{!runtimes.some(item=>item.kind===(selected.runtimeKind??'wine')&&item.path===(selected.runtimeKind==='proton'?selected.protonPath:selected.wineBinary))&&<option value={(selected.runtimeKind==='proton'?selected.protonPath:selected.wineBinary)??''}>{(selected.runtimeKind==='proton'?selected.protonPath:selected.wineBinary)||tr('Środowisko nieustalone')}</option>}{(selected.runtimeKind==='proton'?runtimes.filter(item=>item.kind==='proton'):runtimes.filter(item=>item.kind==='wine')).map(item=><option key={item.path} value={item.path} disabled={item.kind==='proton'&&isHomeProtonRuntime(item.path)}>{item.label}{item.kind==='proton'&&isHomeProtonRuntime(item.path)?` — ${tr('Niedostępny w Firejail')}`:''}</option>)}</select></label>{selected.runtimeKind==='proton'&&selected.protonPath&&isHomeProtonRuntime(selected.protonPath)&&<p className="wizard-runtime-note">{tr("Proton z katalogu domowego nie jest obecnie dostępny, ponieważ Firejail nie udostępnia go bezpiecznie. Wybierz wykryty Proton z /media.")}</p>}<p>{selected.runtimeKind==='proton'?tr("Compatdata Proton"):tr("Prefix Wine")}<br/><code>{selected.runtimeKind==='proton'?selected.protonCompatDataPath??'':selected.winePrefix??''}</code></p></>}</div><ProfileTemplates key={selected.id} install={current?.wizardManaged&&!current.launchScript&&current.firejail?.enabled&&current.runtimeKind!=='proton'&&current.wineBinary===selected.wineBinary&&current.winePrefix===selected.winePrefix&&current.firejail.privateDir===selected.firejail?.privateDir?api!.installDependency:undefined} onInstalled={()=>setCheckRevision(n=>n+1)} inspect={api!.checkDependencies} game={selected} runtime={profile?.runtime} profiles={profiles} onSaveProfiles={next=>{if(profileStore.error)throw new Error(tr("Nie można odczytać istniejących profili. Nie zostaną nadpisane."));localStorage.setItem('wine-launch-profiles-v1',JSON.stringify(next));setProfiles(next)}} onApply={game=>setSelected({...selected,...game})}/>{prefs.metadata?<SteamSearch images={prefs.images} key={selected.id} initialQuery={selected.name} search={q=>api!.searchSteamGames(q)} onChoose={chooseSteam}/>:<p>{tr("Wyszukiwanie Steam jest wyłączone w ustawieniach.")}</p>}{selected.steam&&<p>{tr("Wybrano:")} {selected.steam.name}</p>}{steamMessage&&<p role="status">{steamMessage}</p>}{dirty&&<div className="edit-savebar">
    <span role="status">{!selected.name.trim()?tr('Wpisz nazwę gry'):tr('Niezapisane zmiany')}</span>
    <button type="button" disabled={saving} onClick={()=>{setSelected(current);setError('')}}>{tr('Cofnij zmiany')}</button>
    <button type="button" className="primary save" aria-keyshortcuts="Control+S" disabled={saving||!selected.name.trim()} onClick={save}>
      <Save size={16}/>{saving?tr('Zapisywanie…'):tr('Zapisz zmiany')}<kbd>Ctrl+S</kbd>
    </button>
  </div>}</div></div>
  : <div className="game-view"><div className="hero" style={artwork(selected,'heroImage')?{backgroundImage:`linear-gradient(90deg,rgba(13,20,30,.97),rgba(13,20,30,.35)),linear-gradient(0deg,#101820,transparent 65%),url("${artwork(selected,'heroImage')}")`}:undefined}><div className="hero-content"><div className="eyebrow">{tr("TWOJA BIBLIOTEKA")}</div><h1>{selected.name}</h1><p>{selected.launchScript ? (profile?.runtime==='proton'?'Proton':profile?.runtime==='wine'?'Wine':tr("Środowisko nieustalone")) : selected.executable?(selected.runtimeKind==='proton'?'Proton':'Wine'):tr("Środowisko nieustalone")} <span>•</span> {selected.launchScript?tr("Własny skrypt"):selected.firejail?.enabled?'Firejail':tr("Gra lokalna")}</p></div></div><div className="game-toolbar">{launching[selected.id]==='running'||launching[selected.id]==='stopping'?
    <button className="force-stop" disabled={launching[selected.id]==='stopping'} onClick={()=>forceStop(selected.id)}>
      <span aria-hidden="true">■</span> {launching[selected.id]==='stopping'?tr("Zatrzymywanie…"):tr("Wymuś zatrzymanie")}
    </button>:
    <button className="play" disabled={!!launching[selected.id]} onClick={()=>launch(selected)}>{launching[selected.id]==='starting'?tr("URUCHAMIANIE…"):tr("▶　 GRAJ")}{supportsMods&&modCount>0&&<small> · {tr('Mody')} {modCount}</small>}</button>}<div className="stat"><small>{tr("CZAS GRY")}</small><strong>{Math.floor(((current?.playtimeSeconds??0)/60))} min</strong><button className="time-edit" onClick={()=>{setTimeMinutes(String(Math.floor((current?.playtimeSeconds??0)/60)));setTimeEditing(!timeEditing)}}>{tr("Zmień")}</button></div>{launching[selected.id]==='running'&&!modCount&&<button className="icon-button" onClick={()=>api&&act(()=>api.stopPlaytime(selected.id))}>{tr("Zakończ pomiar")}</button>}<div className="game-actions">
    <button className="favorite-button" disabled={favoriteBusy} aria-pressed={!!selected.favorite} onClick={()=>toggleFavorite(selected)}>
      <Star size={16} fill={selected.favorite?'currentColor':'none'} aria-hidden="true"/>
      {selected.favorite?tr('W ulubionych'):tr('Dodaj do ulubionych')}
    </button>
    <button className="icon-button" onClick={openEdit}>
      <Settings size={16} aria-hidden="true"/>{tr("Ustawienia")}
    </button>
  </div></div>{timeEditing&&<div className="time-form"><label>{tr("Czas gry w minutach")} <input type="number" min="0" step="1" value={timeMinutes} onChange={e=>setTimeMinutes(e.target.value)}/></label><button className="secondary" onClick={()=>saveTime(selected)}>{tr("Zapisz czas")}</button><button className="secondary" onClick={()=>setTimeEditing(false)}>{tr("Anuluj")}</button></div>}
  <div className="game-navigation">
  {api && current?.wizardManaged && !current.launchScript && <LaunchCheck
    key={current.id} revision={checkRevision} id={current.id} inspect={api.inspectLaunch}
    running={!!launching[current.id]} repair={()=>repairExecutable(current.id)}
    onRecheck={()=>setCheckRevision(n=>n+1)}/>}
  {api && current?.wizardManaged && !current.launchScript && !!current.dependencies?.length &&
    <div className="launch-dependencies"><ProfileRequirements id={current.id} selected={current.dependencies} inspect={api.checkDependencies} revision={checkRevision}/></div>}
  <div className="detail-tabs"   role="tablist" aria-label={tr("Sekcje gry")}>{([['overview',tr("Przegląd")],['stats',tr('Statystyki')],['updates',tr("Aktualizacje")],['completion',tr("Czas ukończenia")],['reshade','ReShade'],['mods',tr('Mody')],['saves',tr('Zapisy')],['diagnostics',tr("Diagnostyka")]] as const).filter(([id])=>id!=='mods'||supportsMods).map(([id,label])=><button key={id} role="tab"  aria-selected={detailTab===id} className={detailTab===id?'active':''} onClick={()=>{if(detailTab!==id){remember();setDetailTab(id)}}}>{label}</button>)}</div></div><div className="detail-layout"><div className="detail-main">
{detailTab==='overview'&&<>{diagnosis}<div className="content-heading"><div><div className="eyebrow">{tr("BIBLIOTEKA")}</div><h2>{tr("Twoja gra")}</h2></div></div><div className="overview-cards"><button className="overview-card" onClick={()=>{remember();setDetailTab('updates')}}><span className="overview-icon">◷</span><small>{tr("WERSJA GRY")}</small><strong>{current?.installedVersion||tr("Nie ustalono")}</strong><span>{tr("Aktualizacje i wersja")}　↗</span></button><button className="overview-card" onClick={()=>{remember();setDetailTab('completion')}}><span className="overview-icon">◴</span><small>{tr("CZAS UKOŃCZENIA")}</small><strong>{current?.hltb?.mainStoryHours?`${current.hltb.mainStoryHours} ${tr('godz.')} · ${tr('fabuła')}`:current?.hltb?.mainExtraHours?`${current.hltb.mainExtraHours} ${tr('godz.')} · ${tr('z dodatkami')}`:current?.hltb?.completionistHours?`${current.hltb.completionistHours} ${tr('godz.')} · 100%`:prefs.hltb&&hltbLoading===selected.id?tr("Wyszukiwanie…"):prefs.hltb&&hltbUnavailable===selected.id?tr("Sprawdź dopasowanie"):current?.hltb?tr("Brak czasu w serwisie"):tr("Brak danych")}</strong><span>HowLongToBeat　↗</span></button><button className="overview-card" onClick={()=>{remember();setDetailTab('reshade')}}><span className="overview-icon">✧</span><small>{tr("EFEKTY GRAFICZNE")}</small><strong>ReShade</strong>{api&&<ReShadeStatusBadge gameId={selected.id} executable={selected.executable} hasLaunchScript={!!selected.launchScript} inspect={api.reshade.inspect} getScriptProfile={api.getScriptProfile}/>}<span>{tr("Presety i ustawienia")}　↗</span></button></div><div className="overview-about"><div><small>{tr("SPOSÓB URUCHAMIANIA")}</small><p>{selected.launchScript?tr("Własny skrypt"):selected.executable?(selected.runtimeKind==='proton'?'Proton':'Wine'):tr('Nie skonfigurowano')}</p></div><div><small>{tr("ŹRÓDŁO DANYCH")}</small><p>{current?.steam?'Steam · SteamDB':tr("Gra lokalna")}</p></div></div></>}
{detailTab==='mods'&&api&&supportsMods&&<GameMods key={selected.id} api={api.mods} id={selected.id} running={!!launching[selected.id]}
  changed={()=>setModRevision(n=>n+1)} backup={()=>api.saves.change(selected.id,'backup')} vanilla={()=>launch(selected,true)}/>}
{detailTab==='stats'&&<PlayStats key={selected.id} games={[current??selected]} language={language}/>}
{detailTab==='saves'&&api&&<SaveBackups key={selected.id} gameId={selected.id} api={api.saves}/>}
{detailTab==='updates'&&<><div className="content-heading"><div><div className="eyebrow">{tr("POSTĘPY I ZMIANY")}</div><h2>{tr("Aktualizacje")}</h2></div></div><GameUpdates enabled={prefs.news} cache={prefs.cache} key={selected.id+'-'+current?.steam?.appId} gameId={selected.id} source={current?.versionSource} versionDate={current?.versionDate} checkLocal={()=>checkLocalVersion(selected.id)} appId={current?.steam?.appId} version={current?.installedVersion} onSave={value=>saveVersion(selected.id,value)} getNews={id=>api!.getSteamNews(id)} openLink={url=>api!.openExternalLink(url)}/></>}
{detailTab==='completion'&&<HowLongToBeat enabled={prefs.hltb} key={`hltb-${prefs.hltb}-${selected.id}`} gameId={selected.id} gameName={selected.name} match={current?.hltb} search={q=>api!.searchHltb(q)} choose={match=>saveHltb(selected.id,match)} open={url=>api!.openExternalLink(url)}/>}
{detailTab==='reshade'&&<ReshadeSettings key={selected.id} game={selected} api={api!.reshade} getScriptProfile={api!.getScriptProfile} openEdit={openEdit}/>}
{detailTab==='diagnostics'&&<section className="diagnostics"><div className="content-heading"><div className="eyebrow">{tr("ROZWIĄZYWANIE PROBLEMÓW")}</div><h2>{tr("Diagnostyka")}</h2><p>{tr("Sprawdź konfigurację i ostatnie uruchomienie.")}</p></div>{diagnosis}<div className="diagnostics-card"><div className="diagnostics-card-heading"><span className="diagnostics-icon" aria-hidden="true">⌁</span><div><h3>{tr("Ścieżka uruchamiania")}</h3><p>{tr("Plik używany do uruchomienia gry")}</p></div></div><div className="diagnostics-path">{selected.launchScript||selected.executable||tr("Brak ścieżki uruchamiania")}</div></div><div className="diagnostics-card"><div className="diagnostics-card-heading"><span className="diagnostics-icon" aria-hidden="true">⚙</span><div><h3>{tr("Profil skryptu")}</h3><p>{tr("Odczytaj ustawienia bez uruchamiania skryptu.")}</p></div></div>{selected.launchScript?<button className="diagnostics-button" onClick={()=>api&&act(async()=>setProfile(await api.getScriptProfile(selected.id)))}>{tr("Pokaż ustawienia skryptu")} <span aria-hidden="true">→</span></button>:<p className="diagnostics-empty">{tr("Ta gra nie używa osobnego skryptu.")}</p>}{profile&&<ScriptProfilePreview profile={profile}/>}</div><div className="diagnostics-card"><div className="diagnostics-card-heading"><span className="diagnostics-icon" aria-hidden="true">≡</span><div><h3>{tr("Log uruchamiania")}</h3><p>{tr("Sprawdź informacje z ostatniego uruchomienia gry.")}</p></div></div><button className="diagnostics-button" disabled={logBusy} onClick={()=>showLogs(selected)}>{logBusy?'Odczytywanie…':tr("Pokaż log")} <span aria-hidden="true">→</span></button>{logs&&<div className="logs">{logs.length ? logs.map((log,index)=><div className="diagnostics-log" key={index}><h3>{log.source}</h3><pre>{log.text}</pre></div>) : <p className="diagnostics-empty">{tr("Brak dostępnych danych logu dla tej gry.")}</p>}</div>}</div><p className="diagnostics-note">{tr("Czas gry opiera się na obserwacji grupy procesów; niektóre gry mogą wymagać ręcznej korekty.")}</p></section>}
</div><div className="detail-side"><div className="side-card"><h2>{tr("O GRZE")}</h2><div className="side-fact"><span>{t('library')}</span><strong>{tr("Lokalna")}</strong></div><div className="side-fact"><span>{tr("Uruchamianie")}</span><strong>{selected.launchScript?tr("Skrypt"):'Wine'}</strong></div>{current?.steam&&<div className="side-fact"><span>Steam AppID</span><strong>{current.steam.appId}</strong></div>}</div><h2>{tr("ODNOŚNIKI I ZARZĄDZANIE")}</h2>{current?.steam?<><button className="side-link" onClick={()=>api&&act(()=>api.openExternalLink(current.steam!.steamUrl))}>{tr("Strona Steam")} <span>↗</span></button><button className="side-link" onClick={()=>api&&act(()=>api.openExternalLink(current.steam!.steamDbUrl))}>SteamDB <span>↗</span></button></>:<button className="side-link" onClick={openEdit}>{tr("Połącz ze Steam")} <span>↗</span></button>}<button className="side-link" onClick={openEdit}>{tr("Konfiguracja gry")} <span>›</span></button><button className="side-link muted" onClick={()=>setDeleting(true)}>{tr("Usuń grę")} <span>›</span></button></div></div></div>}
  {wizardOpen&&api&&root&&<AddGameWizard defaultRoot={root}
    onListInstallations={api.listInstallations}
    onDiscardInstallation={api.discardInstallation}
    onOpenInstallLog={api.openInstallLog}
    runtimeOptions={runtimes.map(item=>({id:item.path,name:item.label+(item.path==='/usr/local/bin/wine'?' '+tr("(domyślne)"):''),kind:item.kind,supported:!(item.kind==='proton'&&isHomeProtonRuntime(item.path)),note:item.kind==='proton'&&isHomeProtonRuntime(item.path)?tr("Proton z katalogu domowego nie jest obecnie dostępny, ponieważ Firejail nie udostępnia go bezpiecznie. Wybierz wykryty Proton z /media."):undefined}))} onClose={()=>setWizardOpen(false)} onChooseExecutable={async()=>await api.chooseExecutable()??undefined} onChooseDirectory={async()=>await api.chooseWizardDirectory()??undefined} onStopInstaller={()=>api.stopInstaller()} onInstall={async(config,report)=>{let installing=false;report('prefix','running',config.runtimeKind==='proton'?tr("Przygotowywanie środowiska Proton…"):tr("Przygotowywanie prefixu Wine…"));const off=api.onInstallerStage(stage=>{
        if(typeof stage==='object'){
          const message=stage.helpers?tr('Oczekiwanie na zamknięcie usług Wine'):tr('Instalator czeka na zakończenie procesów');
          report('install','running',message+' — '+stage.processes);
          return;
        }
        installing=true;report('prefix','done');report('firejail','done',config.network?tr("Sieć włączona."):tr("Sieć wyłączona."));report('install','running',tr("Instalator jest uruchomiony. Dokończ instalację w jego oknie."));});try{const result=await api.prepareInstallerGame(config);if(result.interrupted)report('install','skipped');else report('install','done',tr("Proces instalatora zakończony. Wskaż plik EXE gry."));return result}catch(e){report(installing?'install':'prefix','error',localizeError(e));throw e}finally{off()}}}
    onFinishInstall={async(context,executable,report)=>{
      report('configure','running',tr("Zapisywanie gry w bibliotece…"));
      let result;
      try {
        result=await api.finishInstallerGame({contextId:context.contextId,executable});
      } catch(e) {
        report('configure','error',localizeError(e));
        throw e;
      }
      report('configure','done');
      await showSavedGame(result.gameId);
      return {completed:true};
    }}
    onCreate={async(config,report)=>{
      const preparing=config.runtimeKind==='proton'?tr("Przygotowywanie środowiska Proton…"):tr("Przygotowywanie prefixu Wine w Firejail…");
      report('prefix','running',tr("Sprawdzanie plików gry…"));
      const off=api.onInstallerStage(stage=>{
        if(typeof stage==='number') report('prefix','running',tr("Kopiowanie gry")+' '+stage+'%');
        if(stage==='prefix') report('prefix','running',preparing);
      });
      let result;
      try {
        result=await api.prepareExistingGame(config);
      } catch(e) {
        report('prefix','error',localizeError(e));
        throw e;
      } finally { off(); }
      report('prefix','done');
      report('firejail','done',config.network?tr("Sieć włączona."):tr("Sieć wyłączona."));
      if(result.copied) report('install','done',tr("Utworzono osobną kopię gry."));
      else report('install','skipped',tr("Pliki istniejącej gry pozostają na miejscu."));
      await showSavedGame(result.gameId);
      return {completed:true};
    }}
  />}
  {selected&&deleting&&<DeleteGameDialog key={selected.id} game={current ?? selected} onClose={()=>setDeleting(false)} onDelete={async request=>{if(!api)throw new Error(tr("Aplikacja jest niedostępna."));const result=await api.deleteGame(request);if(result.cancelled)return;if(result.removed){setDeleting(false);setSelected(null);await refresh()}}}/>}
  </section></main>
}
createRoot(document.getElementById('root')!).render(<App/>);
