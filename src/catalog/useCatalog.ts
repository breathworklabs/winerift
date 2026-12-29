import { needsRefresh } from '../updates';
import { useWindowVisible } from '../useWindowVisible';
import { useStores, titles } from './stores';
import { factReader } from './factReader';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { API, Game } from '../desktop';
import { tr, localizeError, type Language } from '../i18n';
import type {
  AccountAction,
  Entry,
  Fact,
  Shelves,
  SteamCommand,
  SteamLaunch,
  SteamResult,
  ViewState,
} from './types';
import { catalog, initialShelves, loadShelves, loadView, selectEntries, sourceCounts } from './model';

function useSteam(api: API | undefined, onError: (error: string) => void) {
  const backend = api?.steamLibrary;
  const visible = useWindowVisible();
  const wasHidden = useRef(false);
  const [result, setResult] = useState<SteamResult>({
    games: [],
    revision: -1,
    offline: [],
    failed: 0,
    account: { status: 'local', remembered: false, configured: false },
  });
  const [busy, setBusy] = useState<AccountAction | 'scan'>();
  const [message, setMessage] = useState('');
  const [queued, setQueued] = useState<number | 'downloads'>();
  const [installFor, setInstallFor] = useState<number>();
  const [configureFor, setConfigureFor] = useState<number>();
  const revision = useRef(-1);
  const apply = useCallback((next: SteamResult | null) => {
    if (next && next.revision >= revision.current) {
      revision.current = next.revision;
      setResult(next);
    }
  }, []);
  const scan = useCallback(async () => {
    if (!backend) return;
    try {
      apply(await backend.list(revision.current));
    } catch (e) {
      onError(localizeError(e));
    }
  }, [backend, apply, onError]);
  const account = useCallback(
    async (action: AccountAction | 'scan') => {
      if (!backend) return;
      setMessage('');
      setBusy(action);
      try {
        if (action === 'scan') await scan();
        else {
          const next = await backend.account(action);
          apply(next);
          if (action === 'forget-download')
            setMessage(tr('Usunięto logowanie do pobierania. Biblioteka pozostaje połączona.'));
          if (next.issue === 'cancelled') setMessage(tr('Anulowano logowanie.'));
          if (next.issue === 'blocked')
            setMessage(tr('Dostęp tej instalacji do usługi Steam został zablokowany.'));
          if (next.issue === 'keyring')
            setMessage(tr('Sprawdź systemowy magazyn kluczy i dostęp do profilu WineRift.'));
          if (next.issue === 'limit') setMessage(tr('Osiągnięto limit zapytań. Spróbuj później.'));
          if (next.issue === 'browser') setMessage(tr('Nie udało się otworzyć przeglądarki.'));
          if (next.issue === 'invalid') setMessage(tr('Steam nie potwierdził logowania. Spróbuj ponownie.'));
          if (next.issue === 'offline' && (action === 'connect' || !next.account.id))
            setMessage(tr('Nie udało się połączyć z usługą Steam.'));
          await scan();
        }
      } catch (e) {
        onError(localizeError(e));
      } finally {
        setBusy(undefined);
      }
    },
    [backend, apply, onError, scan]
  );
  const [checking, setChecking] = useState(false);
  const transferring = result.games.some(
    (game) => (game.state === 'updating' || game.state === 'installing') && !game.transfer?.paused
  );
  useEffect(() => {
    if (!backend) return;
    let stopped = false;
    void backend
      .list()
      .then((snapshot) => {
        if (stopped) return;
        apply(snapshot);
        if (snapshot?.account.id && needsRefresh(snapshot.account.syncedAt)) void account('sync');
      })
      .catch((e) => onError(localizeError(e)));
    return () => {
      stopped = true;
    };
  }, [backend, scan, account, apply, onError]);
  useEffect(() => {
    if (!backend) return;
    if (!visible) {
      wasHidden.current = true;
      return;
    }
    // Restoring a window can fire both show and focus. Read the catalog once.
    let timer: number;
    const update = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(scan, 120);
    };
    if (wasHidden.current) update();
    wasHidden.current = false;
    const off = backend.onChange(update);
    window.addEventListener('focus', update);
    return () => {
      window.clearTimeout(timer);
      off();
      window.removeEventListener('focus', update);
    };
  }, [backend, visible, scan]);
  useEffect(() => {
    if (!backend || !visible) return;
    const timer = window.setInterval(scan, checking || transferring ? 2500 : 12000);
    return () => clearInterval(timer);
  }, [backend, visible, checking, transferring, scan]);
  useEffect(() => {
    if (!checking) return;
    const timer = window.setTimeout(() => setChecking(false), 90000);
    return () => clearTimeout(timer);
  }, [checking]);
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(''), 6000);
    return () => clearTimeout(timer);
  }, [message]);
  async function send(...command: SteamCommand) {
    if (!backend || queued !== undefined) return;
    const [id, action] = command;
    setQueued(id ?? 'downloads');
    setMessage(
      action === 'play' && result.games.some((g) => g.appId === id && g.withSteam)
        ? tr('Łączenie ze Steam w tle…')
        : ''
    );
    try {
      const launched = await backend.action(...command);
      if (launched) {
        if (launched === 'native-steam') setMessage(tr('Uruchamianie gry ze Steam w tle…'));
        else if (launched === 'direct') setMessage(tr('Uruchamianie przez Proton…'));
        else if (launched === 'linux') setMessage(tr('Uruchamianie gry w systemie Linux…'));
        else if (launched === 'removed') setMessage(tr('Folder gry przeniesiono do kosza.'));
        else if (action === 'update') setMessage(tr('Na karcie gry w Steam kliknij „Aktualizuj”.'));
        else if (action !== 'folder') setMessage(tr('Przekazano do klienta Steam.'));
        if (['play', 'uninstall', 'install', 'update', 'downloads'].includes(action)) setChecking(true);
      }
      return !!launched;
    } catch (e) {
      setMessage('');
      onError(localizeError(e));
    } finally {
      setQueued(undefined);
      await scan();
    }
  }
  async function run(...command: SteamCommand) {
    const [id, action] = command;
    if (id !== null) {
      const game = result.games.find((g) => g.appId === id);
      if ((action === 'install' && game?.canNative) || (action === 'downloads' && game?.native)) {
        setInstallFor(result.nativeJob ?? id);
        return;
      }
      if (action === 'play' && game?.needsSetup) {
        setConfigureFor(id);
        return;
      }
    }
    await send(...command);
  }
  async function saveLaunch(id: number, value: SteamLaunch) {
    if (!backend) throw Error(tr('Aplikacja jest niedostępna.'));
    apply(await backend.saveLaunch(id, value));
    setMessage(tr('Zapisano ustawienia gry.'));
  }
  return {
    result,
    account,
    run,
    scan,
    queued,
    busy,
    message,
    saveLaunch,
    available: !!backend,
    installFor,
    setInstallFor,
    configureFor,
    setConfigureFor,
    notify: setMessage,
    async checkSize(id: number) {
      if (!backend || !(await backend.estimate(id))) return false;
      await scan();
      return true;
    },
    clientInstall: (id: number) => send(id, 'install'),
  };
}
const shelvesKey = 'winerift-collections-1';
const viewKey = 'winerift-catalog-1';
type Args = {
  api?: API;
  games: Game[];
  offline: Record<string, string>;
  shared: ReadonlySet<string>;
  launching: Record<string, string>;
  updates: Record<string, string>;
  onError: (error: string) => void;
  language: Language;
  inLibrary: boolean;
};
export function useCatalog({
  api,
  games,
  offline,
  shared,
  launching,
  updates,
  onError,
  language,
  inLibrary,
}: Args) {
  const steam = useSteam(api, onError);
  const stores = useStores(api, onError);
  const [stored] = useState(() => {
    try {
      return { shelves: loadShelves(localStorage.getItem(shelvesKey)), failed: false };
    } catch {
      return { shelves: initialShelves, failed: true };
    }
  });
  const [shelves, setShelves] = useState(stored.shelves);
  const [view, setView] = useState(() =>
    loadView(localStorage.getItem(viewKey), shelves, localStorage.getItem('wine-library-sort'))
  );
  const [launches, setLaunches] = useState<Record<string, number>>({});
  const [sizes, setSizes] = useState<Record<string, number>>({});
  const [facts, setFacts] = useState<Record<string, Fact>>({});
  const visible = useWindowVisible();
  const [factRevision, setFactRevision] = useState(0);
  const reader = useMemo(
    () => factReader(inLibrary && visible ? api?.inspectCatalog : undefined, offline),
    [api, games, offline, inLibrary, visible]
  );
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [inspecting, setInspecting] = useState(false);
  const needsFacts =
    view.page !== 'steam' &&
    !!(
      filtersOpen ||
      view.filters.runtime ||
      view.filters.drive ||
      view.filters.feature?.some((v) => v === 'mods' || v === 'reshade')
    );
  const wantsSizes =
    view.page !== 'steam' && (view.mode === 'list' || view.sort === 'disk' || games.some((g) => g.store));
  const change = useCallback((patch: Partial<ViewState>) => setView((old) => ({ ...old, ...patch })), []);
  useEffect(() => {
    if (stored.failed) onError(tr('Nie udało się odczytać kolekcji. Zachowano poprzednie dane.'));
  }, [stored, onError]);
  function save(next: Shelves) {
    try {
      if (stored.failed) throw Error();
      localStorage.setItem(shelvesKey, JSON.stringify(next));
      setShelves(next);
      return true;
    } catch {
      onError(tr('Nie udało się zapisać kolekcji.'));
      return false;
    }
  }
  useEffect(() => {
    try {
      localStorage.setItem(viewKey, JSON.stringify({ ...view, query: '' }));
      localStorage.setItem('wine-library-sort', view.sort);
    } catch {
      onError(tr('Nie udało się zapisać ustawień widoku.'));
    }
  }, [view, onError]);
  useEffect(() => {
    if (!api || !games.length) return;
    let active = true;
    api
      .lastLaunches()
      .then((times) => {
        if (active) setLaunches(times);
      })
      .catch((e) => onError(localizeError(e)));
    return () => {
      active = false;
    };
  }, [api, games, launching, onError]);
  useEffect(() => {
    if (!api?.storage || !inLibrary || !wantsSizes) return;
    let active = true;
    void api.storage
      .summary()
      .then((rows) => {
        if (active)
          setSizes(Object.fromEntries(rows.filter((r) => r.bytes !== null).map((r) => [r.id, r.bytes!])));
      })
      .catch((e) => onError(localizeError(e)));
    return () => {
      active = false;
    };
  }, [api, games, wantsSizes, inLibrary, onError]);
  const refreshFacts = useCallback(() => {
    reader.clear();
    if (needsFacts) setFactRevision((n) => n + 1);
  }, [reader, needsFacts]);
  useEffect(() => {
    if (!visible || !inLibrary) return;
    window.addEventListener('focus', refreshFacts);
    return () => window.removeEventListener('focus', refreshFacts);
  }, [refreshFacts, visible, inLibrary]);
  useEffect(() => {
    if (!api || !needsFacts || !inLibrary || !visible) {
      setInspecting(false);
      return;
    }
    let active = true;
    setInspecting(true);
    async function inspect() {
      const next: Record<string, Fact> = {};
      for (let i = 0; i < games.length && active; i += 32) {
        const batch = games.slice(i, i + 32);
        const rows = await reader.batch(batch);
        batch.forEach((g, index) => {
          next[g.id] = rows[index];
        });
      }
      if (active) {
        setFacts(next);
        setInspecting(false);
      }
    }
    void inspect();
    return () => {
      active = false;
    };
  }, [api, needsFacts, inLibrary, visible, games, reader, factRevision]);
  const entries = useMemo(
    () =>
      catalog(games, steam.result.games, {
        products: stores.games,
        jobs: stores.jobs,
        storeStars: shelves.storeStars,
        stars: shelves.stars,
        shared,
        offline,
        playing: launching,
        launches,
        updates,
        sizes,
        facts,
      }),
    [
      stores.games,
      stores.jobs,
      shelves.storeStars,
      games,
      steam.result.games,
      shelves.stars,
      shared,
      offline,
      launching,
      launches,
      updates,
      sizes,
      facts,
    ]
  );
  const sources = useMemo(() => sourceCounts(entries), [entries]);
  const selected = useMemo(
    () => selectEntries(entries, view, shelves, language),
    [entries, view, shelves, language]
  );
  const pageName =
    view.page === 'all'
      ? tr('Biblioteka')
      : view.page === 'favorites'
        ? tr('Ulubione')
        : view.page === 'recent'
          ? tr('Ostatnio grane')
          : view.page === 'wine'
            ? 'WineRift'
            : view.page === 'steam'
              ? 'Steam'
              : view.page === 'gog' || view.page === 'epic'
                ? titles[view.page]
                : shelves.collections.find((c) => c.id === view.page)?.name || tr('Biblioteka');
  const byId = useMemo(() => new Map(entries.map((e) => [e.id, e])), [entries]);
  function star(entry: Entry) {
    if (entry.remote) {
      const ids = shelves.storeStars || [];
      save({
        ...shelves,
        storeStars: entry.favorite ? ids.filter((x) => x !== entry.id) : [...ids, entry.id],
      });
      return;
    }
    if (!entry.steam) return;
    const id = entry.steam.appId;
    save({
      ...shelves,
      stars: entry.favorite ? shelves.stars.filter((n) => n !== id) : [...shelves.stars, id],
    });
  }
  return {
    entries,
    sources,
    byId,
    view,
    language,
    change,
    shelves,
    save,
    steam,
    stores,
    star,
    filtersOpen,
    setFiltersOpen,
    inspecting,
    inspectGame: reader.one,
    refreshFacts,
    pageName,
    ...selected,
  };
}
export type Catalog = ReturnType<typeof useCatalog>;
