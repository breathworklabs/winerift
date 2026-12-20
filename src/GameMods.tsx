import { useEffect, useState } from 'react';
import { Archive, ArrowDown, ArrowUp, FolderOpen, Layers, Trash2 } from 'lucide-react';
import { tr, localizeError } from './i18n';
import './mods.css';

type Conflict = { name: string; loser: string; winner: string };
type Pack = {
  id: string;
  name: string;
  size: number;
  enabled: boolean;
  version?: string;
  count: number;
  replaced: number;
  paths: { name: string; exists: boolean }[];
};
type Preview = Pack & { strip: number; target: string; folders: string[]; conflicts: Conflict[] };
type State = {
  pendingSaves: boolean;
  root: string;
  previousRoot?: string;
  warning?: string;
  available: boolean;
  mods: Pack[];
  conflicts: Conflict[];
  sessions: {
    id: string;
    root: string;
    created: number;
    bytes?: number;
    recovery?: { name: string; size: number; save: boolean }[];
    mods: string[];
  }[];
};
export type ModsApi = {
  list: (id: string) => Promise<State>;
  map: (id: string, strip: number, target: string) => Promise<Preview>;
  drop: (id: string, file: File) => Promise<Preview>;
  change: (id: string, action: string, arg?: object) => Promise<State | Preview | null>;
};
const size = (n: number) =>
  n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KiB' : (n / 1048576).toFixed(1) + ' MiB';
function Files({ mod }: { mod: Pack }) {
  const [limit, setLimit] = useState(50);
  return (
    <details>
      <summary>
        {tr('Pliki docelowe')} · {mod.count}　{tr('Zastępuje')} · {mod.replaced}
      </summary>
      <div className="mod-files">
        {mod.paths.slice(0, limit).map((p, i) => (
          <code key={i}>
            {p.exists ? '↺ ' : '+ '}
            {p.name}
          </code>
        ))}
        {mod.count > limit && <button onClick={() => setLimit(limit + 50)}>{tr('Pokaż więcej')}</button>}
      </div>
    </details>
  );
}
function Conflicts({ items }: { items: Conflict[] }) {
  if (!items.length) return null;
  return (
    <details className="mod-conflicts" open>
      <summary>
        {tr('Konflikty')} · {items.length}
      </summary>
      <div className="mod-files">
        {items.map((c, i) => (
          <div key={i}>
            <code>{c.name}</code>
            {c.loser} → <strong>{c.winner}</strong>
          </div>
        ))}
      </div>
    </details>
  );
}

