import {useEffect,useState} from 'react';
import {Archive,FolderOpen,RefreshCw,History,RotateCcw} from 'lucide-react';
import {tr,localizeError} from './i18n';
import './save-backups.css';

type Scan={folder:string;files:{path:string;size:number;mtime:number}[]};
type Backup={id:string;gameName:string;created:number;count:number;size:number;reason:'manual'|'restore'|'delete'|'damaged'};
type Action='choose'|'clear'|'backup'|'restore';
export type SaveAPI={
  scan(id:string):Promise<Scan>;
  history(id?:string):Promise<Backup[]>;
  change(id:string,action:Action,backupId?:string):Promise<boolean>;
  open(id:string):Promise<void>;
};
const size=(n:number)=>n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KiB':(n/1048576).toFixed(1)+' MiB';
const date=(n:number)=>new Date(n).toLocaleString(document.documentElement.lang==='en'?'en-US':'pl-PL');

export function SaveBackups({api,gameId}:{api:SaveAPI;gameId?:string}){
  const [scan,setScan]=useState<Scan>();
  const [history,setHistory]=useState<Backup[]>([]);
  const [busy,setBusy]=useState(true);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [revision,setRevision]=useState(0);
  useEffect(()=>{
    let active=true;
    setBusy(true);setError('');setScan(undefined);
    Promise.allSettled([api.history(gameId),gameId?api.scan(gameId):Promise.resolve(undefined)] as const).then(([list,found])=>{
      if(!active)return;
      if(list.status==='fulfilled')setHistory(list.value);
      if(found.status==='fulfilled')setScan(found.value);
      const failed=[list,found].find(item=>item.status==='rejected');
      if(failed)setError(localizeError(failed.reason));
      setBusy(false);
    });
    return ()=>{active=false};
  },[api,gameId,revision]);
  async function change(action:Action,id?:string){
    if(!gameId||busy)return;
    setBusy(true);setError('');setNotice('');
    try{
      if(!await api.change(gameId,action,id)){setBusy(false);return}
      if(action==='backup')setNotice(tr("Kopia zapisów jest gotowa."));
      if(action==='restore')setNotice(tr("Przywrócono zapisy."));
      setRevision(n=>n+1);
    }catch(e){setError(localizeError(e));setBusy(false)}
  }
  const files=scan?.files??[];
  const reasons={damaged:tr("Uszkodzona kopia"),manual:tr("Kopia ręczna"),restore:tr("Przed przywróceniem"),delete:tr("Przed usunięciem")};
  return <section className="save-panel">
    <header><div><h2>{gameId?tr("Zapisy gry"):tr("Kopie zapisów wszystkich gier")}</h2>
      <p>{gameId?tr("Sprawdź listę zapisów i ustawień. Jeśli czegoś brakuje, dodaj folder."):tr("Kopie pozostają dostępne po usunięciu gry z biblioteki.")}</p></div>
      <button disabled={busy} onClick={()=>{setNotice('');setRevision(n=>n+1)}}><RefreshCw size={14}/>{tr("Odśwież")}</button>
    </header>
    {gameId&&<div className="save-source">
      <div className="save-row">
        <strong>{tr("Wykryte pliki")} · {files.length} · {size(files.reduce((n,f)=>n+f.size,0))}</strong>
        <button disabled={busy} onClick={()=>change('choose')}><FolderOpen size={15}/>{tr("Wybierz folder")}</button>
        <button className="save-create" disabled={busy||!files.length} onClick={()=>change('backup')}><Archive size={15}/>{tr("Utwórz kopię")}</button>
      </div>
      {scan?.folder&&<div className="save-row"><code>{scan.folder}</code><button disabled={busy} onClick={()=>change('clear')}>{tr("Odłącz folder")}</button></div>}
      {!scan&&error&&<button disabled={busy} onClick={()=>change('clear')}>{tr("Odłącz folder")}</button>}
      {files.length>0?<details><summary>{tr("Pokaż pliki")}</summary><div className="save-files">
        {files.map(f=><div key={f.path}><code>{f.path}</code><small>{size(f.size)}</small></div>)}
      </div></details>:!busy&&!error&&<p>{tr("Nie wykryto zapisów. Wskaż folder zawierający tylko zapisy tej gry.")}</p>}
      <p>{tr("Kopia obejmuje wszystkie pliki z wybranego folderu. Zamknij gry przed kopiowaniem lub przywracaniem.")}</p>
    </div>}
    {busy&&<p role="status">{tr("Przetwarzanie…")}</p>}
    {error&&<p className="error" role="alert">{error}</p>}
    {!error&&notice&&<p role="status">{notice}</p>}
    {gameId&&<h3><History size={17}/>{tr("Historia kopii")}</h3>}
    {!busy&&!history.length&&<p>{tr("Nie ma jeszcze kopii zapisów.")}</p>}
    {history.map(item=>item.reason==='damaged'?<p key={item.id} className="error">{reasons.damaged} · {item.gameName}</p>:<div key={item.id} className="save-row save-history">
      <div><strong>{gameId?date(item.created):item.gameName}</strong>
        <p>{!gameId&&date(item.created)+' · '}{reasons[item.reason]} · {tr("Pliki")} {item.count} · {size(item.size)}</p></div>
      <button disabled={busy} onClick={()=>api.open(item.id).catch(e=>setError(localizeError(e)))}><FolderOpen size={15}/>{tr("Otwórz folder")}</button>
      {gameId&&<button disabled={busy} onClick={()=>change('restore',item.id)}><RotateCcw size={14}/>{tr("Przywróć")}</button>}
    </div>)}
  </section>;
}
