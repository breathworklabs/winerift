import { ShareButton, useSharing } from './StreamSharing';
import { StreamReceivers } from './StreamReceivers';
import { RetroidButton, RetroidPanel, retroidMode } from './RetroidPanel';
import { RetroidPresence, useRetroidConnection } from './RetroidConnection';
import { DesktopPanel, UpdateToast, GameMenu, useDesktop, type Popup, type MenuAction } from './DesktopTools';
import type { Game } from './desktop';
import { Integrations, offline as offlinePrefs, type Preferences } from './Integrations';
import { useArtwork } from './useArtwork';
import { captureEntry, type EntryPosition, type RestoreEntry } from './catalog/entryNavigation';
import { PlayButton } from './PlayButton';
import { playDuration } from './playStatsData';
import { LibraryGrid } from './LibraryGrid';
import { Appearance } from './Appearance';
import { StoragePanel, GameDiskUsage } from './StoragePanel';
import { GameMods } from './GameMods';
import { statisticsGame, reportedBySteam, rankedBySteam } from './catalog/steamTime';
import { PlayStats } from './PlayStats';
import { titles } from './catalog/stores';
import { StoreAccount, StoreDialogs, StoreControls, StoreHero, StoreVersion } from './catalog/StoreViews';
import { useCatalog } from './catalog/useCatalog';
import { catalogArt } from './catalog/artworkPool';
import { CatalogSidebar } from './catalog/Sidebar';
import { SteamMenu, SteamAccount, steamPrimary } from './catalog/Steam';
import { SteamInstaller } from './catalog/SteamInstaller';
import { SteamDetail, steamTabName, type SteamTab } from './catalog/SteamDetail';
import { CollectionDialog, type CollectionRequest } from './catalog/Collections';
import type { Entry, Page, ViewState } from './catalog/types';
import { LaunchDiagnosis } from './LaunchDiagnosis';
import { RuntimeManager } from './RuntimeManager';
import { SaveBackups } from './SaveBackups';
import { useCoverUpdates } from './useCoverUpdates';
import { Settings, Star, Trash2, FolderPlus } from 'lucide-react';
import { tr, localizeError } from './i18n';
import { GameEditor } from './GameEditor';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { readLanguage, translate, type Language } from './i18n';
import { AddGameWizard, type InstallerWindowState } from './AddGameWizard';
import { bindMouseNavigation, type NavigationDirection } from './mouse-back';
import { createRoot } from 'react-dom/client';
import './style.css';
import './catalog/catalog.css';
import type { SteamMatch } from './SteamSearch';
import { ReShadeStatusBadge } from './components/ReShadeStatusBadge';
import { ReshadeSettings } from './components/ReshadeSettings';
import { ProfileRequirements } from './ProfileRequirements';

