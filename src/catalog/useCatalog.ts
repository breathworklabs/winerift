import { useStores, titles } from './stores';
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
          if (next.issue === 'cancelled') setMessage(tr('Anulowano logowanie.'));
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
        if (snapshot?.account.id) void account('sync');
      })
      .catch((e) => onError(localizeError(e)));
    const update = () => {
      if (!document.hidden) void scan();
    };
    const off = backend.onChange(() => void scan());
    document.addEventListener('visibilitychange', update);
    window.addEventListener('focus', update);
    return () => {
      stopped = true;
      off();
      window.removeEventListener('focus', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, [backend, scan, account, apply, onError]);
  useEffect(() => {
    if (!backend) return;
    const timer = window.setInterval(
      () => {
        if (!document.hidden) void scan();
      },
      checking || transferring ? 2500 : 12000
    );
    return () => clearInterval(timer);
  }, [backend, checking, transferring, scan]);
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
  async function run(...command: SteamCommand) {
    if (!backend || queued !== undefined) return;
    const [id, action] = command;
    setQueued(id ?? 'downloads');
    setMessage('');
    try {
      const launched = await backend.action(...command);
      if (launched) {
        if (launched === 'direct') setMessage(tr('Uruchamianie przez Proton…'));
        else if (action === 'update') setMessage(tr('Na karcie gry w Steam kliknij „Aktualizuj”.'));
        else if (action !== 'folder') setMessage(tr('Przekazano do klienta Steam.'));
        if (['play', 'uninstall', 'install', 'update', 'downloads'].includes(action)) setChecking(true);
      }
    } catch (e) {
      onError(localizeError(e));
    } finally {
      setQueued(undefined);
      await scan();
    }
  }
  async function saveLaunch(id: number, value: SteamLaunch) {
    if (!backend) throw Error(tr('Aplikacja jest niedostępna.'));
    apply(await backend.saveLaunch(id, value));
    setMessage(tr('Zapisano ustawienia gry.'));
  }
  return { result, account, run, scan, queued, busy, message, saveLaunch, available: !!backend };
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
    if (!api) return;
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
  useEffect(() => {
    if (!api || !needsFacts || !inLibrary) {
      setInspecting(false);
      return;
    }
    let active = true;
    setInspecting(true);
    async function inspect() {
      const next: Record<string, Fact> = {};
      for (let i = 0; i < games.length && active; i += 4)
        await Promise.all(
          games.slice(i, i + 4).map(async (g) => {
            const script = g.launchScript ? await api!.getScriptProfile(g.id).catch(() => null) : null;
            const exe = g.executable || script?.executablePathHint;
            const fact: Fact = { runtime: script?.runtime, directory: exe || script?.gameHome };
            if (!offline[g.id] && exe)
              fact.reshade = await api!.reshade
                .inspect(exe)
                .then((x) => x.installed)
                .catch(() => undefined);
            if (g.wizardManaged && g.firejail?.enabled && !offline[g.id])
              fact.mods = await api!.mods
                .list(g.id)
                .then((state) => state.mods.some((m) => m.enabled))
                .catch(() => undefined);
            next[g.id] = fact;
          })
        );
      if (active) {
        setFacts(next);
        setInspecting(false);
      }
    }
    void inspect();
    return () => {
      active = false;
    };
  }, [api, needsFacts, inLibrary, games, offline]);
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
    pageName,
    ...selected,
  };
}
export type Catalog = ReturnType<typeof useCatalog>;
