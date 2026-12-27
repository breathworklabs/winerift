import { useState, useEffect, useRef } from 'react';
import { HardDrive, RefreshCw } from 'lucide-react';
import { tr, localizeError, type Language } from './i18n';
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
type Kind =
  Row['kind'] | 'installation' | 'bundle' | 'exe' | 'compatdata' | 'shadercache' | 'workshop' | 'direct';
type Summary = {
  id: string;
  name: string;
  bytes: number | null;
  dirty: boolean;
  measuredAt?: number;
  volumes: { mount: string; bytes: number }[];
};
export type Usage = {
  dirty: boolean;
  partial?: boolean;
  measuredAt: number;
  rows: { kind: Kind; bytes: number }[];
};
export type StorageAPI = {
  summary(): Promise<Summary[]>;
  game(id: string, refresh: boolean | 'cached'): Promise<Usage | null>;
  list(): Promise<Row[]>;
  trash(id: string): Promise<boolean>;
  history(): Promise<Point[]>;
  restore(id: string): Promise<boolean>;
};
export function formatDiskSize(n: number) {
  if (n < 1024) return n + ' B';
  const size = (value: number, digits: number) => {
    const number = value.toFixed(digits);
    return document.documentElement.lang === 'pl' ? number.replace('.', ',') : number;
  };
  if (n < 2 ** 20) return size(n / 1024, 1) + ' KiB';
  return n >= 2 ** 30 ? size(n / 2 ** 30, 2) + ' GiB' : size(n / 2 ** 20, 2) + ' MiB';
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
      if (action === 'trash') setRows((rows) => rows?.filter((row) => row.id !== id));
      else setRows(await api.list());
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
      <DiskSummary api={api} rows={rows} disabled={busy} />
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
              <b>{row.bytes === null ? '—' : formatDiskSize(row.bytes)}</b>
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

function DiskSummary({
  api,
  rows,
  disabled,
}: {
  api: StorageAPI;
  rows: Row[] | undefined;
  disabled: boolean;
}) {
  const [list, setList] = useState<Summary[]>([]);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const cancel = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      cancel.current = true;
    };
  }, []);
  useEffect(() => {
    let active = true;
    void api
      .summary()
      .then((data) => {
        if (active) setList(data);
      })
      .catch((e) => {
        if (active) setError(localizeError(e));
      });
    return () => {
      active = false;
    };
  }, [api, rows]);
  const volumes = new Map<string, number>();
  let total = 0,
    measured = 0;
  for (const row of list) {
    if (row.bytes === null) continue;
    total += row.bytes;
    measured++;
    for (const { mount, bytes } of row.volumes) volumes.set(mount, (volumes.get(mount) ?? 0) + bytes);
  }
  async function refresh() {
    if (progress) {
      cancel.current = true;
      return;
    }
    cancel.current = false;
    setError('');
    let failed = 0;
    try {
      for (const [i, row] of list.entries()) {
        if (cancel.current) break;
        setProgress(i + 1 + ' / ' + list.length);
        try {
          if (!(await api.game(row.id, true))) failed++;
        } catch {
          failed++;
        }
      }
      if (mounted.current) {
        setList(await api.summary());
        if (failed) setError(tr('Nie udało się zmierzyć gier') + ' · ' + failed);
      }
    } catch (e) {
      setError(localizeError(e));
    } finally {
      setProgress('');
    }
  }
  return (
    <div className="disk-summary">
      <div className="storage-row">
        <span>
          {tr('Suma pomiarów')} <b>{formatDiskSize(total)}</b>
          <small>
            {tr('Zmierzone gry')} · {measured} / {list.length}
          </small>
        </span>
        <button disabled={(!progress && disabled) || !list.length} onClick={refresh}>
          {progress ? tr('Przerwij') + ' · ' + progress : tr('Odśwież pomiary gier')}
        </button>
      </div>
      {[...volumes]
        .sort((a, b) => b[1] - a[1])
        .map(([volume, bytes]) => (
          <div className="storage-row" key={volume}>
            <span>{volume || tr('Dysk nieznany')}</span>
            <b>{formatDiskSize(bytes)}</b>
          </div>
        ))}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="disk-games">
        {list.map((row) => (
          <div
            className="storage-row"
            key={row.id}
            title={row.measuredAt ? new Date(row.measuredAt).toLocaleString() : undefined}
          >
            <span>
              {row.name}
              {row.dirty && <small className="usage-stale">{tr('Pomiar może być nieaktualny')}</small>}
            </span>
            <b>{row.bytes === null ? '—' : formatDiskSize(row.bytes)}</b>
          </div>
        ))}
      </div>
    </div>
  );
}
const palette: Record<Kind, string> = {
  installation: '#6cc8eb',
  compatdata: '#ad9df2',
  shadercache: '#e7c16b',
  workshop: '#70d5a3',
  direct: '#e99a76',
  bundle: '#6cc8eb',
  exe: '#6cc8eb',
  prefix: '#ad9df2',
  mods: '#70d5a3',
  session: '#e69e85',
  save: '#e7c16b',
  dxvk: '#da97ce',
};
export function GameDiskUsage<Id extends string | number>({
  read,
  id,
  language,
  breakdown = false,
}: {
  read: (id: Id, refresh: boolean | 'cached') => Promise<Usage | null>;
  id: Id;
  language: Language;
  breakdown?: boolean;
}) {
  const panel = useRef<HTMLElement>(null);
  const [usage, setUsage] = useState<Usage | null>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const names: Record<Kind, string> = {
    installation: tr('Pliki gry'),
    compatdata: tr('Dane Protona'),
    shadercache: tr('Pamięć shaderów'),
    workshop: tr('Warsztat Steam'),
    direct: tr('Proton w WineRift'),
    bundle: tr('Gra i prefix'),
    exe: tr('Folder EXE'),
    prefix: 'Prefix',
    mods: tr('Mody'),
    session: tr('Sesje modów'),
    save: tr('Kopie zapisów'),
    dxvk: tr('Kopie DXVK'),
  };
  useEffect(() => {
    let active = true;
    async function load() {
      setBusy(true);
      setError('');
      try {
        const result = await read(id, revision > 0);
        if (active) setUsage(result);
      } catch (e) {
        if (active)
          setError(
            /ENOENT|EACCES|ENODEV|EIO/.test(String(e))
              ? tr('Brak dostępu do pliku lub dysku')
              : localizeError(e)
          );
      } finally {
        if (active) setBusy(false);
      }
    }
    const observer = new IntersectionObserver((entries) => {
      if (active && entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect();
        void load();
      }
    });
    if (revision > 0) void load();
    else {
      const target = panel.current!;
      void read(id, 'cached')
        .then((result) => {
          if (!active) return;
          if (result) setUsage(result);
          else observer.observe(target);
        })
        .catch(() => {
          if (active) observer.observe(target);
        });
    }
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [read, id, revision]);
  const rows = usage?.rows.filter((row) => row.bytes > 0) ?? [];
  const total = rows.reduce((sum, row) => sum + row.bytes, 0);
  const measuredAt = usage ? new Date(usage.measuredAt) : undefined;
  const measuredLabel =
    measuredAt &&
    `${tr('Ostatni pomiar')} · ${measuredAt.toLocaleString(language, {
      dateStyle: 'medium',
      timeStyle: 'short',
    })}`;
  const hint = rows.length === 1 ? `${names[rows[0].kind]} · ${measuredLabel}` : measuredLabel;
  return (
    <section ref={panel} className="game-usage" aria-busy={busy} aria-label={tr('Miejsce na dysku')}>
      <header>
        <HardDrive size={19} aria-hidden="true" />
        <h2>{tr('Miejsce na dysku')}</h2>
        {usage?.dirty && <span className="usage-stale">{tr('Pomiar może być nieaktualny')}</span>}
        {usage && <strong title={rows.length <= 1 ? hint : undefined}>{formatDiskSize(total)}</strong>}
        <button type="button" disabled={busy} onClick={() => setRevision((value) => value + 1)}>
          <RefreshCw size={14} aria-hidden="true" />
          {busy ? tr('Sprawdzanie…') : tr('Odśwież')}
        </button>
      </header>
      {measuredAt && rows.length > (breakdown ? 0 : 1) && (
        <>
          <div className="usage-bar" aria-hidden="true">
            {rows.map((row) => (
              <i key={row.kind} style={{ flexGrow: row.bytes, background: palette[row.kind] }} />
            ))}
          </div>
          <ul>
            {rows.map((row) => (
              <li key={row.kind}>
                <i aria-hidden="true" style={{ background: palette[row.kind] }} />
                {names[row.kind]} <b>{formatDiskSize(row.bytes)}</b>
              </li>
            ))}
          </ul>
          <small>
            <time dateTime={measuredAt.toISOString()}>{measuredLabel}</time>
          </small>
        </>
      )}
      {usage?.partial && <p className="usage-stale">{tr('Pominięto niedostępne foldery lub dowiązania.')}</p>}
      {usage === null && !error && !busy && <p>{tr('Brak danych')}</p>}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </section>
  );
}
