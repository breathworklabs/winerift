import { useState, useEffect } from 'react';
import { tr, localizeError } from './i18n';
import './storage.css';

type Row = {
  id: string;
  kind: 'prefix' | 'mods' | 'session' | 'save' | 'dxvk';
  name: string;
  label: number | string;
  bytes: number | null;
  removable: boolean;
};
type Point = { id: string; count: number; created: number };
export type StorageAPI = {
  list(): Promise<Row[]>;
  trash(id: string): Promise<boolean>;
  history(): Promise<Point[]>;
  restore(id: string): Promise<boolean>;
};
function format(n: number) {
  return n >= 2 ** 30 ? (n / 2 ** 30).toFixed(2) + ' GiB' : (n / 2 ** 20).toFixed(2) + ' MiB';
}
export function StoragePanel({
  api,
  onChange,
}: {
  api: StorageAPI;
  onChange: (restore: boolean) => Promise<void>;
}) {
  const [rows, setRows] = useState<Row[]>(),
    [points, setPoints] = useState<Point[]>([]);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const names = {
    prefix: 'Prefix',
    mods: tr('Mody'),
    session: tr('Zmiany pozostawione przez grę'),
    save: tr('Kopia zapisów'),
    dxvk: 'DXVK',
  };
  useEffect(() => {
    api
      .history()
      .then(setPoints)
      .catch((e) => setError(localizeError(e)));
  }, [api]);
  async function run(action: 'list' | 'trash' | 'restore', id = '') {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (action !== 'list') {
        if (!(await api[action](id))) return;
        await onChange(action === 'restore');
        setPoints(await api.history());
      }
      setRows(await api.list());
    } catch (e) {
      setError(localizeError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="settings-panel storage" aria-busy={busy}>
      <h2>{tr('Historia biblioteki')}</h2>
      <p>{tr('Do pięciu poprzednich wersji wpisów, ustawień i czasu gry. Kopie zapisów gier są osobne.')}</p>
      {points.map((p) => (
        <div className="storage-row" key={p.id}>
          <span>
            {new Date(p.created).toLocaleString()} · {p.count}
          </span>
          <button disabled={busy} onClick={() => run('restore', p.id)}>
            {tr('Przywróć')}
          </button>
        </div>
      ))}
      <h2>{tr('Miejsce na dysku')}</h2>
      <p>
        {tr(
          'Prefix usuniesz w oknie usuwania gry, a paczki modów w zakładce Mody. Podstawowa kopia DXVK jest chroniona.'
        )}
      </p>
      <button disabled={busy} onClick={() => run('list')}>
        {busy ? tr('Sprawdzanie…') : tr('Sprawdź zajęte miejsce')}
      </button>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {rows && (
        <div className="storage-list">
          {rows.length === 0 && <p>{tr('Brak danych')}</p>}
          {rows.map((row) => (
            <div key={row.id} className="storage-row">
              <span>
                {row.name}
                <small>
                  {names[row.kind]} ·{' '}
                  {typeof row.label === 'number' ? new Date(row.label).toLocaleString() : row.label}
                </small>
              </span>
              <b>{row.bytes === null ? '—' : format(row.bytes)}</b>
              {row.removable && (
                <button disabled={busy} onClick={() => run('trash', row.id)}>
                  {tr('Do kosza')}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