export function GameMods({
  api,
  id,
  running,
  backup,
  changed,
  offline,
  vanilla,
}: {
  api: ModsApi;
  id: string;
  running: boolean;
  backup: () => Promise<boolean>;
  changed: () => void;
  offline: boolean;
  vanilla: () => void;
}) {
  const [state, setState] = useState<State>();
  const [draft, setDraft] = useState<Preview>();
  const [target, setTarget] = useState('');
  const [version, setVersion] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [drag, setDrag] = useState(false);
  useEffect(() => {
    let active = true;
    api
      .list(id)
      .then((s) => {
        if (active) setState(s);
      })
      .catch((e) => {
        if (active) setError(localizeError(e));
      });
    return () => {
      active = false;
    };
  }, [api, id, running]);
  async function perform(action: string, file?: File, pack?: Pack, strip?: number) {
    if (busy || running) return;
    if (
      action === 'rebind' &&
      !confirm(tr('Przypisać mody do nowego katalogu?') + '\n' + state?.previousRoot + ' → ' + state?.root)
    )
      return;
    if (action === 'remove' && !confirm(tr('Usunąć kopię moda z menedżera?') + ' ' + pack?.name)) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (action === 'backup') {
        if (await backup()) setNotice(tr('Utworzono kopię zapisów.'));
      } else if (action === 'map' && draft) {
        setDraft(await api.map(id, strip ?? draft.strip, target));
      } else if (file || action === 'zip' || action === 'folder') {
        const next = file ? await api.drop(id, file) : ((await api.change(id, action)) as Preview | null);
        if (next) {
          setDraft(next);
          setTarget('');
          setVersion('');
          setConfirmed(false);
        }
      } else {
        const next = await api.change(
          id,
          action,
          action === 'rebind'
            ? { root: state?.root, previousRoot: state?.previousRoot, confirm: true }
            : action === 'add'
              ? { id: draft?.id, strip: draft?.strip, target, version, confirm: confirmed }
              : { id: pack?.id }
        );
        if (next && 'mods' in next) {
          setState(next);
          changed();
        }
        if (action === 'add' || action === 'cancel') setDraft(undefined);
      }
    } catch (e) {
      setError(localizeError(e));
    } finally {
      setBusy(false);
    }
  }
  const locked = busy || running;
  return (
    <section className="mods-view">
      <div className="content-heading">
        <div className="eyebrow">OVERLAYFS · BETA</div>
        <h2>{tr('Mody')}</h2>
        <p>{tr('Ostatni włączony mod wygrywa konflikt plików. Zmiana zestawu może wpłynąć na zapisy.')}</p>
      </div>
      <div className="mod-actions">
        <button className="secondary" disabled={locked} onClick={() => perform('backup')}>
          {tr('Kopia zapisów')}
        </button>
        <button className="secondary" disabled={locked || offline} onClick={vanilla}>
          {tr('Graj bez modów')}
        </button>
      </div>
      {notice && <p role="status">{notice}</p>}
      {busy && <p role="status">{tr('Sprawdzanie…')}</p>}
      {running && <p>{tr('Zamknij grę przed zmianą modów.')}</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {state && (
        <>
          <code className="mod-root">{state.root}</code>
          {state.warning && (
            <p className="error" role="alert">
              {localizeError(state.warning)}
            </p>
          )}
          {!state.available && <p role="alert">{tr('Brak Bubblewrap. Możesz zagrać bez modów.')}</p>}
          {state.previousRoot ? (
            <div role="alert">
              <p>{tr('Katalog gry zmienił się. Sprawdź ścieżki modów przed ponownym przypisaniem.')}</p>
              <code>
                {state.previousRoot} → {state.root}
              </code>
              <button
                className="secondary"
                disabled={locked || !!state.warning}
                onClick={() => perform('rebind')}
              >
                {tr('Przypisz mody do nowego katalogu')}
              </button>
            </div>
          ) : !draft ? (
            <div
              className={'mod-drop' + (drag ? ' over' : '')}
              onDragOver={(e) => {
                e.preventDefault();
                if (!locked) setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                if (!locked && e.dataTransfer.files[0]) void perform('drop', e.dataTransfer.files[0]);
              }}
            >
              <Layers size={24} />
              <b>{tr('Przeciągnij ZIP lub folder moda')}</b>
              <small>{tr('Tylko zasoby z zaufanych źródeł. Bez DLL, EXE i skryptów.')}</small>
              <div className="mod-actions">
                <button className="secondary" disabled={locked} onClick={() => perform('zip')}>
                  <Archive size={15} />
                  {tr('Dodaj ZIP')}
                </button>
                <button className="secondary" disabled={locked} onClick={() => perform('folder')}>
                  <FolderOpen size={15} />
                  {tr('Dodaj folder')}
                </button>
              </div>
            </div>
          ) : (
            <div className="mod-preview">
              <strong>
                {draft.name} · {size(draft.size)}
              </strong>
              <label>
                {tr('Folder źródłowy')}
                <select
                  disabled={locked}
                  value={draft.strip}
                  onChange={(e) => perform('map', undefined, undefined, Number(e.target.value))}
                >
                  <option value={0}>/</option>
                  {draft.folders.map((_, i) => (
                    <option key={i} value={i + 1}>
                      {draft.folders.slice(0, i + 1).join('/')}/
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {tr('Podfolder gry (opcjonalnie)')}
                <input
                  value={target}
                  disabled={locked}
                  onChange={(e) => setTarget(e.target.value)}
                  placeholder="Data/Textures"
                />
              </label>
              <label>
                {tr('Wersja moda (opcjonalnie)')}
                <input
                  value={version}
                  disabled={locked}
                  maxLength={60}
                  onChange={(e) => setVersion(e.target.value)}
                />
              </label>
              {target !== draft.target ? (
                <button className="secondary" disabled={locked} onClick={() => perform('map')}>
                  {tr('Odśwież podgląd')}
                </button>
              ) : (
                <>
                  <Files mod={draft} />
                  <Conflicts items={draft.conflicts} />
                </>
              )}
              <label>
                <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
                {tr(
                  'Sprawdziłem zapisy. Postęp w instalacji gry przetrwa tylko w wykrytym lub wskazanym folderze zapisów.'
                )}
              </label>
              <div className="mod-actions">
                <button className="secondary" disabled={locked} onClick={() => perform('cancel')}>
                  {tr('Anuluj')}
                </button>
                <button
                  className="primary"
                  disabled={!confirmed || locked || target !== draft.target || !state.available}
                  onClick={() => perform('add')}
                >
                  {tr('Dodaj i włącz')}
                </button>
              </div>
            </div>
          )}
          {!draft && <Conflicts items={state.conflicts} />}
          {state.mods.map((mod, index) => (
            <div className="mod-row" key={mod.id}>
              <label>
                <input
                  type="checkbox"
                  checked={mod.enabled}
                  disabled={locked || !!draft || (!!state.previousRoot && !mod.enabled)}
                  onChange={() => perform('toggle', undefined, mod)}
                />
                <strong>
                  {index + 1}. {mod.name} {mod.version}
                </strong>{' '}
                · {size(mod.size)}
              </label>
              <div className="mod-actions">
                {(
                  [
                    ['up', ArrowUp, tr('Wyżej')],
                    ['down', ArrowDown, tr('Niżej')],
                    ['remove', Trash2, tr('Usuń mod')],
                  ] as const
                ).map(([action, Icon, text]) => (
                  <button
                    key={action}
                    className="secondary"
                    aria-label={text + ' ' + mod.name}
                    title={text}
                    disabled={
                      locked ||
                      !!draft ||
                      (!!state.previousRoot && action !== 'remove') ||
                      (action === 'up' && !index) ||
                      (action === 'down' && index === state.mods.length - 1)
                    }
                    onClick={() => perform(action, undefined, mod)}
                  >
                    <Icon size={15} />
                  </button>
                ))}
              </div>
              <Files mod={mod} />
            </div>
          ))}
          {state.sessions.some((s) => s.bytes) && (
            <details open={state.sessions.some((s) => s.recovery?.some((f) => f.save))}>
              <summary>{tr('Zmiany pozostawione przez grę')}</summary>
              {state.sessions
                .filter((s) => s.bytes)
                .map((s) => (
                  <div key={s.id}>
                    <button
                      className="secondary"
                      disabled={locked}
                      onClick={() =>
                        api.change(id, 'open', { id: s.id }).catch((e) => setError(localizeError(e)))
                      }
                    >
                      {new Date(s.created).toLocaleString()} · {s.mods.join(', ')} · {size(s.bytes!)}
                    </button>
                    {s.recovery?.map((f) => (
                      <div className="mod-recovery" key={f.name}>
                        <code>
                          {f.save ? '★ ' : ''}
                          {f.name} · {size(f.size)}
                        </code>
                        <button
                          className="secondary"
                          disabled={locked || s.root !== state.root}
                          onClick={async () => {
                            setBusy(true);
                            setNotice('');
                            setError('');
                            try {
                              const result = await api.change(id, 'recover', { id: s.id, name: f.name });
                              if (result) {
                                setNotice(tr('Przywrócono plik') + ' · ' + f.name);
                                changed();
                              }
                            } catch (e) {
                              setError(localizeError(e));
                            } finally {
                              setBusy(false);
                            }
                          }}
                        >
                          {tr('Przywróć')}
                        </button>
                      </div>
                    ))}
                  </div>
                ))}
            </details>
          )}
        </>
      )}
    </section>
  );
}
