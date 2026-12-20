import { Space } from './DesktopTools';
import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { tr, localizeError } from './i18n';
import './runtime-manager.css';

type Inventory = {
  root: string;
  hidden: boolean;
  fixed: boolean;
  items: { label: string; path: string }[];
  steam: { id: number; name: string; folder?: string; build?: string; ready?: boolean; copy?: string }[];
};
type Release = { label: string; key: string; bytes: number };
type Action = 'root' | 'wine' | 'steam' | 'retain';
export type RuntimeAPI = {
  list(): Promise<Inventory>;
  catalog(): Promise<Release[]>;
  change(action: Action, key: string | number): Promise<boolean>;
};

export function RuntimeManager({ api, onRoot }: { api: RuntimeAPI; onRoot: () => void }) {
  const [data, setData] = useState<Inventory>();
  const [packages, setPackages] = useState<Release[]>([]);
  const [busy, setBusy] = useState(true);
  const [info, setInfo] = useState('');
  const [error, setError] = useState('');
  async function run(work: () => Promise<void>) {
    setBusy(true);
    setInfo('');
    setError('');
    try {
      await work();
    } catch (e) {
      setError(localizeError(e));
    } finally {
      setBusy(false);
    }
  }
  const refresh = () => run(async () => setData(await api.list()));
  useEffect(() => {
    void refresh();
  }, [api]);
  const check = () =>
    run(async () => {
      setPackages([]);
      setPackages(await api.catalog());
    });
  const change = (action: Action, key: string | number) =>
    run(async () => {
      if (!(await api.change(action, key))) return;
      if (action === 'root') onRoot();
      else
        setInfo(
          action === 'steam'
            ? tr('Po zakończeniu pracy Steam odśwież listę.')
            : tr('Wersja jest dostępna w ustawieniach gry.')
        );
      setData(await api.list());
    });
  const installed = (file: string) => data?.items.some((item) => item.path === data.root + '/' + file);
  return (
    <section className="settings-panel runtime-panel" aria-busy={busy}>
      <div className="rt-row">
        <h2>Wine &amp; Proton</h2>
        <button disabled={busy} onClick={refresh}>
          <RefreshCw size={14} />
          {tr('Odśwież')}
        </button>
      </div>
      <p>
        {tr(
          'Nową wersję wybierasz osobno dla każdej gry. Przed aktualizacją Protona zachowaj kopię, aby móc do niej wrócić.'
        )}
      </p>
      {data && (
        <>
          <small>{data.root}</small>
          <Space folder={data.root} />
          {data.hidden && (
            <p role="alert">
              {tr(
                'Firejail ukrywa HOME. Dla WineHQ i kopii Protona wybierz katalog poza HOME lub ustaw WGM_GAMES_ROOT.'
              )}
            </p>
          )}
          {!data.fixed && (
            <button disabled={busy} onClick={() => change('root', '')}>
              {tr('Zmień katalog nowych gier i środowisk')}
            </button>
          )}
        </>
      )}
      {data && (
        <details>
          <summary>
            {tr('Dostępne środowiska')} ({data.items.length})
          </summary>
          {data.items.map((i) => (
            <div key={i.path}>
              {i.label}
              <small>{i.path}</small>
            </div>
          ))}
        </details>
      )}
      <div className="rt-row">
        <strong>WineHQ</strong>
        <button disabled={busy || data?.hidden} onClick={check}>
          {tr('Sprawdź wersje')}
        </button>
      </div>
      {packages.map((pkg) => {
        const present = installed(pkg.key + '/bin/wine');
        return (
          <div className="rt-row" key={pkg.key}>
            <span>
              {pkg.label}
              <small>{Math.ceil(pkg.bytes / 1e6)} MB</small>
            </span>
            <button disabled={busy || data?.hidden || present} onClick={() => change('wine', pkg.key)}>
              {present ? tr('Zainstalowano') : tr('Zainstaluj')}
            </button>
          </div>
        );
      })}
      <strong>Steam</strong>
      {data?.steam.map((tool) => {
        const saved = tool.copy && installed(tool.copy + '/proton');
        return (
          <div className="rt-row" key={tool.id}>
            <span>
              {tool.name}
              {tool.build && <small>#{tool.build}</small>}
              {tool.folder && (!tool.ready || !tool.copy) && (
                <small>{tr('Kopia niedostępna. Sprawdź pliki w Steam.')}</small>
              )}
            </span>
            {tool.ready && tool.copy && (
              <button disabled={busy || data.hidden || !!saved} onClick={() => change('retain', tool.id)}>
                {saved ? tr('Kopia zachowana') : tr('Zachowaj kopię')}
              </button>
            )}
            <button disabled={busy} onClick={() => change('steam', tool.id)}>
              {tool.folder ? tr('Sprawdź w Steam') : tr('Zainstaluj w Steam')}
            </button>
          </div>
        );
      })}
      <div role="status">{busy ? tr('Trwa operacja…') : info}</div>
      {error && <div role="alert">{error}</div>}
    </section>
  );
}