import { validateLaunchProfile, type LaunchProfile } from './profileTemplates';
import { GameUpdates } from './GameUpdates';
import { CompletionCard, HowLongToBeat, type HltbMatch } from './HowLongToBeat';
import { DeleteGameDialog } from './DeleteGameDialog';
import { ScriptProfilePreview, type ScriptProfile } from './ScriptProfilePreview';
import { LaunchCheck } from './LaunchCheck';
// Compare only editable fields. Cover art and playtime are saved separately.
function editValues(g: Game) {
  return JSON.stringify([
    g.name,
    g.executable ?? '',
    g.launchScript ?? '',
    g.workingDir ?? '',
    g.installDir ?? '',
    !!g.firejail?.enabled,
    g.firejail?.privateDir ?? '',
    g.firejail?.network !== false,
    !!g.showFps,
    g.wineBinary,
    g.protonPath,
    g.args ?? [],
    [...(g.dependencies ?? [])].sort(),
  ]);
}
function App() {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [language, setLanguage] = useState<Language>(() =>
    readLanguage(localStorage.getItem('wine-library-language'))
  );
  const [theme, setTheme] = useState<'dark' | 'light'>(() =>
    localStorage.getItem('wine-library-theme') === 'light' ? 'light' : 'dark'
  );
  const t = (key: Parameters<typeof translate>[1]) => translate(language, key);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('wine-library-theme', theme);
  }, [theme]);
  useEffect(() => {
    document.documentElement.lang = language;
    localStorage.setItem('wine-library-language', language);
    window.gameManager?.setLanguage?.(language);
  }, [language]);
  const [revision, setRevision] = useState(''),
    [games, setGames] = useState<Game[]>([]),
    [selected, setSelected] = useState<Game | null>(null),
    [error, setError] = useState(''),
    [editing, setEditing] = useState(false),
    [steamMessage, setSteamMessage] = useState(''),
    [launching, setLaunching] = useState<
      Record<string, 'starting' | 'running' | 'timerStopped' | 'stopping'>
    >({});
  const [favoriteBusy, setFavoriteBusy] = useState(false);
  const [steamId, setSteamId] = useState<string>();
  const [steamPopup, setSteamPopup] = useState<{ x: number; y: number; id: string }>();
  const [collection, setCollection] = useState<CollectionRequest>();
  const [notices, setNotices] = useState<
    Array<{ id: string; title: string; message: string; kind: 'success' | 'error' }>
  >([]);
  const gamesRef = useRef(games);
  gamesRef.current = games;
  function notify(id: string, title: string, message: string, kind: 'success' | 'error' = 'success') {
    setNotices((current) => [...current.filter((item) => item.id !== id), { id, title, message, kind }]);
    if (kind === 'success')
      window.setTimeout(() => setNotices((current) => current.filter((item) => item.id !== id)), 6000);
  }
  type View = {
    id: string | null;
    editing: boolean;
    settings: boolean;
    catalog: ViewState;
    steamId?: string;
    scroll: number;
    entry?: EntryPosition;
    tab: 'overview' | 'mods' | 'stats' | 'updates' | 'completion' | 'reshade' | 'saves' | 'diagnostics';
  };
  const history = useRef<View[]>([]);
  const forwardHistory = useRef<View[]>([]);
  const [historyCount, setHistoryCount] = useState(0),
    [forwardCount, setForwardCount] = useState(0);
  const [importBusy, setImportBusy] = useState(false),
    [importMessage, setImportMessage] = useState(''),
    [importError, setImportError] = useState(false);
  useEffect(() => {
    if (!importMessage || importBusy || importError) return;
    const timer = window.setTimeout(() => setImportMessage(''), 6000);
    return () => window.clearTimeout(timer);
  }, [importMessage, importBusy, importError]);
  const [savedGameId, setSavedGameId] = useState('');
  const [refreshFailure, setRefreshFailure] = useState('');
  const portableDialog = useRef<HTMLDialogElement>(null);
  const [portable, setPortable] = useState<{ root: string; files: string[] }>();
  const [wizardOpen, setWizardOpen] = useState(false);
  const [runtimes, setRuntimes] = useState<Array<{ kind: 'wine' | 'proton'; label: string; path: string }>>(
    []
  );
  const [runtimeError, setRuntimeError] = useState('');
  const [profileStore] = useState(() => {
    try {
      const data = JSON.parse(localStorage.getItem('wine-launch-profiles-v1') || '[]');
      if (!Array.isArray(data)) throw new Error(tr('Nieprawidłowy format profili'));
      return { profiles: data.map(validateLaunchProfile), error: false };
    } catch {
      return { profiles: [] as LaunchProfile[], error: true };
    }
  });
  const [profiles, setProfiles] = useState<LaunchProfile[]>(profileStore.profiles);

  const steamAutoAttempted = useRef(new Set<string>());
  const hltbAttempted = useRef(new Set<string>());
  const [hltbLoading, setHltbLoading] = useState<string | null>(null),
    [hltbUnavailable, setHltbUnavailable] = useState<string | null>(null);

  const [logs, setLogs] = useState<Array<{ source: string; text: string }> | null>(null),
    [logBusy, setLogBusy] = useState(false),
    [timeEditing, setTimeEditing] = useState(false),
    [timeMinutes, setTimeMinutes] = useState('0'),
    [deleting, setDeleting] = useState<Game | null>(null),
    [detailTab, setDetailTab] = useState<
      'overview' | 'mods' | 'stats' | 'updates' | 'completion' | 'reshade' | 'saves' | 'diagnostics'
    >('overview'),
    [profile, setProfile] = useState<ScriptProfile | null>(null);
  const api = window.gameManager;
  const [retroidDialog, setRetroidDialog] = useState<{ game: Game; copy: boolean }>();
  const retroidConnection = useRetroidConnection(api?.retroid);
  const sharing = useSharing(api?.sharing, games, setError);
  useEffect(
    () => api?.sharing?.onStarted((id) => setLaunching((prev) => ({ ...prev, [id]: 'running' }))),
    [api]
  );
  const [prefs, setPrefs] = useState<Preferences>(offlinePrefs);
  const [root, setRoot] = useState('');
  useEffect(() => {
    api?.privacy
      .get()
      .then((value) => {
        setRoot(value.root);
        setPrefs(value);
      })
      .catch((e) => setError(localizeError(e)));
  }, [api]);

  const showStats = !selected && !steamId && !settingsOpen && detailTab === 'stats';
  const content = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (selected && !editing && !settingsOpen) content.current?.scrollTo(0, 0);
  }, [selected?.id, editing, settingsOpen]);
  const coverUpdates = useCoverUpdates(
    games,
    prefs.news ? api : undefined,
    !selected && !steamId && !settingsOpen && !showStats,
    prefs.cache
  );
  const { status, offline, setTray, offer, setOffer, setAutomatic } = useDesktop(api, games, (id) => {
    if (!api) return;
    void api
      .getLibrary()
      .then((l) => {
        const game = l.games.find((g) => g.id === id);
        if (!game) {
          setError(tr('Nie znaleziono gry.'));
          return;
        }
        navigate(() => {
          pick(game);
          void launch(game);
        });
      })
      .catch((e) => setError(localizeError(e)));
  });

  const catalog = useCatalog({
    api,
    games,
    offline,
    shared: sharing.ids,
    launching,
    updates: coverUpdates.badges,
    onError: setError,
    language,
    inLibrary: !selected && !steamId && !settingsOpen && !showStats,
  });
  const steamItem = steamId ? catalog.byId.get(steamId) : undefined;
  const steamTab: SteamTab =
    detailTab === 'completion' || detailTab === 'updates' || detailTab === 'stats' || detailTab === 'reshade'
      ? detailTab
      : 'overview';
  function changeSteamTab(tab: SteamTab) {
    if (tab === steamTab) return;
    remember();
    setDetailTab(tab);
  }
  const contextEntry = steamPopup && catalog.byId.get(steamPopup.id);
  const position = useRef<Pick<View, 'scroll' | 'entry'> | null>(null);
  const restoreEntry = useRef<RestoreEntry>(null);
  const activeView = catalog.view;
  useLayoutEffect(() => {
    if (position.current !== null) {
      const { scroll: top, entry } = position.current;
      position.current = null;
      content.current?.scrollTo(0, top);
      // Virtual rows use the measured window width after the first layout.
      const frame = requestAnimationFrame(() => {
        if (!entry || !restoreEntry.current?.(entry)) content.current?.scrollTo(0, top);
      });
      return () => cancelAnimationFrame(frame);
    } else if (!editing) content.current?.scrollTo(0, 0);
  }, [activeView, steamId, selected?.id, settingsOpen, showStats]);
  useEffect(() => {
    if (steamId && !steamItem) setSteamId(undefined);
    if (steamPopup && !contextEntry) setSteamPopup(undefined);
  }, [steamItem, steamId, steamPopup, contextEntry]);
  const current = selected ? (games.find((g) => g.id === selected.id) ?? selected) : null;
  const [storageRevision, setStorageRevision] = useState(0);
  const [modRevision, setModRevision] = useState(0);
  const [modCount, setModCount] = useState(0);
  const [pendingSaves, setPendingSaves] = useState(false);
  const supportsMods = !!(current?.wizardManaged && !current.launchScript && current.firejail?.enabled);
  useEffect(() => {
    let active = true;
    setModCount(0);
    setPendingSaves(false);
    if (supportsMods && api && current)
      api.mods
        .list(current.id)
        .then((state) => {
          if (active) {
            setModCount(state.mods.filter((m) => m.enabled).length);
            setPendingSaves(state.pendingSaves);
          }
        })
        .catch(() => {});
    return () => {
      active = false;
    };
  }, [api, supportsMods, current?.id, current?.executable, modRevision]);
  const dirty = !!(
    editing &&
    !settingsOpen &&
    selected &&
    current &&
    editValues(selected) !== editValues(current)
  );
  useEffect(() => {
    if (!dirty) return;
    function guard(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [dirty]);
  const [saving, setSaving] = useState(false);
  const [leave, setLeave] = useState<null | (() => void)>(null);
  const leaveDialog = useRef<HTMLDialogElement>(null);
  function navigate(action: () => void) {
    if (saving || leave) return;
    if (!dirty) {
      action();
      return;
    }
    setLeave(() => action);
    leaveDialog.current?.showModal();
  }
  useEffect(() => {
    if (!dirty || wizardOpen || deleting || retroidDialog || leave || saving) return;
    function shortcut(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        if (!event.repeat) void save();
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  });
  function currentView(): View {
    return {
      id: selected?.id ?? null,
      editing,
      settings: settingsOpen,
      catalog: activeView,
      steamId,
      scroll: content.current?.scrollTop || 0,
      entry: captureEntry(content.current),
      tab: detailTab,
    };
  }
  function remember() {
    history.current.push(currentView());
    setHistoryCount(history.current.length);
    forwardHistory.current = [];
    setForwardCount(0);
  }
  function restoreView(view: View) {
    setSettingsOpen(view.settings);
    position.current = { scroll: view.scroll, entry: view.entry };
    catalog.change({
      ...view.catalog,
      page:
        view.catalog.page.startsWith('collection-') &&
        !catalog.shelves.collections.some((c) => c.id === view.catalog.page)
          ? 'all'
          : view.catalog.page,
    });
    setSteamId(view.steamId && catalog.byId.has(view.steamId) ? view.steamId : undefined);
    setDetailTab(view.tab);
    setSelected(view.id ? (games.find((g) => g.id === view.id) ?? null) : null);
    setEditing(view.id ? view.editing : false);
    setError('');
    setSteamMessage('');
  }
  function back() {
    const previous = history.current.pop();
    if (!previous) return;
    forwardHistory.current.push(currentView());
    setHistoryCount(history.current.length);
    setForwardCount(forwardHistory.current.length);
    restoreView(previous);
  }
  function forward() {
    const next = forwardHistory.current.pop();
    if (!next) return;
    history.current.push(currentView());
    setHistoryCount(history.current.length);
    setForwardCount(forwardHistory.current.length);
    restoreView(next);
  }
  const navigationRef = useRef<(direction: NavigationDirection) => void>(() => {});
  navigationRef.current = (direction) => {
    const retroid = document.querySelector<HTMLDialogElement>('.retroid-panel[open]');
    if (retroid) {
      if (direction === 'back') retroid.requestClose();
      return;
    }
    if (collection || catalog.filtersOpen) {
      if (direction === 'back') {
        setCollection(undefined);
        catalog.setFiltersOpen(false);
      }
      return;
    }
    if (wizardOpen) return;
    if (deleting) {
      if (direction === 'back')
        content.current?.querySelector<HTMLDialogElement>('.delete-dialog')?.requestClose();
      return;
    }
    navigate(direction === 'back' ? back : forward);
  };
  useEffect(
    () =>
      bindMouseNavigation(
        (direction) => navigationRef.current(direction),
        window,
        (callback) => api?.onMouseNavigation(callback)
      ),
    []
  );
  useEffect(() => {
    if (!api || !editing || !selected || selected.launchScript) return;
    let active = true;
    setRuntimeError('');
    api
      .detectRuntimes()
      .then((value) => {
        if (active) setRuntimes(value);
      })
      .catch((reason) => {
        if (active) setRuntimeError(localizeError(reason));
      });
    return () => {
      active = false;
    };
  }, [editing, selected?.id, selected?.launchScript, api]);
  function openEdit() {
    remember();
    setSelected((current) => games.find((game) => game.id === current?.id) ?? current);
    setEditing(true);
  }
  async function addGame() {
    if (!api) return;
    if (api.portable) {
      try {
        setPortable(await api.portable.list());
        portableDialog.current?.showModal();
      } catch (e) {
        setError(localizeError(e));
      }
      return;
    }
    setRuntimeError('');
    setError('');
    try {
      setRuntimes(await api.detectRuntimes());
    } catch (e) {
      setRuntimes([]);
      notify(
        'runtime',
        tr('Dodaj grę'),
        `${tr('Nie udało się wykryć środowisk: ')} ${localizeError(e)}`,
        'error'
      );
    }
    setWizardOpen(true);
  }
  function library(page: Page = 'all') {
    if (settingsOpen || selected || steamId || showStats || activeView.page !== page) remember();
    setDetailTab('overview');
    setSettingsOpen(false);
    setSteamId(undefined);
    if (activeView.page !== page) {
      const filters = { ...activeView.filters };
      if (['steam', 'wine', 'epic', 'gog'].includes(page)) delete filters.source;
      const quick = page === 'wine' && activeView.quick === 'updates' ? 'all' : activeView.quick;
      catalog.change({ page, filters, quick });
    } else content.current?.scrollTo(0, 0);
    setSelected(null);
    setEditing(false);
    setError('');
  }
  function chooseEntry(entry: Entry) {
    if (entry.remote) {
      if (entry.state === 'installing') catalog.stores.show(true);
      else catalog.stores.open(entry.product);
      return;
    }
    navigate(() => {
      if (entry.game) {
        pick(entry.game);
        return;
      }
      if (steamId !== entry.id || settingsOpen) remember();
      setSettingsOpen(false);
      setSelected(null);
      setEditing(false);
      setDetailTab('overview');
      setSteamId(entry.id);
      setError('');
    });
  }
  function playEntry(entry: Entry) {
    if (entry.remote) return chooseEntry(entry);
    if (entry.product && entry.state === 'updating') return catalog.stores.show(true);
    if (entry.product && entry.state === 'update') {
      pick(entry.game!);
      setDetailTab('updates');
      return;
    }
    if (entry.game) {
      void launch(entry.game);
      return;
    }
    if (entry.steam.tracking) return;
    const { action } = steamPrimary(entry.steam);
    if (action === 'scan') void catalog.steam.scan();
    else void catalog.steam.run(entry.steam.appId, action);
  }
  async function showSavedGame(id: string) {
    if (!api) return;
    setWizardOpen(false);
    setRefreshFailure('');
    setSavedGameId(id);
    try {
      const latest = await api.getLibrary();
      const game = latest.games.find((item) => item.id === id);
      if (!game) throw new Error(tr('Nie znaleziono gry.'));
      setGames(latest.games);
      setRevision(latest.revision);
      setSavedGameId('');
      catalog.change({ query: '', page: 'all', filters: {}, quick: 'all' });
      pick(game);
      notify('added', tr('Gra została dodana do biblioteki.'), game.name);
    } catch (reason) {
      setRefreshFailure(localizeError(reason));
    }
  }
  useEffect(
    () =>
      api?.stores?.onChange((library) => {
        if (library) void refresh().catch((e) => setError(localizeError(e)));
      }),
    [api]
  );
  async function refresh() {
    if (api) {
      const library = await api.getLibrary();
      setGames(library.games);
      setRevision(library.revision);
    }
  }
  useEffect(() => {
    if (!api) return;
    let active = true;
    api
      .runningGames(true)
      .then((ids) => {
        if (active && ids.length)
          setLaunching((prev) => ({
            ...Object.fromEntries(
              ids.map(({ id, timerStopped }) => [id, timerStopped ? 'timerStopped' : 'running'])
            ),
            ...prev,
          }));
      })
      .catch((e) => setError(localizeError(e)));
    return () => {
      active = false;
    };
  }, [api]);
  useEffect(() => {
    refresh().catch((e) => setError(localizeError(e)));
    const offError = api?.onLaunchError((e) => {
      setLaunching((current) => {
        const next = { ...current };
        delete next[e.id];
        return next;
      });
      notify(`launch-error-${e.id}`, tr('Błąd uruchamiania'), localizeError(e), 'error');
    });
    const offTime = api?.onPlaytimeEnded((result) => {
      if (result.reason === 'save-recovered') {
        notify(
          `ended-${result.id}`,
          tr('Zapisano czas poprzedniej sesji'),
          `${gamesRef.current.find((g) => g.id === result.id)?.name || tr('Gra')} · ${result.seconds} s`
        );
        refresh().catch((e) => setError(localizeError(e)));
        return;
      }
      setLaunching((current) => {
        const next = { ...current };
        delete next[result.id];
        return next;
      });
      const name = gamesRef.current.find((g) => g.id === result.id)?.name || tr('Gra');
      if (result.newSaves) setModRevision((n) => n + 1);
      if (result.newSaves)
        notify(
          'mods-' + result.id,
          name,
          tr('Zapisy w sesji modów różnią się od zapisów gry. Sprawdź je w zakładce Mody.'),
          'error'
        );
      if (result.reason === 'save-pending' || result.reason === 'save-memory-only') {
        const message =
          result.reason === 'save-pending'
            ? tr('WineRift ponowi zapis przy następnym starcie aplikacji lub gry.')
            : tr('Wynik jest tylko w pamięci. Zwolnij miejsce i ponów zapis przed zamknięciem WineRift.');
        notify(
          `ended-${result.id}`,
          tr('Nie udało się zapisać czasu gry'),
          `${name} · ${result.seconds} s. ${message}`,
          'error'
        );
      } else if (result.reason === 'd3dcompiler_43') {
        notify(
          `ended-${result.id}`,
          tr('Błąd uruchamiania'),
          name +
            ' · ' +
            tr(
              'Kompilacja efektów DirectX 9 nie powiodła się. Sprawdź D3DCompiler 43 w zakładce Diagnostyka.'
            ),
          'error'
        );
      } else if (result.reason === 'steam-client-missing' || result.reason === 'disk-full') {
        const message =
          result.reason === 'disk-full'
            ? tr('Brak miejsca lub przekroczony limit dysku przy starcie Protona.')
            : tr('Proton nie załadował biblioteki klienta Steam. Sprawdź log w Diagnostyce.');
        notify(`ended-${result.id}`, tr('Błąd uruchamiania'), name + ' · ' + message, 'error');
      } else if (result.trackingReliable === false)
        notify(
          `ended-${result.id}`,
          tr('Nie udało się zmierzyć czasu'),
          `${name}: ${result.reason === 'process-check-failed' ? tr('Nie udało się sprawdzić procesów gry; czas sesji nie został zapisany.') : tr('Nie udało się wiarygodnie ustalić czasu sesji; czas nie został zapisany.')}`,
          'error'
        );
      else
        notify(
          `ended-${result.id}`,
          tr('Pomiar zakończony'),
          `${name}: ${tr('zapisano')} ${Math.floor((result.seconds ?? 0) / 60)} min ${Math.floor((result.seconds ?? 0) % 60)} s.`
        );
      refresh().catch((e) => setError(localizeError(e)));
    });
    return () => {
      offError?.();
      offTime?.();
    };
  }, []);
  const artLayout = useMemo(
    () =>
      JSON.stringify([
        catalog.rows.map((g) => g.id),
        activeView.size,
        activeView.mode,
        steamId,
        settingsOpen,
        showStats,
      ]),
    [catalog.rows, activeView.size, activeView.mode, steamId, settingsOpen, showStats]
  );
  const { localCovers, artwork, artStatus, clearArt, missingArt } = useArtwork(
    api,
    games,
    prefs,
    !editing && !settingsOpen && !steamId && !showStats ? current?.id : undefined,
    artLayout
  );
  async function act(fn: () => Promise<unknown>) {
    try {
      setError('');
      await fn();
      await refresh();
    } catch (e) {
      setError(localizeError(e));
    }
  }
  async function importGames() {
    if (!api || importBusy) return;
    setImportBusy(true);
    setImportMessage(tr('Importowanie gier…'));
    setImportError(false);
    try {
      const result = await api.importLegacyMenu();
      await refresh();
      setImportMessage(
        result.games.length
          ? language === 'en'
            ? `Imported games: ${result.games.length}. In library: ${result.total}.`
            : `Zaimportowano gier: ${result.games.length}. W bibliotece: ${result.total}.`
          : tr('Nie znaleziono nowych gier do zaimportowania.')
      );
    } catch (e) {
      setImportError(true);
      setImportMessage(`${tr('Import nie powiódł się: ')} ${localizeError(e)}`);
    } finally {
      setImportBusy(false);
    }
  }
  async function toggleFavorite(game: Game) {
    if (!api || favoriteBusy) return;
    setFavoriteBusy(true);
    try {
      const latest = await api.getLibrary();
      const found = latest.games.find((g) => g.id === game.id);
      if (!found) throw new Error(tr('Nie znaleziono gry.'));
      const favorite = !found.favorite;
      await api.saveLibrary({
        revision: latest.revision,
        games: latest.games.map((g) => (g.id === game.id ? { ...g, favorite } : g)),
      });
      await refresh();
      setSelected((current) => (current?.id === game.id ? { ...current, favorite } : current));
      notify(
        `favorite-${game.id}`,
        favorite ? tr('Dodano do ulubionych') : tr('Usunięto z ulubionych'),
        game.name
      );
    } catch (e) {
      notify(`favorite-error-${game.id}`, tr('Nie udało się zmienić ulubionych'), localizeError(e), 'error');
    } finally {
      setFavoriteBusy(false);
    }
  }
  const [checkRevision, setCheckRevision] = useState(0);
  async function repairExecutable(id: string) {
    const latest = await api?.repairExe(id);
    if (!latest) return;
    setGames(latest.games);
    setRevision(latest.revision);
    setSelected((current) =>
      current?.id === id ? (latest.games.find((item) => item.id === id) ?? current) : current
    );
    setNotices((current) => current.filter((item) => item.id !== 'launch-error-' + id));
  }
  async function forceStop(id: string) {
    const previous = launching[id];
    if (!api || (previous !== 'running' && previous !== 'timerStopped')) return;
    setLaunching((prev) => ({ ...prev, [id]: 'stopping' }));
    try {
      if (await api.forceStop(id)) return;
    } catch (e) {
      notify('stop-' + id, tr('Nie udało się zatrzymać gry'), localizeError(e), 'error');
    }
    setLaunching((prev) => (prev[id] === 'stopping' ? { ...prev, [id]: previous } : prev));
  }
  async function launch(game: Game, withoutMods = false) {
    if (!api || launching[game.id]) return;
    if (offline[game.id]) {
      setError(tr('Brak dostępu do pliku lub dysku') + ' · ' + offline[game.id]);
      return;
    }
    setError('');
    setLaunching((current) => ({ ...current, [game.id]: 'starting' }));
    try {
      setCheckRevision((value) => value + 1);
      const result = await api.launchGame({ ...game, withoutMods });
      if (result.fpsUnavailable)
        notify(
          'fps-' + game.id,
          game.name,
          tr('Nie znaleziono MangoHud. Gra uruchamia się bez licznika FPS.'),
          'error'
        );
      if (result.blocked) {
        setLaunching((current) => {
          const next = { ...current };
          delete next[game.id];
          return next;
        });
        return;
      }
      setLaunching((current) =>
        current[game.id] === 'starting' ? { ...current, [game.id]: 'running' } : current
      );
    } catch (e) {
      setLaunching((current) => {
        const next = { ...current };
        delete next[game.id];
        return next;
      });
      notify(
        `launch-error-${game.id}`,
        tr('Błąd uruchamiania'),
        `${game.name}: ${localizeError(e)}`,
        'error'
      );
    }
  }
  async function showLogs(game: Game) {
    if (!api) return;
    setLogBusy(true);
    setError('');
    try {
      setLogs(await api.getDiagnostics(game.id));
    } catch (e) {
      setError(`${tr('Nie udało się odczytać logu: ')} ${localizeError(e)}`);
    } finally {
      setLogBusy(false);
    }
  }
  async function saveTime(game: Game) {
    if (!api) return;
    const minutes = Number(timeMinutes);
    if (!Number.isSafeInteger(minutes) || minutes < 0 || minutes > 52596000) {
      setError(tr('Podaj poprawną liczbę minut.'));
      return;
    }
    try {
      setError('');
      await api.setPlaytime(game.id, minutes * 60 + ((current?.playtimeSeconds ?? 0) % 60));
      await refresh();
      setTimeEditing(false);
    } catch (e) {
      setError(`${tr('Nie udało się zapisać czasu: ')} ${localizeError(e)}`);
    }
  }
  async function saveHltb(gameId: string, hltb: HltbMatch) {
    if (!api) throw new Error(tr('Aplikacja jest niedostępna.'));
    const latest = await api.getLibrary();
    if (!latest.games.some((g) => g.id === gameId)) throw new Error(tr('Nie znaleziono gry.'));
    await api.saveLibrary({
      revision: latest.revision,
      games: latest.games.map((g) => (g.id === gameId ? { ...g, hltb } : g)),
    });
    await refresh();
  }
  async function saveVersion(gameId: string, version: string) {
    if (!api) throw new Error(tr('Aplikacja jest niedostępna.'));
    const latest = await api.getLibrary();
    if (!latest.games.some((g) => g.id === gameId)) throw new Error(tr('Nie znaleziono gry.'));
    await api.saveLibrary({
      revision: latest.revision,
      games: latest.games.map((g) =>
        g.id === gameId
          ? {
              ...g,
              installedVersion: version,
              versionSource: version ? 'manual' : undefined,
              versionDate: Date.now(),
            }
          : g
      ),
    });
    await refresh();
  }
  useEffect(() => {
    if (missingArt === '[]') return;
    let cancelled = false;
    const timer = setTimeout(() => void repairCovers(new Set(JSON.parse(missingArt)), () => cancelled), 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [missingArt, prefs]);
  async function repairCovers(ids: Set<number>, cancelled: () => boolean) {
    if (!api) return;
    try {
      const first = await api.getLibrary();
      const old = first.games.filter((g) => g.steam && ids.has(g.steam.appId) && !g.steam.portraitImage);
      const fixes = new Map<number, Pick<SteamMatch, 'portraitImage' | 'heroImage'>>();
      for (const game of old) {
        if (cancelled()) break;
        try {
          const result = await api.getSteamArtwork(game.steam!.appId);
          if (result?.portraitImage) fixes.set(game.steam!.appId, result);
        } catch {
          /* Retry on next launch. */
        }
      }
      if (!fixes.size) return;
      const latest = await api.getLibrary();
      const games = latest.games.map((g) =>
        g.steam && !g.steam.portraitImage && fixes.has(g.steam.appId)
          ? {
              ...g,
              steam: {
                ...g.steam,
                portraitImage: fixes.get(g.steam.appId)!.portraitImage,
                heroImage: g.steam.heroImage || fixes.get(g.steam.appId)!.heroImage,
              },
            }
          : g
      );
      await api.saveLibrary({ games, revision: latest.revision });
      await refresh();
    } catch {
      /* Leave existing entries intact; retry on next launch. */
    }
  }
  async function chooseSteam(steam: SteamMatch) {
    if (!selected || !api) return;
    setSteamMessage('');
    try {
      steam = (await api.getSteamGame(steam.appId)) ?? steam;
    } catch {
      /* Use search result when details are unavailable. */
    }
    const updated = { ...selected, steam };
    setSelected(updated);
    try {
      const library = await api.getLibrary();
      const existing = library.games.find((game) => game.id === selected.id);
      if (!existing) {
        setSteamMessage(tr('Wybrano okładkę. Zapisz grę, aby ją zachować.'));
        return;
      }
      await api.saveLibrary({
        revision: library.revision,
        games: library.games.map((game) => (game.id === selected.id ? { ...game, steam } : game)),
      });
      await refresh();
      setSteamMessage(tr('Okładka i połączenie ze Steam zostały zapisane.'));
    } catch (e) {
      setSteamMessage(`${tr('Nie udało się zapisać okładki: ')} ${localizeError(e)}`);
    }
  }
  async function save() {
    if (!dirty || saving || !selected || !api || !selected.name.trim()) return;
    setSaving(true);
    try {
      await act(async () => {
        const previous = games.find((g) => g.id === selected.id);
        if (!previous) throw new Error(tr('Nie znaleziono gry.'));
        const { steam, hltb, playtimeSeconds, installedVersion, versionSource, versionDate } = previous;
        const updated = {
          ...previous,
          ...selected,
          steam,
          hltb,
          playtimeSeconds,
          installedVersion,
          versionSource,
          versionDate,
        };
        await api.saveLibrary({
          revision,
          games: games.map((game) => (game.id === selected.id ? updated : game)),
        });
        const latest = await api.getLibrary();
        setGames(latest.games);
        setRevision(latest.revision);
        setSelected(latest.games.find((game) => game.id === selected.id) ?? updated);
        if (history.current.at(-1)?.id === selected.id && !history.current.at(-1)?.editing) {
          history.current.pop();
          setHistoryCount(history.current.length);
        }
        setEditing(false);
        notify('saved-' + updated.id, updated.name, tr('Zapisano ustawienia gry.'));
      });
    } finally {
      setSaving(false);
    }
  }
  useEffect(() => {
    if (
      !prefs.metadata ||
      !api ||
      !selected ||
      selected.store ||
      selected.steam ||
      steamAutoAttempted.current.has(selected.id)
    )
      return;
    const game = selected;
    steamAutoAttempted.current.add(game.id);
    void (async () => {
      try {
        const matches = await api.searchSteamGames(game.name);
        const exact = matches.filter(
          (item) => item.name.trim().toLocaleLowerCase() === game.name.trim().toLocaleLowerCase()
        );
        if (exact.length !== 1) return;
        const steam = await api.getSteamGame(exact[0].appId);
        if (!steam || steam.type !== 'game') return;
        const latest = await api.getLibrary();
        const found = latest.games.find((item) => item.id === game.id);
        if (!found || found.steam || found.name !== game.name) return;
        await api.saveLibrary({
          revision: latest.revision,
          games: latest.games.map((item) => (item.id === game.id ? { ...item, steam } : item)),
        });
        await refresh();
        setSelected((item) => (item?.id === game.id && !item.steam ? { ...item, steam } : item));
        notify(`steam-auto-${game.id}`, tr('Grafika gry dodana'), `Dopasowano ${steam.name} ze Steam.`);
      } catch {
        /* Brak pewnego dopasowania nie blokuje korzystania z gry. */
      }
    })();
  }, [selected?.id, selected?.steam, prefs.metadata]);

  useEffect(() => {
    if (!api || !selected?.launchScript) return;
    let cancelled = false;
    void api
      .getScriptProfile(selected.id)
      .then((result) => {
        if (!cancelled) setProfile(result);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [selected?.id, selected?.launchScript]);

  const diagnosis = api && current && (
    <LaunchDiagnosis
      key={current.id}
      api={api}
      game={current}
      compact={detailTab === 'overview'}
      revision={checkRevision}
      running={!!launching[current.id]}
      onEdit={openEdit}
      onDetails={() => {
        remember();
        setDetailTab('diagnostics');
      }}
      onGraphics={() => {
        remember();
        setDetailTab('reshade');
      }}
      onRefresh={() => {
        setLogs(null);
        setCheckRevision((n) => n + 1);
      }}
    />
  );
  async function checkLocalVersion(id: string, force = false) {
    if (!api) return;
    const result = await api.detectGameVersion(id, force);
    if (!result) return;
    const latest = await api.getLibrary();
    const game = latest.games.find((g) => g.id === id);
    // Older libraries did not record provenance. Preserve those values like manual edits.
    if (
      !game ||
      game.executable !== current?.executable ||
      (game.installedVersion && (!game.versionSource || game.versionSource === 'manual'))
    )
      return;
    if (
      game.installedVersion === result.version &&
      game.versionSource === result.source &&
      (!result.loggedAt || result.loggedAt === game.versionDate)
    )
      return;
    await api.saveLibrary({
      revision: latest.revision,
      games: latest.games.map((g) =>
        g.id === id
          ? {
              ...g,
              installedVersion: result.version,
              versionSource: result.source,
              versionDate: result.loggedAt ?? Date.now(),
            }
          : g
      ),
    });
    await refresh();
  }
  useEffect(() => {
    if (
      current &&
      (!current.installedVersion || (current.versionSource && current.versionSource !== 'manual'))
    )
      void checkLocalVersion(current.id).catch(() => {});
  }, [
    current?.id,
    current?.executable,
    current?.versionSource === 'manual',
    current?.installedVersion === '',
  ]);

  useEffect(() => {
    if (
      !prefs.hltb ||
      !api ||
      !selected ||
      editing ||
      current?.hltb ||
      !games.some((g) => g.id === selected.id) ||
      hltbAttempted.current.has(selected.id)
    )
      return;
    const id = selected.id,
      name = selected.name;
    let cancelled = false;
    hltbAttempted.current.add(id);
    setHltbLoading(id);
    setHltbUnavailable(null);
    const normalize = (text: string) => text.normalize('NFKC').trim().toLocaleLowerCase();
    api
      .searchHltb(name)
      .then(async (results) => {
        if (cancelled) return;
        const exact = results.filter((item) => normalize(item.name) === normalize(name));
        if (exact.length === 1) {
          const latest = await api.getLibrary();
          if (cancelled) return;
          const game = latest.games.find((g) => g.id === id);
          if (game && !game.hltb) {
            await api.saveLibrary({
              revision: latest.revision,
              games: latest.games.map((g) =>
                g.id === id ? { ...g, hltb: { ...exact[0], checkedAt: new Date().toISOString() } } : g
              ),
            });
            await refresh();
          }
        } else if (!cancelled) setHltbUnavailable(id);
      })
      .catch(() => {
        if (!cancelled) setHltbUnavailable(id);
      })
      .finally(() => {
        if (!cancelled) setHltbLoading(null);
      });
    return () => {
      cancelled = true;
      hltbAttempted.current.delete(id);
    };
  }, [prefs.hltb, selected?.id, editing, current?.hltb?.id]);

  const pick = (g: Game) => {
    setSteamId(undefined);
    setSettingsOpen(false);
    setDetailTab('overview');
    setProfile(null);
    setLogs(null);
    setTimeEditing(false);
    if (settingsOpen || selected?.id !== g.id || editing) remember();
    setSelected(g);
    setSteamMessage('');
    setEditing(false);
    setError('');
  };
  const [popup, setPopup] = useState<Popup>();
  function command(game: Game, action: MenuAction) {
    if (action === 'gameDir' || action === 'prefixDir' || action === 'saveDir' || action === 'logDir') {
      void api?.tools.folder(game.id, action).catch((e) => setError(localizeError(e)));
      return;
    }
    if (action === 'menu' || action === 'desktop') {
      void api?.tools
        .shortcut(game.id, action)
        .then((file) => {
          if (file) notify('shortcut', tr('Skrót jest gotowy'), file);
        })
        .catch((e) => setError(localizeError(e)));
      return;
    }
    if (action === 'collection') {
      setCollection({ entryId: game.id });
      return;
    }
    if (action === 'favorite') {
      void toggleFavorite(game);
      return;
    }
    if (action === 'copyRetroid') {
      setRetroidDialog({ game, copy: true });
      return;
    }
    if (action === 'remove') {
      if (game.id === selected?.id) navigate(() => setDeleting(game));
      else setDeleting(game);
      return;
    }
    navigate(() => {
      pick(game);
      if (action === 'launch') void launch(game);
      if (action === 'edit') setEditing(true);
      if (action === 'saves') setDetailTab('saves');
    });
  }
  return (
    <main
      className="app-shell"
      onContextMenu={(event) => {
        const steamEl = (event.target as Element).closest<HTMLElement>('[data-steam]');
        if (steamEl) {
          event.preventDefault();
          const box = steamEl.getBoundingClientRect();
          setSteamPopup({
            id: 'steam:' + steamEl.dataset.steam,
            x: event.clientX || box.left,
            y: event.clientY || box.top,
          });
          return;
        }
        const el = (event.target as Element).closest<HTMLElement>('[data-art]');
        const remote = catalog.byId.get(el?.dataset.art || '');
        if (remote?.remote) {
          event.preventDefault();
          setCollection({ entryId: remote.id });
          return;
        }
        const game = games.find((g) => g.id === el?.dataset.art);
        if (!game || !el) return;
        event.preventDefault();
        const box = el.getBoundingClientRect();
        setPopup({ game, x: event.clientX || box.left, y: event.clientY || box.top });
      }}
    >
      <StoreDialogs catalog={catalog} collect={(entryId) => setCollection({ entryId })} />
      {api?.steamLibrary && (
        <SteamInstaller api={api.steamLibrary} steam={catalog.steam} metadata={prefs.metadata} />
      )}
      {collection && (
        <CollectionDialog request={collection} close={() => setCollection(undefined)} catalog={catalog} />
      )}
      {steamPopup && contextEntry?.steam && (
        <SteamMenu
          entry={contextEntry}
          catalog={catalog}
          point={steamPopup}
          pick={() => chooseEntry(contextEntry)}
          collect={() => setCollection({ entryId: contextEntry.id })}
          close={() => setSteamPopup(undefined)}
        />
      )}
      {catalog.steam.message && (
        <div className="steam-notice" role="status">
          {catalog.steam.message}
        </div>
      )}
      {popup && (
        <GameMenu
          popup={popup}
          close={() => setPopup(undefined)}
          select={(action) => command(popup.game, action)}
          running={!!launching[popup.game.id]}
          offline={!!offline[popup.game.id]}
          canCopyToRetroid={!!api?.retroid && retroidMode(popup.game) === 'copy'}
        />
      )}
      {api?.retroid && retroidDialog && (
        <RetroidPanel
          game={retroidDialog.game}
          copy={retroidDialog.copy}
          api={api.retroid}
          connection={retroidConnection}
          language={language}
          running={!!launching[retroidDialog.game.id]}
          onClose={() => setRetroidDialog(undefined)}
          refresh={refresh}
        />
      )}
      {api?.portable && (
        <dialog ref={portableDialog} className="leave-editor" aria-labelledby="portable-title">
          <h2 id="portable-title">WineRift · Flatpak</h2>
          <p>
            {language === 'pl'
              ? 'Skopiuj folder gry do poniższego katalogu i ponownie kliknij Dodaj grę.'
              : 'Copy your game folder here and click Add game again.'}
          </p>
          <code style={{ overflowWrap: 'anywhere' }}>{portable?.root}</code>
          <p>
            {language === 'pl'
              ? 'Tylko zaufane gry offline. Gry mają osobne prefixy, ale współdzielą dane aplikacji bez Firejaila.'
              : 'Trusted offline games only. Games have separate prefixes but share app data without Firejail.'}
          </p>
          {portable?.files.map((file) => (
            <button
              key={file}
              className="secondary"
              style={{ display: 'block', marginBottom: 8, overflowWrap: 'anywhere', whiteSpace: 'normal' }}
              onClick={async () => {
                portableDialog.current?.close();
                try {
                  await api.portable!.add(file);
                  await refresh();
                } catch (e) {
                  setError(localizeError(e));
                }
              }}
            >
              {file}
            </button>
          ))}
          <button className="secondary" onClick={() => portableDialog.current?.close()}>
            {language === 'pl' ? 'Zamknij' : 'Close'}
          </button>
        </dialog>
      )}
      <dialog
        ref={leaveDialog}
        className="leave-editor"
        aria-labelledby="leave-title"
        onCancel={() => setLeave(null)}
      >
        <h2 id="leave-title">{tr('Niezapisane zmiany')}</h2>
        <p>{tr('Jeśli wyjdziesz teraz, utracisz zmiany w ustawieniach gry.')}</p>
        <div className="delete-actions">
          <button
            onClick={() => {
              leaveDialog.current?.close();
              setLeave(null);
            }}
          >
            {tr('Wróć do edycji')}
          </button>
          <button
            onClick={() => {
              leaveDialog.current?.close();
              setLeave(null);
              setSelected(current);
              leave?.();
            }}
          >
            {tr('Wyjdź bez zapisywania')}
          </button>
        </div>
      </dialog>
      <div className="toast-stack" aria-label={tr('Powiadomienia')}>
        {offer && api?.tools && (
          <UpdateToast api={api.tools} offer={offer} close={() => setOffer(undefined)} />
        )}
        {importMessage && (
          <div
            className={`status-toast ${importError ? 'status-toast-error' : importBusy ? 'status-toast-busy' : 'status-toast-success'}`}
            role={importError ? 'alert' : 'status'}
          >
            <span className="status-toast-icon" aria-hidden="true">
              {importBusy ? '' : importError ? '!' : '✓'}
            </span>
            <div className="status-toast-content">
              <strong>
                {importBusy
                  ? tr('Importowanie gier')
                  : importError
                    ? tr('Błąd importu')
                    : tr('Import zakończony')}
              </strong>
              <p>{importMessage}</p>
            </div>
            {!importBusy && (
              <button
                className="status-toast-close"
                aria-label={tr('Zamknij powiadomienie')}
                onClick={() => setImportMessage('')}
              >
                ×
              </button>
            )}
          </div>
        )}
        {Object.entries(launching).map(([id, state]) => (
          <div
            className={`status-toast ${state === 'starting' ? 'status-toast-busy' : 'status-toast-tracking'}`}
            role="status"
            key={id}
          >
            <span className="status-toast-icon" aria-hidden="true">
              {state === 'starting' ? '' : '●'}
            </span>
            <div className="status-toast-content">
              <strong>
                {state === 'starting'
                  ? tr('Uruchamianie gry')
                  : state === 'timerStopped'
                    ? tr('Pomiar zakończony')
                    : tr('Pomiar czasu gry')}
              </strong>
              <p>
                {games.find((g) => g.id === id)?.name || 'Gra'}:{' '}
                {state === 'starting'
                  ? tr('trwa uruchamianie…')
                  : state === 'timerStopped'
                    ? tr('Gra nadal działa. Czas do zatrzymania pomiaru zapisze się po zamknięciu gry.')
                    : tr('pomiar trwa. Czas zapisze się po zakończeniu gry.')}
              </p>
            </div>
          </div>
        ))}
        {notices.map((notice) => (
          <div
            className={`status-toast status-toast-${notice.kind}`}
            role={notice.kind === 'error' ? 'alert' : 'status'}
            key={notice.id}
          >
            <span className="status-toast-icon" aria-hidden="true">
              {notice.kind === 'error' ? '!' : '✓'}
            </span>
            <div className="status-toast-content">
              <strong>{notice.title}</strong>
              <p>{notice.message}</p>
            </div>
            <button
              className="status-toast-close"
              aria-label={tr('Zamknij powiadomienie')}
              onClick={() => setNotices((current) => current.filter((item) => item.id !== notice.id))}
            >
              ×
            </button>
          </div>
        ))}
      </div>
      <aside className="sidebar">
        <div className="brand">
          <img className="brand-icon" src="./icon.png" alt="" />
          <div>
            <strong>
              WINERIFT{' '}
              <small title={status.version} style={{ display: 'inline', color: 'var(--aqua)' }}>
                {status.buildLabel}
              </small>
            </strong>
            <small>{t('collection')}</small>
          </div>
        </div>
        <CatalogSidebar
          catalog={catalog}
          language={language}
          images={prefs.images}
          cache={prefs.cache}
          selectedId={steamId || current?.id}
          stats={showStats}
          settings={settingsOpen}
          artwork={artwork}
          localCovers={localCovers}
          go={(page) => navigate(() => library(page))}
          showStats={() =>
            navigate(() => {
              if (showStats) return;
              remember();
              setSelected(null);
              setSteamId(undefined);
              setEditing(false);
              setSettingsOpen(false);
              setDetailTab('stats');
              setError('');
            })
          }
          choose={chooseEntry}
          add={() =>
            navigate(() => {
              void addGame();
            })
          }
          collect={setCollection}
        />
        <div className="import-area">
          <button className="import" disabled={importBusy} onClick={importGames}>
            {importBusy ? tr('◌　Importowanie…') : `＋　${t('importGames')}`}
          </button>
          <button
            className={`settings-nav ${settingsOpen ? 'active' : ''}`}
            onClick={() =>
              navigate(() => {
                if (!settingsOpen) {
                  remember();
                  setSettingsOpen(true);
                  setError('');
                }
              })
            }
          >
            ⚙　{t('settings')}
          </button>
        </div>
      </aside>
      <section className="content" ref={content}>
        {current && !editing && !settingsOpen && detailTab !== 'mods' && pendingSaves && (
          <div className="session-warning" role="status">
            {tr('Zapisy w sesji modów różnią się od zapisów gry. Sprawdź je w zakładce Mody.')}
            <button onClick={() => setDetailTab('mods')}>{tr('Mody')}</button>
          </div>
        )}
        {current && offline[current.id] && (
          <div className="session-warning" role="status">
            {tr('Brak dostępu do pliku lub dysku')} · {offline[current.id]}
          </div>
        )}
        {status.uncertain.map((id) => (
          <div key={id} className="session-warning" role="alert">
            {games.find((g) => g.id === id)?.name} ·{' '}
            {tr('Nie można potwierdzić działania gry. Ponawiam sprawdzanie procesów.')}
          </div>
        ))}
        {status.pending.map((item) => (
          <div className="session-warning" role="alert" key={item.id}>
            {games.find((g) => g.id === item.id)?.name} · {item.seconds} s ·{' '}
            {item.volatile ? tr('Czas gry jest tylko w pamięci.') : tr('Oczekuje na zapis czasu gry.')}
            <button
              onClick={() =>
                api?.tools
                  .retry(item.id)
                  .then(() => refresh())
                  .catch((e) => setError(localizeError(e)))
              }
            >
              {tr('Ponów zapis')}
            </button>
          </div>
        ))}
        <div className="topbar">
          <button
            aria-label={tr('Wstecz')}
            title={tr('Wstecz')}
            disabled={!historyCount}
            onClick={() => navigate(back)}
          >
            ‹
          </button>
          <button
            aria-label={tr('Dalej')}
            title={tr('Dalej')}
            disabled={!forwardCount}
            onClick={() => navigate(forward)}
          >
            ›
          </button>
          <nav
            className="breadcrumbs"
            aria-label={language === 'en' ? 'Breadcrumb' : tr('Ścieżka nawigacji')}
          >
            <button
              type="button"
              className="breadcrumb-link"
              onClick={() => navigate(() => library())}
              aria-current={
                !settingsOpen && !selected && !showStats && !steamId && activeView.page === 'all'
                  ? 'page'
                  : undefined
              }
            >
              {t('library')}
            </button>
            {settingsOpen ? (
              <>
                <span className="breadcrumb-separator" aria-hidden="true">
                  /
                </span>
                <span className="breadcrumb-current" aria-current="page">
                  {t('settings')}
                </span>
              </>
            ) : steamItem ? (
              <>
                <span className="breadcrumb-separator" aria-hidden>
                  /
                </span>
                {activeView.page !== 'all' && (
                  <>
                    <button className="breadcrumb-link" onClick={() => library(activeView.page)}>
                      {catalog.pageName}
                    </button>
                    <span className="breadcrumb-separator" aria-hidden>
                      /
                    </span>
                  </>
                )}
                {steamTab !== 'overview' && (
                  <>
                    <button
                      className="breadcrumb-link breadcrumb-game"
                      onClick={() => changeSteamTab('overview')}
                    >
                      {steamItem.name}
                    </button>
                    <span className="breadcrumb-separator" aria-hidden>
                      /
                    </span>
                  </>
                )}
                <span className="breadcrumb-current" aria-current="page">
                  {steamTab === 'overview' ? steamItem.name : steamTabName(steamTab)}
                </span>
              </>
            ) : selected ? (
              <>
                <span className="breadcrumb-separator" aria-hidden="true">
                  /
                </span>
                {editing || detailTab !== 'overview' ? (
                  <button
                    type="button"
                    className="breadcrumb-link breadcrumb-game"
                    onClick={() =>
                      navigate(() => {
                        remember();
                        setSelected(current);
                        setEditing(false);
                        setDetailTab('overview');
                      })
                    }
                  >
                    {selected.name}
                  </button>
                ) : (
                  <span className="breadcrumb-current breadcrumb-game" aria-current="page">
                    {selected.name}
                  </span>
                )}
                {(editing || detailTab !== 'overview') && (
                  <>
                    <span className="breadcrumb-separator" aria-hidden="true">
                      /
                    </span>
                    <span className="breadcrumb-current" aria-current="page">
                      {editing
                        ? t('settings')
                        : detailTab === 'mods'
                          ? tr('Mody')
                          : detailTab === 'stats'
                            ? tr('Statystyki')
                            : detailTab === 'updates'
                              ? tr('Aktualizacje')
                              : detailTab === 'completion'
                                ? tr('Czas ukończenia')
                                : detailTab === 'saves'
                                  ? tr('Zapisy')
                                  : detailTab === 'diagnostics'
                                    ? tr('Diagnostyka')
                                    : 'ReShade'}
                    </span>
                  </>
                )}
              </>
            ) : showStats ? (
              <>
                <span className="breadcrumb-separator" aria-hidden="true">
                  /
                </span>
                <span aria-current="page">{tr('Statystyki')}</span>
              </>
            ) : activeView.page !== 'all' ? (
              <>
                <span className="breadcrumb-separator" aria-hidden="true">
                  /
                </span>
                <span className="breadcrumb-current" aria-current="page">
                  {catalog.pageName}
                </span>
              </>
            ) : null}
          </nav>
          <div className="top-spacer" />
          <div className="device-actions">
            {api?.sharing && <StreamReceivers receivers={sharing.receivers} />}
            {api?.retroid && (
              <RetroidPresence api={api.retroid} connection={retroidConnection} language={language} />
            )}
          </div>
        </div>
        {savedGameId && refreshFailure && (
          <div className="error global-error" role="alert">
            {tr('Gra zapisana. Nie udało się odświeżyć biblioteki.')} {refreshFailure}{' '}
            <button className="secondary" onClick={() => showSavedGame(savedGameId)}>
              {tr('Odśwież bibliotekę')}
            </button>
          </div>
        )}
        {!api && <p className="error">{tr('Uruchom aplikację w Electronie, aby korzystać z biblioteki.')}</p>}
        {error && (
          <p className="error global-error" role="alert">
            {error}
          </p>
        )}
        {api && root && !prefs.configured && !settingsOpen && (
          <Integrations
            artStatus={artStatus}
            api={api.privacy}
            value={prefs}
            change={(prefs) => {
              setPrefs(prefs);
              catalog.refreshFacts();
              void catalog.steam.scan();
            }}
            clear={() => {
              clearArt();
              catalogArt.clear();
              coverUpdates.clear();
              catalog.refreshFacts();
              void catalog.steam.scan();
            }}
          />
        )}
        {settingsOpen ? (
          <div className="settings-view">
            <div className="content-heading">
              <div className="eyebrow">WINERIFT</div>
              <h1>{t('settings')}</h1>
              <p>{t('settingsIntro')}</p>
            </div>
            {api && root && (
              <Integrations
                artStatus={artStatus}
                api={api.privacy}
                value={prefs}
                change={(prefs) => {
                  setPrefs(prefs);
                  catalog.refreshFacts();
                  void catalog.steam.scan();
                }}
                clear={() => {
                  clearArt();
                  catalogArt.clear();
                  coverUpdates.clear();
                  catalog.refreshFacts();
                  void catalog.steam.scan();
                }}
              />
            )}
            <SteamAccount catalog={catalog} settings />
            <StoreAccount catalog={catalog} store="gog" settings />
            <StoreAccount catalog={catalog} store="epic" settings />
            {api?.tools && (
              <DesktopPanel
                api={api.tools}
                version={status.version}
                lastCheck={status.lastCheck}
                tray={status.tray}
                setTray={setTray}
                automatic={status.automatic}
                setAutomatic={setAutomatic}
                setOffer={setOffer}
              />
            )}
            <Appearance
              {...{ theme, setTheme, language }}
              setLanguage={(value) => {
                localStorage.setItem('wine-library-language', value);
                setLanguage(value);
              }}
            />
            {api && (
              <RuntimeManager
                api={api.runtimes}
                onRoot={() =>
                  api.privacy
                    .get()
                    .then((value) => setRoot(value.root))
                    .catch((e) => setError(localizeError(e)))
                }
              />
            )}
            {api && (
              <>
                <StoragePanel
                  api={api.storage}
                  onChange={async (restore) => {
                    if (restore) {
                      await refresh();
                      setError('');
                      setSelected(null);
                      setEditing(false);
                      history.current = [];
                      forwardHistory.current = [];
                      setHistoryCount(0);
                      setForwardCount(0);
                    }
                    setStorageRevision((n) => n + 1);
                  }}
                />
                <SaveBackups key={storageRevision} api={api.saves} games={games} />
              </>
            )}
          </div>
        ) : showStats ? (
          <div className="library-view">
            <PlayStats
              games={catalog.entries.map(statisticsGame)}
              steamSeconds={reportedBySteam(catalog.entries)}
              steamRanking={rankedBySteam(catalog.entries)}
              language={language}
              onGame={(id) => {
                const entry = catalog.byId.get(id);
                if (entry?.remote) {
                  chooseEntry(entry);
                } else if (entry?.steam) {
                  chooseEntry(entry);
                  setDetailTab('stats');
                } else if (entry?.game) {
                  pick(entry.game);
                  setDetailTab('stats');
                }
              }}
            />
          </div>
        ) : steamItem?.steam && api ? (
          <SteamDetail
            key={steamItem.id}
            sharing={sharing}
            api={api}
            catalog={catalog}
            entry={steamItem}
            prefs={prefs}
            tab={steamTab}
            change={changeSteamTab}
            onError={setError}
            collect={() => setCollection({ entryId: steamItem.id })}
          />
        ) : !selected ? (
          <LibraryGrid
            restoreRef={restoreEntry}
            catalog={catalog}
            language={language}
            artwork={artwork}
            localCovers={localCovers}
            images={prefs.images}
            cache={prefs.cache}
            pick={chooseEntry}
            play={playEntry}
            addGame={() =>
              navigate(() => {
                void addGame();
              })
            }
          />
        ) : editing ? (
          <GameEditor
            {...{
              selected,
              current,
              setSelected,
              api,
              profile,
              dirty,
              saving,
              save,
              runtimeError,
              runtimes,
              setCheckRevision,
              profiles,
              setProfiles,
              prefs,
              chooseSteam,
              steamMessage,
              setError,
            }}
            profileError={profileStore.error}
          />
        ) : (
          <div className={selected.store ? 'game-view catalog-detail' : 'game-view'}>
            {selected.store ? (
              <StoreHero
                name={selected.name}
                product={catalog.byId.get(selected.id)?.product || selected.store}
                state={catalog.byId.get(selected.id)?.state ?? 'installed'}
                runtime={selected.runtimeKind === 'proton' ? 'Proton' : 'Wine'}
                isolated={!!selected.firejail?.enabled}
              />
            ) : (
              <div
                className="hero"
                style={
                  artwork(selected, 'heroImage')
                    ? {
                        backgroundImage: `linear-gradient(90deg,rgba(13,20,30,.97),rgba(13,20,30,.35)),linear-gradient(0deg,#101820,transparent 65%),url("${artwork(selected, 'heroImage')}")`,
                      }
                    : undefined
                }
              >
                <div className="hero-content">
                  <div className="eyebrow">{tr('TWOJA BIBLIOTEKA')}</div>
                  <h1 title={selected.name}>{selected.name}</h1>
                  <p>
                    {selected.launchScript
                      ? profile?.runtime === 'proton'
                        ? 'Proton'
                        : profile?.runtime === 'wine'
                          ? 'Wine'
                          : tr('Środowisko nieustalone')
                      : selected.executable
                        ? selected.runtimeKind === 'proton'
                          ? 'Proton'
                          : 'Wine'
                        : tr('Środowisko nieustalone')}{' '}
                    <span>•</span>{' '}
                    {selected.launchScript
                      ? tr('Własny skrypt')
                      : selected.firejail?.enabled
                        ? 'Firejail'
                        : tr('Gra lokalna')}
                  </p>
                </div>
              </div>
            )}
            <div className="game-toolbar">
              {launching[selected.id] === 'running' ||
              launching[selected.id] === 'timerStopped' ||
              launching[selected.id] === 'stopping' ? (
                <button
                  className="force-stop"
                  disabled={launching[selected.id] === 'stopping'}
                  onClick={() => forceStop(selected.id)}
                >
                  {launching[selected.id] === 'stopping' ? tr('Zatrzymywanie…') : tr('Wymuś zatrzymanie')}
                </button>
              ) : (
                <PlayButton
                  disabled={!!offline[selected.id] || !!launching[selected.id]}
                  starting={launching[selected.id] === 'starting'}
                  onClick={() => launch(selected)}
                >
                  {supportsMods && modCount > 0 && (
                    <small>
                      {tr('Mody')} {modCount}
                    </small>
                  )}
                </PlayButton>
              )}
              <div className="stat">
                <small>{tr('CZAS GRY')}</small>
                <strong>{playDuration(current?.playtimeSeconds ?? 0)}</strong>
                <button
                  className="time-edit"
                  onClick={() => {
                    setTimeMinutes(String(Math.floor((current?.playtimeSeconds ?? 0) / 60)));
                    setTimeEditing(!timeEditing);
                  }}
                >
                  {tr('Zmień')}
                </button>
              </div>
              {launching[selected.id] === 'running' && (
                <button
                  className="icon-button stop-timer"
                  onClick={() =>
                    api &&
                    act(async () => {
                      const id = selected.id;
                      if (await api.stopPlaytime(id))
                        setLaunching((prev) =>
                          prev[id] === 'running' ? { ...prev, [id]: 'timerStopped' } : prev
                        );
                    })
                  }
                >
                  {tr('Zakończ pomiar')}
                </button>
              )}
              <div className="game-actions">
                {api?.sharing && current && (current.executable || current.launchScript) && (
                  <ShareButton game={current} sharing={sharing} language={language} />
                )}
                {api?.retroid && current && retroidMode(current) && (
                  <RetroidButton
                    game={current}
                    language={language}
                    running={!!launching[current.id]}
                    onOpen={() => setRetroidDialog({ game: current, copy: false })}
                  />
                )}
                <button
                  className="collection-button secondary"
                  aria-label={tr('Kolekcje')}
                  onClick={() => setCollection({ entryId: selected.id })}
                  title={tr('Dodaj do kolekcji')}
                >
                  <FolderPlus size={16} />
                  <span>{tr('Kolekcje')}</span>
                </button>
                <button
                  className="favorite-button"
                  title={selected.favorite ? tr('W ulubionych') : tr('Dodaj do ulubionych')}
                  aria-label={selected.favorite ? tr('W ulubionych') : tr('Dodaj do ulubionych')}
                  disabled={favoriteBusy}
                  aria-pressed={!!selected.favorite}
                  onClick={() => toggleFavorite(selected)}
                >
                  <Star size={16} fill={selected.favorite ? 'currentColor' : 'none'} aria-hidden="true" />
                  <span>{selected.favorite ? tr('W ulubionych') : tr('Dodaj do ulubionych')}</span>
                </button>
                <button
                  className="icon-button"
                  onClick={openEdit}
                  aria-label={tr('Ustawienia')}
                  title={tr('Ustawienia')}
                >
                  <Settings size={16} aria-hidden="true" />
                  <span>{tr('Ustawienia')}</span>
                </button>
                <button
                  className="remove-game"
                  title={tr('Usuń grę')}
                  aria-label={tr('Usuń grę')}
                  aria-haspopup="dialog"
                  disabled={!!launching[selected.id]}
                  onClick={() => setDeleting(current ?? selected)}
                >
                  <Trash2 size={16} aria-hidden="true" />
                  <span>{tr('Usuń grę')}</span>
                </button>
              </div>
            </div>
            {timeEditing && (
              <div className="time-form">
                <label>
                  {tr('Czas gry w minutach')}{' '}
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={timeMinutes}
                    onChange={(e) => setTimeMinutes(e.target.value)}
                  />
                </label>
                <button className="secondary" onClick={() => saveTime(selected)}>
                  {tr('Zapisz czas')}
                </button>
                <button className="secondary" onClick={() => setTimeEditing(false)}>
                  {tr('Anuluj')}
                </button>
              </div>
            )}
            <div className="game-navigation">
              {api && current?.wizardManaged && !current.launchScript && (
                <LaunchCheck
                  onlyErrors={!!current.store && detailTab !== 'diagnostics'}
                  key={current.id}
                  revision={checkRevision}
                  id={current.id}
                  inspect={api.inspectLaunch}
                  running={!!launching[current.id]}
                  repair={() => repairExecutable(current.id)}
                  onRecheck={() => setCheckRevision((n) => n + 1)}
                />
              )}
              {api && current?.wizardManaged && !current.launchScript && !!current.dependencies?.length && (
                <div className="launch-dependencies">
                  <ProfileRequirements
                    id={current.id}
                    selected={current.dependencies}
                    inspect={api.checkDependencies}
                    revision={checkRevision}
                  />
                </div>
              )}
              <div className="detail-tabs" role="tablist" aria-label={tr('Sekcje gry')}>
                {(
                  [
                    ['overview', tr('Przegląd')],
                    ['stats', tr('Statystyki')],
                    ['updates', tr('Aktualizacje')],
                    ['completion', tr('Czas ukończenia')],
                    ['reshade', 'ReShade'],
                    ['mods', tr('Mody')],
                    ['saves', tr('Zapisy')],
                    ['diagnostics', tr('Diagnostyka')],
                  ] as const
                )
                  .filter(([id]) => id !== 'mods' || supportsMods)
                  .map(([id, label]) => (
                    <button
                      key={id}
                      role="tab"
                      aria-selected={detailTab === id}
                      className={detailTab === id ? 'active' : ''}
                      onClick={() => {
                        if (detailTab !== id) {
                          remember();
                          setDetailTab(id);
                        }
                      }}
                    >
                      {label}
                    </button>
                  ))}
              </div>
            </div>
            <div className="detail-layout">
              <div className="detail-main">
                {detailTab === 'overview' && (
                  <>
                    {diagnosis}
                    <div className="content-heading">
                      <div>
                        <div className="eyebrow">{tr('BIBLIOTEKA')}</div>
                        <h2>{tr('Twoja gra')}</h2>
                      </div>
                    </div>
                    <div className="overview-cards">
                      <button
                        className="overview-card"
                        onClick={() => {
                          remember();
                          setDetailTab('updates');
                        }}
                      >
                        <span className="overview-icon">◷</span>
                        {current?.store ? (
                          <StoreVersion product={current.store} catalog={catalog} />
                        ) : (
                          <>
                            <small>{tr('WERSJA GRY')}</small>
                            <strong>{current?.installedVersion || tr('Nie ustalono')}</strong>
                          </>
                        )}
                        <span>{tr('Aktualizacje i wersja')}　↗</span>
                      </button>
                      <CompletionCard
                        match={current?.hltb}
                        lookup={{
                          loading: prefs.hltb && hltbLoading === selected.id,
                          items: prefs.hltb && hltbUnavailable === selected.id ? [] : undefined,
                        }}
                        onClick={() => {
                          remember();
                          setDetailTab('completion');
                        }}
                      />
                      <button
                        className="overview-card"
                        onClick={() => {
                          remember();
                          setDetailTab('reshade');
                        }}
                      >
                        <span className="overview-icon">✧</span>
                        <small>{tr('EFEKTY GRAFICZNE')}</small>
                        <strong>ReShade</strong>
                        {api && (
                          <ReShadeStatusBadge
                            gameId={selected.id}
                            executable={selected.executable}
                            hasLaunchScript={!!selected.launchScript}
                            inspect={api.reshade.inspect}
                            getScriptProfile={api.getScriptProfile}
                          />
                        )}
                        <span>{tr('Presety i ustawienia')}　↗</span>
                      </button>
                    </div>
                    <div className="overview-about">
                      <div>
                        <small>{tr('SPOSÓB URUCHAMIANIA')}</small>
                        <p>
                          {selected.launchScript
                            ? tr('Własny skrypt')
                            : selected.executable
                              ? selected.runtimeKind === 'proton'
                                ? 'Proton'
                                : 'Wine'
                              : tr('Nie skonfigurowano')}
                        </p>
                      </div>
                      <div>
                        <small>{tr('ŹRÓDŁO DANYCH')}</small>
                        <p>
                          {current?.store
                            ? titles[current.store.store]
                            : current?.steam
                              ? 'Steam · SteamDB'
                              : tr('Gra lokalna')}
                        </p>
                      </div>
                    </div>
                    {api?.storage && (
                      <GameDiskUsage
                        key={selected.id}
                        read={api.storage.game}
                        id={selected.id}
                        language={language}
                      />
                    )}
                  </>
                )}
                {detailTab === 'mods' && api && supportsMods && (
                  <GameMods
                    key={selected.id}
                    api={api.mods}
                    id={selected.id}
                    running={!!launching[selected.id]}
                    changed={() => setModRevision((n) => n + 1)}
                    backup={() => api.saves.change(selected.id, 'backup')}
                    offline={!!offline[selected.id]}
                    vanilla={() => launch(selected, true)}
                  />
                )}
                {detailTab === 'stats' && (
                  <PlayStats key={selected.id} games={[current ?? selected]} language={language} />
                )}
                {detailTab === 'saves' && api && (
                  <SaveBackups key={selected.id} gameId={selected.id} api={api.saves} />
                )}
                {detailTab === 'updates' && (
                  <>
                    <div className="content-heading">
                      <div>
                        <div className="eyebrow">{tr('POSTĘPY I ZMIANY')}</div>
                        <h2>{tr('Aktualizacje')}</h2>
                      </div>
                    </div>
                    {current?.store ? (
                      <StoreControls catalog={catalog} product={current.store} />
                    ) : (
                      <GameUpdates
                        enabled={prefs.news}
                        cache={prefs.cache}
                        key={selected.id + '-' + current?.steam?.appId}
                        gameId={selected.id}
                        source={current?.versionSource}
                        versionDate={current?.versionDate}
                        checkLocal={() => checkLocalVersion(selected.id, true)}
                        appId={current?.steam?.appId}
                        version={current?.installedVersion}
                        onSave={(value) => saveVersion(selected.id, value)}
                        getNews={(id) => api!.getSteamNews(id)}
                        openLink={(url) => api!.openExternalLink(url)}
                      />
                    )}
                  </>
                )}
                {detailTab === 'completion' && (
                  <HowLongToBeat
                    enabled={prefs.hltb}
                    key={`hltb-${prefs.hltb}-${selected.id}`}
                    gameId={selected.id}
                    gameName={selected.name}
                    match={current?.hltb}
                    search={(q) => api!.searchHltb(q)}
                    choose={(match) => saveHltb(selected.id, match)}
                    open={(url) => api!.openExternalLink(url)}
                  />
                )}
                {detailTab === 'reshade' && (
                  <ReshadeSettings
                    key={selected.id}
                    game={selected}
                    api={api!.reshade}
                    getScriptProfile={api!.getScriptProfile}
                    openEdit={openEdit}
                  />
                )}
                {detailTab === 'diagnostics' && (
                  <section className="diagnostics">
                    <div className="content-heading">
                      <div className="eyebrow">{tr('ROZWIĄZYWANIE PROBLEMÓW')}</div>
                      <h2>{tr('Diagnostyka')}</h2>
                      <p>{tr('Sprawdź konfigurację i ostatnie uruchomienie.')}</p>
                    </div>
                    {diagnosis}
                    <div className="diagnostics-card">
                      <div className="diagnostics-card-heading">
                        <span className="diagnostics-icon" aria-hidden="true">
                          ⌁
                        </span>
                        <div>
                          <h3>{tr('Ścieżka uruchamiania')}</h3>
                          <p>{tr('Plik używany do uruchomienia gry')}</p>
                        </div>
                      </div>
                      <div className="diagnostics-path">
                        {selected.launchScript || selected.executable || tr('Brak ścieżki uruchamiania')}
                      </div>
                    </div>
                    <div className="diagnostics-card">
                      <div className="diagnostics-card-heading">
                        <span className="diagnostics-icon" aria-hidden="true">
                          ⚙
                        </span>
                        <div>
                          <h3>{tr('Profil skryptu')}</h3>
                          <p>{tr('Odczytaj ustawienia bez uruchamiania skryptu.')}</p>
                        </div>
                      </div>
                      {selected.launchScript ? (
                        <button
                          className="diagnostics-button"
                          onClick={() =>
                            api && act(async () => setProfile(await api.getScriptProfile(selected.id)))
                          }
                        >
                          {tr('Pokaż ustawienia skryptu')} <span aria-hidden="true">→</span>
                        </button>
                      ) : (
                        <p className="diagnostics-empty">{tr('Ta gra nie używa osobnego skryptu.')}</p>
                      )}
                      {profile && <ScriptProfilePreview profile={profile} />}
                    </div>
                    <div className="diagnostics-card">
                      <div className="diagnostics-card-heading">
                        <span className="diagnostics-icon" aria-hidden="true">
                          ≡
                        </span>
                        <div>
                          <h3>{tr('Log uruchamiania')}</h3>
                          <p>{tr('Sprawdź informacje z ostatniego uruchomienia gry.')}</p>
                        </div>
                      </div>
                      <button
                        className="diagnostics-button"
                        disabled={logBusy}
                        onClick={() => showLogs(selected)}
                      >
                        {logBusy ? 'Odczytywanie…' : tr('Pokaż log')} <span aria-hidden="true">→</span>
                      </button>
                      {logs && (
                        <div className="logs">
                          {logs.length ? (
                            logs.map((log, index) => (
                              <div className="diagnostics-log" key={index}>
                                <h3>{log.source}</h3>
                                <pre>{log.text}</pre>
                              </div>
                            ))
                          ) : (
                            <p className="diagnostics-empty">
                              {tr('Brak dostępnych danych logu dla tej gry.')}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                    <p className="diagnostics-note">
                      {tr(
                        'Czas gry opiera się na obserwacji grupy procesów; niektóre gry mogą wymagać ręcznej korekty.'
                      )}
                    </p>
                  </section>
                )}
              </div>
              <div className="detail-side">
                <div className="side-card">
                  <h2>{tr('O GRZE')}</h2>
                  <div className="side-fact">
                    <span>{t('library')}</span>
                    <strong>{current?.store ? titles[current.store.store] : tr('Lokalna')}</strong>
                  </div>
                  <div className="side-fact">
                    <span>{tr('Uruchamianie')}</span>
                    <strong>
                      {selected.launchScript
                        ? tr('Skrypt')
                        : selected.runtimeKind === 'proton'
                          ? 'Proton'
                          : 'Wine'}
                    </strong>
                  </div>
                  {current?.steam && (
                    <div className="side-fact">
                      <span>Steam AppID</span>
                      <strong>{current.steam.appId}</strong>
                    </div>
                  )}
                </div>
                <h2>{tr('ODNOŚNIKI I ZARZĄDZANIE')}</h2>
                {current?.store ? (
                  <button className="side-link" onClick={() => library(current.store!.store)}>
                    {titles[current.store.store]} <span>›</span>
                  </button>
                ) : current?.steam ? (
                  <>
                    <button
                      className="side-link"
                      onClick={() => api && act(() => api.openExternalLink(current.steam!.steamUrl))}
                    >
                      {tr('Strona Steam')} <span>↗</span>
                    </button>
                    <button
                      className="side-link"
                      onClick={() => api && act(() => api.openExternalLink(current.steam!.steamDbUrl))}
                    >
                      SteamDB <span>↗</span>
                    </button>
                  </>
                ) : (
                  <button className="side-link" onClick={openEdit}>
                    {tr('Połącz z grą Steam')} <span>›</span>
                  </button>
                )}
                <button className="side-link" onClick={openEdit}>
                  {tr('Konfiguracja gry')} <span>›</span>
                </button>
              </div>
            </div>
          </div>
        )}
        {wizardOpen && api && root && (
          <AddGameWizard
            defaultRoot={root}
            onListInstallations={api.listInstallations}
            onDiscardInstallation={api.discardInstallation}
            onOpenInstallLog={api.openInstallLog}
            runtimeOptions={runtimes.map((item) => ({
              id: item.path,
              name: item.label + (item.path === '/usr/local/bin/wine' ? ' ' + tr('(domyślne)') : ''),
              kind: item.kind,
              supported: true,
            }))}
            onClose={() => setWizardOpen(false)}
            onChooseExecutable={async () => (await api.chooseExecutable()) ?? undefined}
            onChooseDirectory={async () => (await api.chooseWizardDirectory()) ?? undefined}
            onStopInstaller={() => api.stopInstaller()}
            onShowInstaller={() => api.showInstaller()}
            onInstall={async (config, report, reportWindow) => {
              let installing = false;
              let windowState: InstallerWindowState = 'waiting';
              let closing = false;
              report(
                'prefix',
                'running',
                config.runtimeKind === 'proton'
                  ? tr('Przygotowywanie środowiska Proton…')
                  : tr('Przygotowywanie prefixu Wine…')
              );
              const off = api.onInstallerStage((stage) => {
                if (typeof stage === 'object') {
                  if ('window' in stage) {
                    windowState = stage.window;
                    if (!closing) reportWindow(windowState);
                    return;
                  }
                  closing = stage.helpers;
                  reportWindow(closing ? 'closing' : windowState);
                  const message = stage.helpers
                    ? tr('Oczekiwanie na zamknięcie usług Wine')
                    : tr('Aktywne procesy instalatora');
                  report('install', 'running', message + ' — ' + stage.processes);
                  return;
                }
                installing = true;
                report('prefix', 'done');
                report('firejail', 'done', config.network ? tr('Sieć włączona.') : tr('Sieć wyłączona.'));
                report(
                  'install',
                  'running',
                  tr('Instalator jest uruchomiony. Dokończ instalację w jego oknie.')
                );
              });
              try {
                const result = await api.prepareInstallerGame(config);
                if (result.interrupted) report('install', 'skipped');
                else report('install', 'done', tr('Proces instalatora zakończony. Wskaż plik EXE gry.'));
                return result;
              } catch (e) {
                report(installing ? 'install' : 'prefix', 'error', localizeError(e));
                throw e;
              } finally {
                off();
              }
            }}
            onFinishInstall={async (context, executable, report) => {
              report('configure', 'running', tr('Zapisywanie gry w bibliotece…'));
              let result;
              try {
                result = await api.finishInstallerGame({ contextId: context.contextId, executable });
              } catch (e) {
                report('configure', 'error', localizeError(e));
                throw e;
              }
              report('configure', 'done');
              await showSavedGame(result.gameId);
              return { completed: true };
            }}
            onCreate={async (config, report) => {
              const preparing =
                config.runtimeKind === 'proton'
                  ? tr('Przygotowywanie środowiska Proton…')
                  : tr('Przygotowywanie prefixu Wine w Firejail…');
              report('prefix', 'running', tr('Sprawdzanie plików gry…'));
              const off = api.onInstallerStage((stage) => {
                if (typeof stage === 'number')
                  report('prefix', 'running', tr('Kopiowanie gry') + ' ' + stage + '%');
                if (stage === 'prefix') report('prefix', 'running', preparing);
              });
              let result;
              try {
                result = await api.prepareExistingGame(config);
              } catch (e) {
                report('prefix', 'error', localizeError(e));
                throw e;
              } finally {
                off();
              }
              report('prefix', 'done');
              report('firejail', 'done', config.network ? tr('Sieć włączona.') : tr('Sieć wyłączona.'));
              if (result.copied) report('install', 'done', tr('Utworzono osobną kopię gry.'));
              else report('install', 'skipped', tr('Pliki istniejącej gry pozostają na miejscu.'));
              await showSavedGame(result.gameId);
              return { completed: true };
            }}
          />
        )}
        {deleting && (
          <DeleteGameDialog
            key={deleting.id}
            game={deleting}
            onClose={() => setDeleting(null)}
            onDelete={async (request) => {
              if (!api) throw new Error(tr('Aplikacja jest niedostępna.'));
              const result = await api.deleteGame(request);
              if (result.cancelled) return;
              if (result.removed) {
                setDeleting(null);
                if (request.id === selected?.id) {
                  setEditing(false);
                  setSelected(null);
                }
                await refresh().catch((e) => setError(localizeError(e)));
              }
            }}
          />
        )}
      </section>
    </main>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
