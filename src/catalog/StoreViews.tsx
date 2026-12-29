import { DownloadMeter } from './DownloadMeter';
import { useState, useEffect, useRef, useLayoutEffect, type ReactNode } from 'react';
import {
  ArrowDownToLine,
  RefreshCw,
  X,
  Star,
  FolderPlus,
  ShoppingBag,
  Shield,
  Wrench,
  ArrowUpCircle,
} from 'lucide-react';
import { tr, localizeError } from '../i18n';
import { AccountPanel } from './AccountPanel';
import { CatalogHero } from './CatalogHero';
import { catalogArt } from './artworkPool';
import type { Entry } from './types';
import type { Catalog } from './useCatalog';
import { titles, type Store, type Product, type Details, type Download } from './stores';
import { InstallSizes, recentEstimate } from './StoreSize';
import { defaultLanguage } from '../installSize';
import './stores.css';

function Panel({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const node = ref.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog className="store-panel" ref={ref} aria-label={title} onCancel={close}>
      <header>
        <h2>{title}</h2>
        <button aria-label={tr('Zamknij')} onClick={close}>
          <X size={18} />
        </button>
      </header>
      {children}
    </dialog>
  );
}
export function StoreArt({ product, kind }: { product: Product; kind: 'portrait' | 'header' }) {
  const [src, set] = useState<string>();
  const holder = useRef<HTMLSpanElement>(null);
  const { id, store } = product;
  const url = product[kind] || product.header || product.portrait;
  useEffect(() => {
    set(undefined);
    const api = window.gameManager?.stores;
    if (!holder.current || !api) return;
    let active = true;
    let cancel: (() => void) | undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!active || !entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        const key = JSON.stringify([id, kind, url]);
        cancel = catalogArt.request(store, key, () => api.cover(id, kind), set);
      },
      { rootMargin: '120px' }
    );
    observer.observe(holder.current);
    return () => {
      active = false;
      observer.disconnect();
      cancel?.();
    };
  }, [id, store, kind, url]);
  return (
    <span className={'store-art ' + product.store} ref={holder}>
      {src ? <img src={src} alt="" /> : <b>{product.name}</b>}
    </span>
  );
}
type AccountAction = 'open' | 'login' | 'sync' | 'disconnect';
export function StoreAccount({
  catalog,
  store,
  settings,
}: {
  catalog: Catalog;
  store: Store;
  settings?: boolean;
}) {
  const { backend, accounts, enabled } = catalog.stores;
  const account = accounts[store];
  const [auth, setAuth] = useState(false),
    [busy, setBusy] = useState<AccountAction>(),
    [code, setCode] = useState(''),
    [error, setError] = useState('');
  if (!backend || !enabled) return null;
  async function accountAction(action: AccountAction) {
    setBusy(action);
    setError('');
    try {
      await backend!.account(store, action, action === 'login' ? code : undefined);
      if (action === 'open') setAuth(true);
      else setAuth(false);
    } catch (e) {
      setError(localizeError(e));
    } finally {
      setBusy(undefined);
      setCode('');
    }
  }
  const Logo = store === 'gog' ? ShoppingBag : Shield;
  return (
    <AccountPanel
      service={store}
      settings={settings}
      label={store === 'gog' ? tr('Konto GOG') : tr('Konto Epic Games')}
      logo={<Logo size={20} />}
      language={catalog.language}
      name={account.connected ? account.name : undefined}
      busy={!!busy}
      refreshing={busy === 'sync'}
      warning={!!error || account.error}
      synced={account.synced}
      sessionOnly={account.connected && !account.remembered}
      description={
        !account.connected &&
        tr('WineRift pobierze narzędzie z GitHuba i listę gier ze sklepu. Okładki zapisze na dysku.')
      }
      onRefresh={account.connected ? () => void accountAction('sync') : undefined}
      onDisconnect={account.connected ? () => void accountAction('disconnect') : undefined}
      onLink={!account.connected ? () => void accountAction('open') : undefined}
    >
      {auth && !account.connected && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void accountAction('login');
          }}
        >
          <p>
            {store === 'epic'
              ? tr('Zaloguj się w przeglądarce i wklej kod authorizationCode z odpowiedzi Epic.')
              : tr('Zaloguj się w przeglądarce i wklej adres strony po zalogowaniu lub sam kod GOG.')}
          </p>
          <div className="store-row">
            <input
              className="store-grow"
              autoFocus
              aria-label={tr('Kod logowania')}
              type="password"
              autoComplete="off"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
            <button className="cat-button" disabled={!code.trim() || !!busy}>
              {tr('Zaloguj')}
            </button>
            <button
              type="button"
              disabled={!!busy}
              className="cat-button"
              onClick={() => {
                setCode('');
                setAuth(false);
              }}
            >
              {tr('Anuluj')}
            </button>
          </div>
        </form>
      )}
      {(error || account.error) && (
        <p role="alert">
          {error || tr('Nie udało się odświeżyć biblioteki. Sprawdź połączenie lub zaloguj się ponownie.')}
        </p>
      )}
    </AccountPanel>
  );
}
function JobRow({ job, catalog }: { job: Download; catalog: Catalog }) {
  const [error, setError] = useState('');
  const p = job.progress;
  const active = job.state === 'running' || job.state === 'queued';
  const run = (action: 'pause' | 'cancel' | 'resume') =>
    catalog.stores.backend!.command(job.id, action).catch((e) => setError(localizeError(e)));
  const status = { running: 'Pobieranie', queued: 'W kolejce', failed: 'Błąd', paused: 'Wstrzymano' };
  return (
    <div className="store-job">
      <div className="store-row">
        <strong className="store-grow">{job.name}</strong>
        <button className="cat-button" onClick={() => run(active ? 'pause' : 'resume')}>
          {tr(active ? 'Wstrzymaj' : 'Wznów')}
        </button>
        {!active && (
          <button className="cat-button" onClick={() => run('cancel')}>
            {tr('Usuń z kolejki')}
          </button>
        )}
      </div>
      <DownloadMeter
        label={tr('Pobieranie') + ' · ' + job.name}
        value={p?.percent ?? (active ? undefined : 0)}
      />
      <small>
        {tr(status[job.state])} {p?.percent !== undefined && p.percent + '%'}{' '}
        {p?.speed !== undefined && ' · ' + p.speed + ' MiB/s'} {p?.eta && ' · ' + p.eta}
      </small>
      {(error || job.error) && <p role="alert">{error || localizeError(job.error)}</p>}
    </div>
  );
}
export function StoreDialogs({ catalog, collect }: { catalog: Catalog; collect: (id: string) => void }) {
  const { product, downloads, jobs, show } = catalog.stores;
  if (downloads)
    return (
      <Panel title={tr('Pobieranie')} close={() => show(false)}>
        {jobs.length ? (
          jobs.map((j) => <JobRow key={j.id} catalog={catalog} job={j} />)
        ) : (
          <p>{tr('Kolejka jest pusta.')}</p>
        )}
      </Panel>
    );
  return product ? <Install key={product.id} product={product} catalog={catalog} collect={collect} /> : null;
}
function Install({
  product,
  catalog,
  collect,
}: {
  product: Product;
  catalog: Catalog;
  collect: (id: string) => void;
}) {
  const { id, store, name } = product;
  const { backend, open, show } = catalog.stores;
  const api = window.gameManager!;
  const entry = catalog.byId.get(id);
  const [info, setInfo] = useState<Details>(),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const [root, setRoot] = useState(''),
    [runtimes, setRuntimes] = useState<Awaited<ReturnType<typeof api.detectRuntimes>>>([]),
    [runtime, setRuntime] = useState('');
  const [network, setNetwork] = useState(store === 'epic'),
    [dlcs, setDlcs] = useState(false),
    [language, setLanguage] = useState<string>(catalog.language);
  const preview = info && !info.deferred ? info : recentEstimate(catalog.stores.estimates[id]);
  const close = () => open(undefined);
  useEffect(() => {
    if (product.unsupported) return;
    let active = true;
    Promise.all([api.privacy.get(), api.detectRuntimes(), backend!.info(id)])
      .then(([prefs, items, data]) => {
        if (!active) return;
        setRoot(prefs.root);
        setRuntimes(items);
        setRuntime(items[0]?.path || '');
        setInfo(data);
        setLanguage(defaultLanguage(data, catalog.language));
      })
      .catch((e) => {
        if (active) setError(localizeError(e));
      });
    return () => {
      active = false;
    };
  }, [api, backend, catalog.language, id, product.unsupported]);
  async function install() {
    setBusy(true);
    try {
      await backend!.command(id, 'install', {
        root,
        runtime,
        network,
        dlcs,
        language,
        favorite: entry?.favorite,
      });
      close();
      show(true);
    } catch (e) {
      setBusy(false);
      setError(localizeError(e));
    }
  }
  return (
    <Panel title={name} close={close}>
      <div className={'store-row store-preview state-' + (entry?.state ?? 'available')}>
        <StoreArt product={product} kind="portrait" />
        <div className="store-grow">
          <strong>{titles[store]} · Windows</strong>
          {info?.deferred && <small>{tr('Rozmiar zostanie sprawdzony przed pobieraniem.')}</small>}
          {info?.version && (
            <small>
              {tr('Wersja')} · {info.version}
            </small>
          )}
          {entry && (
            <div className="store-row">
              <button
                className="cat-button"
                aria-pressed={entry.favorite}
                onClick={() => catalog.star(entry)}
              >
                <Star size={14} fill={entry.favorite ? 'currentColor' : 'none'} />
                {tr('Ulubione')}
              </button>
              <button
                className="cat-button"
                onClick={() => {
                  close();
                  collect(id);
                }}
              >
                <FolderPlus size={14} />
                {tr('Dodaj do kolekcji')}
              </button>
            </div>
          )}
        </div>
      </div>
      {!product.unsupported && preview && (
        <InstallSizes
          info={preview}
          language={info && !info.deferred ? language : defaultLanguage(preview, catalog.language)}
          addons={dlcs ? info?.addons : undefined}
        />
      )}
      {product.unsupported ? (
        <p>{tr('Ta gra wymaga innego klienta lub nie ma wersji Windows.')}</p>
      ) : info ? (
        <>
          <label>
            {tr('Katalog instalacji')}
            <button
              className="cat-button"
              onClick={async () => {
                const dir = await api.chooseWizardDirectory();
                if (dir) setRoot(dir);
              }}
            >
              {root}
            </button>
          </label>
          <div className="store-row">
            <label className="store-grow">
              {tr('Środowisko')}
              <select value={runtime} onChange={(e) => setRuntime(e.target.value)}>
                {runtimes.map((r) => (
                  <option key={r.path} value={r.path}>
                    {r.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {tr('Język gry')}
              <select value={language} onChange={(e) => setLanguage(e.target.value)}>
                {(info.languages?.length
                  ? info.languages
                  : ['pl', 'en', 'de', 'fr', 'es', 'it', 'pt', 'ru', 'uk', 'ja', 'zh']
                ).map((lang) => (
                  <option key={lang}>{lang}</option>
                ))}
              </select>
            </label>
          </div>
          {!runtime && <p role="alert">{tr('Zainstaluj Wine lub Proton w ustawieniach.')}</p>}
          <label>
            <input type="checkbox" checked={network} onChange={(e) => setNetwork(e.target.checked)} />{' '}
            Firejail · {tr('Dostęp gry do sieci')}
          </label>
          <label>
            <input type="checkbox" checked={dlcs} onChange={(e) => setDlcs(e.target.checked)} />{' '}
            {tr('Pobierz posiadane DLC')} {!info.deferred && '(' + info.dlcs + ')'}
          </label>
          <small>{tr('Zapisy są lokalne. Synchronizacja z chmurą jest wyłączona.')}</small>
          <button className="cat-button store-confirm" disabled={!runtime || busy || !root} onClick={install}>
            <ArrowDownToLine size={16} />
            {tr('Zainstaluj')}
          </button>
        </>
      ) : (
        !error && <p>{tr('Sprawdzanie…')}</p>
      )}
      {error && <p role="alert">{error}</p>}
    </Panel>
  );
}
type StoreDetails = { catalog: Catalog; product: Product };

export function StoreHero({
  name,
  product,
  state,
  runtime,
  isolated,
}: {
  name: string;
  product: Product;
  state: Entry['state'];
  runtime: string;
  isolated: boolean;
}) {
  const Icon = product.store === 'gog' ? ShoppingBag : Shield;
  return (
    <CatalogHero
      name={name}
      state={state}
      source={
        <>
          <Icon size={19} aria-hidden="true" />
          {titles[product.store]}
        </>
      }
      runtime={isolated ? runtime + ' · Firejail' : runtime}
      background={<StoreArt kind="header" product={product} />}
      cover={<StoreArt kind="portrait" product={product} />}
    />
  );
}

export function StoreVersion({ catalog, product }: StoreDetails) {
  const latest = catalog.stores.games.find((g) => g.id === product.id)?.version;
  const installed = product.version;
  const update = latest && installed && latest !== installed;
  const readable = installed && installed.length <= 14 && !/^\d{10,}$/.test(installed);
  return (
    <>
      <small>{tr('WERSJA GRY')}</small>
      <strong title={installed}>
        {update
          ? tr('Dostępna aktualizacja')
          : readable
            ? installed
            : installed && latest
              ? tr('Aktualna')
              : tr('Zainstalowana')}
      </strong>
    </>
  );
}

export function StoreControls({ catalog, product }: StoreDetails) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const { jobs, show, backend, games } = catalog.stores;
  const owned = games.find((g) => g.id === product.id);
  const queued = jobs.some((j) => j.id === product.id);
  const update = !!(owned?.version && product.version && owned.version !== product.version);
  async function run(action: 'repair' | 'update' | 'check') {
    setError('');
    setMessage('');
    setBusy(true);
    try {
      if (action === 'check') {
        const result = await backend!.info(product.id, true);
        setMessage(
          result.deferred
            ? tr('Poczekaj na zakończenie operacji sklepu.')
            : !result.version || !product.version
              ? tr('Nie ustalono')
              : result.version === product.version
                ? tr('Brak nowszej wersji.')
                : tr('Dostępna aktualizacja.')
        );
      } else {
        await backend!.command(product.id, action);
        show(true);
      }
    } catch (e) {
      setError(localizeError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="store-updates" aria-label={titles[product.store]}>
      <div className="store-versions">
        <div>
          <small>{tr('Zainstalowana')}</small>
          <strong>{product.version || '—'}</strong>
        </div>
        <div>
          <small>{titles[product.store]}</small>
          <strong>{owned?.version || '—'}</strong>
        </div>
      </div>
      <div className="store-row">
        {queued ? (
          <button className="cat-button" onClick={() => show(true)}>
            <ArrowDownToLine size={15} />
            {tr('Pobieranie')}
          </button>
        ) : !owned ? (
          <small>{tr('Połącz konto i odśwież bibliotekę.')}</small>
        ) : (
          <>
            <button className="cat-button" data-action="check" disabled={busy} onClick={() => run('check')}>
              <RefreshCw size={15} /> {tr('Sprawdź aktualizacje')}
            </button>
            <button
              className={'cat-button' + (update ? ' primary' : '')}
              data-action="update"
              disabled={busy}
              onClick={() => run('update')}
            >
              <ArrowUpCircle size={15} /> {tr('Aktualizuj')}
            </button>
            <button className="cat-button" data-action="repair" disabled={busy} onClick={() => run('repair')}>
              <Wrench size={15} /> {tr('Napraw')}
            </button>
          </>
        )}
      </div>
      {owned && (busy || message) && <p role="status">{busy ? tr('Sprawdzanie…') : message}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
