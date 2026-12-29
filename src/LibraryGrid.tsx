import { PlayIcon } from './PlayButton';
import { StoreSize, StoreOverlay } from './catalog/StoreSize';
import { compactSteamSize, steamSizeLabel } from './catalog/SteamSize';
import { useWindowVisible } from './useWindowVisible';
import { StoreAccount, StoreArt } from './catalog/StoreViews';
import { useEffect, useRef } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpCircle,
  Check,
  Clock3,
  Gamepad2,
  HardDrive,
  LayoutGrid,
  List,
  Play,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Shield,
  ShoppingBag,
  X,
} from 'lucide-react';
import { measuredSeconds } from './catalog/steamTime';
import { playDuration } from './playStatsData';
import { GameBadges } from './StreamSharing';
import { tr, libraryCount, type Language } from './i18n';
import { LibrarySortMenu } from './LibrarySortMenu';
import { GameHover, PreviewTarget } from './components/GameHover';
import { formatDiskSize } from './StoragePanel';
import { duration } from './librarySort';
import type { useArtwork } from './useArtwork';
import type { Catalog } from './catalog/useCatalog';
import type { Entry, Quick } from './catalog/types';
import { ActiveFilters, FilterPanel } from './catalog/Filters';
import { SteamIcon, SteamArt, SteamAccount, steamPrimary } from './catalog/Steam';
import { SteamDownloads, TransferSummary } from './catalog/SteamTransfer';
import { VirtualEntries } from './catalog/VirtualEntries';
import type { RestoreEntry } from './catalog/entryNavigation';
type Props = Pick<ReturnType<typeof useArtwork>, 'artwork' | 'localCovers'> & {
  restoreRef: React.RefObject<RestoreEntry | null>;
  catalog: Catalog;
  language: Language;
  images: boolean;
  cache: boolean;
  addGame: () => void;
  pick: (entry: Entry) => void;
  play: (entry: Entry) => void;
};

function StateBadge({ entry: g, list }: { entry: Entry; list?: boolean }) {
  const text = g.playing
    ? tr('Uruchomiono')
    : g.steam?.transfer?.paused
      ? tr('Wstrzymano')
      : g.state === 'unavailable'
        ? tr('Niedostępna')
        : g.state === 'installing'
          ? tr('Instalowanie')
          : g.state === 'updating'
            ? tr('Aktualizowanie')
            : g.state === 'update'
              ? tr('Aktualizacja')
              : g.state === 'available'
                ? tr('Do instalacji')
                : list
                  ? tr('Zainstalowana')
                  : '';
  if (!text) return null;
  const Icon = g.playing
    ? Play
    : g.state === 'unavailable'
      ? AlertTriangle
      : g.state === 'update'
        ? ArrowUpCircle
        : g.state === 'installed'
          ? Check
          : ArrowDownToLine;
  return (
    <span
      className={'cat-state ' + (g.playing ? 'playing' : g.state)}
      title={!g.playing && g.state === 'update' ? g.versionChange : undefined}
    >
      <Icon size={12} />
      {text}
    </span>
  );
}
export function LibraryGrid({
  restoreRef,
  catalog,
  language,
  addGame,
  pick,
  play,
  artwork,
  localCovers,
  images,
  cache,
}: Props) {
  const { rows, counts, total, view, change, steam, pageName } = catalog;
  const { mode, page, quick, sort } = view;
  const updatesView = quick === 'updates';
  const windowVisible = useWindowVisible();
  const activePreview = useRef<((active: boolean) => void) | null>(null);
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const focus = (e: KeyboardEvent) => {
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === 'f' &&
        !document.querySelector('dialog[open]')
      ) {
        e.preventDefault();
        search.current?.focus();
        search.current?.select();
      }
    };
    window.addEventListener('keydown', focus);
    return () => window.removeEventListener('keydown', focus);
  }, []);
  function render(entry: Entry) {
    const { game: g, steam: app } = entry;
    const changeHint = entry.state === 'update' && !entry.playing && entry.versionChange && (
      <span className="version-change" title={entry.versionChange}>
        <ArrowUpCircle size={13} aria-hidden="true" />
        <span>{entry.versionChange}</span>
      </span>
    );
    const time = entry.playtimeSeconds === undefined ? '—' : duration(entry.playtimeSeconds);
    const bytes = entry.bytes === undefined ? '—' : formatDiskSize(entry.bytes);
    const estimate = compactSteamSize(app?.installSizes, 'disk');
    const estimateLabel = app?.installSizes && steamSizeLabel(app.installSizes);
    const previous = app?.previousInstall;
    const previousLabel =
      previous &&
      [
        tr('Rozmiar poprzedniej instalacji'),
        formatDiskSize(previous.bytes),
        new Date(previous.checked).toLocaleDateString(language === 'pl' ? 'pl-PL' : 'en-GB'),
      ].join(' · ');
    const size = entry.product ? (
      <StoreSize
        active={windowVisible}
        product={entry.product}
        bytes={entry.bytes}
        language={language}
        saved={catalog.stores.estimates[entry.id]}
        lookup={catalog.stores.estimate}
      />
    ) : estimate && app?.installSizes ? (
      <span className="store-size steam-size" title={estimateLabel} aria-label={estimateLabel}>
        <HardDrive size={13} />
        {estimate}
      </span>
    ) : previous ? (
      <span className="store-size" title={previousLabel} aria-label={previousLabel}>
        <HardDrive size={13} />≈ {formatDiskSize(previous.bytes)}
      </span>
    ) : null;
    const download = app?.transfer?.total
      ? formatDiskSize(app.transfer.total)
      : compactSteamSize(app?.installSizes, 'download');
    const meta = g ? artwork(g, 'portraitImage') : undefined;
    const main = app
      ? steamPrimary(app)
      : entry.remote
        ? { Icon: ArrowDownToLine, label: tr('Zainstaluj'), action: 'install', hint: undefined }
        : entry.product && entry.state === 'update'
          ? { Icon: ArrowUpCircle, label: tr('Aktualizuj'), action: 'update', hint: undefined }
          : { Icon: Play, label: tr('Graj'), action: 'play', hint: undefined };
    const transfer =
      app && (updatesView || app.state === 'updating') && !entry.playing ? (
        <TransferSummary game={app} language={language} />
      ) : null;
    const blocked = !!(app
      ? steam.queued !== undefined || !!app.tracking
      : entry.playing || entry.state === 'unavailable');
    const label =
      entry.product && ['installing', 'updating'].includes(entry.state)
        ? tr('Pobieranie')
        : entry.playing
          ? tr('Uruchomiono')
          : entry.state === 'unavailable' && !app
            ? tr('Niedostępna')
            : main.label;
    const action = (
      <button
        key={main.action}
        className={
          'card-primary' +
          (main.action === 'update'
            ? ' steam-update-action'
            : main.action === 'play' && !blocked
              ? ' action-play'
              : '')
        }
        onClick={() => play(entry)}
        disabled={blocked}
        aria-label={label + ' · ' + entry.name}
        title={main.hint}
      >
        {main.action === 'play' ? <PlayIcon size={16} /> : <main.Icon size={15} />}
        {label}
      </button>
    );
    const badges = (
      <GameBadges favorite={entry.favorite} shared={entry.shared} steam={!!entry.steam} language={language} />
    );
    const SourceIcon = app ? SteamIcon : Gamepad2;
    const source = entry.product ? (
      <b className={'store-mark ' + entry.product.store}>{entry.product.store.toUpperCase()}</b>
    ) : (
      <SourceIcon size={mode === 'grid' ? 18 : 16} />
    );
    const photo = entry.product ? (
      <StoreArt product={entry.product} kind={mode === 'grid' ? 'portrait' : 'header'} />
    ) : app ? (
      <SteamArt game={app} kind={mode === 'list' ? 'header' : 'portrait'} images={images} cache={cache} />
    ) : meta ? (
      <img
        className={g && localCovers[g.id]?.logo && !localCovers[g.id]?.poster ? 'local-logo' : undefined}
        src={meta}
        alt=""
      />
    ) : (
      <span className="poster-placeholder">
        <Gamepad2 size={28} />
        <span>{entry.name}</span>
      </span>
    );
    if (mode === 'list')
      return (
        <div
          key={entry.id}
          className={'catalog-line state-' + entry.state}
          data-art={g?.id}
          data-steam={app?.appId}
        >
          <button
            data-entry-id={entry.id}
            onClick={() => pick(entry)}
            className="line-info"
            title={entry.name}
          >
            <span className="line-image">{photo}</span>
            <span className="line-title">
              <b>{entry.name}</b>
              <small>
                {source}
                {transfer || (entry.product ? entry.product.store.toUpperCase() : app ? 'Steam' : 'WineRift')}
              </small>
              {changeHint}
            </span>
            {entry.shared ? (
              <GameBadges favorite={entry.favorite} shared steam={!!app} language={language} small />
            ) : (
              entry.favorite && <span className="line-star">★</span>
            )}
            <span className="line-time">{updatesView ? (download ?? '—') : time}</span>
            <span className="line-size">{size || bytes}</span>
            <span className="line-status">
              <StateBadge entry={entry} list />
            </span>
          </button>
          {action}
        </div>
      );
    const card = (overlay: React.ReactNode) => (
      <>
        <button
          data-entry-id={entry.id}
          data-art={g?.id}
          data-steam={app?.appId}
          className={'card' + (entry.favorite ? ' card-favorite' : '')}
          onClick={() => pick(entry)}
          title={entry.name}
        >
          <span className="poster">
            {badges}
            {photo}
            <span
              className="card-platform"
              title={entry.product ? entry.product.store.toUpperCase() : app ? 'Steam' : 'WineRift'}
              aria-label={entry.product ? entry.product.store.toUpperCase() : app ? 'Steam' : 'WineRift'}
            >
              {source}
            </span>
            <StateBadge entry={entry} />
            {overlay}
          </span>
          <strong>{entry.name}</strong>
          <small className="sort-detail">
            {size}
            {transfer ||
              (sort === 'disk' ? (
                !size && bytes
              ) : page === 'recent' || sort === 'recent' ? (
                entry.lastPlayed ? (
                  new Date(entry.lastPlayed).toLocaleDateString(language === 'pl' ? 'pl-PL' : 'en-GB')
                ) : (
                  '—'
                )
              ) : entry.state === 'unavailable' ? (
                tr('Niedostępna')
              ) : entry.playtimeSeconds !== undefined ? (
                <>
                  <Clock3 size={12} />
                  {time}
                </>
              ) : size ? null : entry.bytes !== undefined ? (
                <>
                  <HardDrive size={12} />
                  {bytes}
                </>
              ) : app ? (
                'Steam'
              ) : (
                'WineRift'
              ))}
          </small>
          {changeHint}
        </button>
        {action}
      </>
    );
    return (
      <div key={entry.id} className={'catalog-tile state-' + entry.state}>
        <PreviewTarget owner={activePreview}>
          {(active) =>
            card(
              app ? (
                <span className="game-cover-overlay steam-overlay" aria-hidden={!active}>
                  <span className="game-cover-overlay-row">
                    <span>Steam</span>
                    <strong>{time}</strong>
                  </span>
                  {!!app.playSessions?.length && (
                    <span className="game-cover-overlay-row">
                      <span>WineRift</span>
                      <strong>{playDuration(measuredSeconds(app))}</strong>
                    </span>
                  )}
                  {download && (
                    <span className="game-cover-overlay-row">
                      <span>{tr('Do pobrania')}</span>
                      <strong>{download}</strong>
                    </span>
                  )}
                  {estimate && (
                    <span className="game-cover-overlay-row">
                      <span>{tr('Po instalacji')}</span>
                      <strong>{estimate}</strong>
                    </span>
                  )}
                  {entry.bytes !== undefined && (
                    <span className="game-cover-overlay-row">
                      <span>{download ? tr('Na dysku') : tr('Rozmiar')}</span>
                      <strong>{bytes}</strong>
                    </span>
                  )}
                </span>
              ) : entry.remote && entry.product ? (
                <StoreOverlay
                  active={active}
                  product={entry.product}
                  language={language}
                  saved={catalog.stores.estimates[entry.id]}
                />
              ) : (
                <GameHover game={g} active={active} inspect={catalog.inspectGame} />
              )
            )
          }
        </PreviewTarget>
      </div>
    );
  }
  const filterCount = Object.values(view.filters).flat().length;
  const reset = () => change({ filters: {}, query: '', quick: 'all' });
  const tabs: [Quick, string][] = [
    ['all', tr('Wszystkie')],
    ['installed', tr('Zainstalowane')],
    ['available', tr('Do instalacji')],
  ];
  if (page === 'steam' || counts.updates || updatesView) tabs.push(['updates', tr('Aktualizacje')]);
  const noUpdates =
    updatesView &&
    !view.query &&
    !filterCount &&
    !steam.result.failed &&
    !steam.result.offline.length &&
    steam.result.revision >= 0 &&
    !!total;
  const SourceIcon =
    page === 'steam' ? SteamIcon : page === 'epic' ? Shield : page === 'gog' ? ShoppingBag : null;
  const isHome = page === 'all';
  const source =
    page === 'gog' || page === 'epic' || page === 'steam' || page === 'wine'
      ? catalog.sources[page]
      : undefined;
  return (
    <div
      className={
        'library-view catalog-view' +
        (isHome ? ' home' : ' compact') +
        (updatesView ? ' steam-update-view' : '')
      }
    >
      <div className="library-title">
        <div className="rift-brand">
          <div className="rift-label" lang="en">
            {isHome ? 'Open source' : 'WineRift'}
          </div>
          <h1 className={SourceIcon ? 'source-heading' : undefined}>
            {SourceIcon && <SourceIcon size={44} aria-hidden="true" />}
            {isHome ? (
              <>
                Wine<span>Rift</span>
              </>
            ) : (
              pageName
            )}
          </h1>
          {isHome ? (
            <p className="library-counts">
              <span>
                {tr('Wszystkie')} <b>{catalog.entries.length}</b>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {tr('Zainstalowane')} <b>{catalog.sources.installed}</b>
              </span>
            </p>
          ) : (
            <p>
              {source
                ? tr('Zainstalowane') + ' ' + source.installed + ' / ' + source.total
                : libraryCount(language, total)}
            </p>
          )}
        </div>
        <div className="library-actions">
          {(page === 'steam' || (updatesView && page === 'all')) && steam.available && (
            <SteamDownloads catalog={catalog} />
          )}
          {page !== 'steam' && page !== 'epic' && page !== 'gog' && (
            <button className="cat-button" onClick={addGame}>
              <Plus size={16} />
              {tr('Dodaj grę')}
            </button>
          )}
        </div>
      </div>
      {page === 'steam' && <SteamAccount catalog={catalog} />}
      {(page === 'epic' || page === 'gog') && <StoreAccount key={page} catalog={catalog} store={page} />}
      <div className="library-toolbar">
        <div className="catalog-controls">
          <div className="catalog-search">
            <Search size={16} />
            <input
              type="search"
              ref={search}
              placeholder={tr('Szukaj w bibliotece')}
              aria-label={tr('Szukaj w bibliotece')}
              className="sidebar-search"
              aria-keyshortcuts="Control+f"
              value={view.query}
              onChange={(e) => change({ query: e.target.value })}
              onKeyDown={(e) => {
                if (
                  e.key !== 'ArrowDown' ||
                  e.nativeEvent.isComposing ||
                  e.ctrlKey ||
                  e.metaKey ||
                  e.altKey ||
                  e.shiftKey ||
                  !rows.length
                )
                  return;
                if (restoreRef.current?.({ id: rows[0].id, focus: true })) e.preventDefault();
              }}
            />
            {view.query ? (
              <button className="cat-icon" title={tr('Wyczyść')} onClick={() => change({ query: '' })}>
                <X size={15} />
              </button>
            ) : (
              <kbd>Ctrl F</kbd>
            )}
          </div>
          <button
            className={'cat-button filter-trigger' + (filterCount ? ' selected' : '')}
            onClick={() => catalog.setFiltersOpen(true)}
            aria-label={tr('Filtry')}
            aria-expanded={catalog.filtersOpen}
          >
            <SlidersHorizontal size={16} />
            <span>{tr('Filtry')}</span>
            {filterCount > 0 && <b>{filterCount}</b>}
          </button>
          {page !== 'recent' && <LibrarySortMenu value={sort} onChange={(sort) => change({ sort })} />}
          <div className="view-switch">
            {(
              [
                ['grid', LayoutGrid, tr('Siatka')],
                ['list', List, tr('Lista')],
              ] as const
            ).map(([value, Icon, title]) => (
              <button
                className="cat-icon"
                key={value}
                aria-pressed={mode === value}
                onClick={() => change({ mode: value })}
                aria-label={title}
                title={title}
              >
                <Icon size={17} />
              </button>
            ))}
          </div>
        </div>
        <div className="catalog-tabs">
          {tabs.map(([value, title]) => (
            <button
              key={value}
              data-quick={value}
              aria-pressed={quick === value}
              onClick={() => change({ quick: value })}
            >
              {value === 'updates' && <ArrowUpCircle size={14} aria-hidden="true" />}
              {title}
              <span>{counts[value]}</span>
            </button>
          ))}
          {mode === 'grid' && (
            <label className="catalog-size">
              <span>{tr('Rozmiar')}</span>
              <input
                type="range"
                min="0"
                max="2"
                step="1"
                value={view.size}
                aria-label={tr('Rozmiar okładek')}
                onChange={(e) => change({ size: Number(e.target.value) })}
              />
            </label>
          )}
        </div>
        <ActiveFilters catalog={catalog} />
      </div>
      <div className="library-games">
        {mode === 'list' && rows.length > 0 && (
          <div className="catalog-columns">
            <span>{tr('Gra')}</span>
            <span>{updatesView ? tr('Do pobrania') : tr('Czas gry')}</span>
            <span>{updatesView ? tr('Na dysku') : tr('Rozmiar')}</span>
            <span>{tr('Stan gry')}</span>
            <span />
          </div>
        )}
        {!rows.length && noUpdates ? (
          <div className="catalog-empty updates-empty" role="status">
            <Check size={27} />
            <h2>
              {tr(
                page === 'steam' ? 'Brak oczekujących aktualizacji Steam' : 'Brak oczekujących aktualizacji'
              )}
            </h2>
            <button className="cat-button" onClick={() => change({ quick: 'all' })}>
              {tr('Pokaż wszystkie gry')}
            </button>
          </div>
        ) : (
          !rows.length && (
            <div className="catalog-empty">
              {catalog.inspecting ? <RefreshCw size={27} /> : <Search size={27} />}
              <h2>
                {catalog.inspecting
                  ? tr('Sprawdzanie…')
                  : !total && page === 'favorites'
                    ? tr('Nie masz jeszcze ulubionych gier.')
                    : !total && page === 'steam'
                      ? tr('Nie wykryto gier Steam')
                      : !total && page.startsWith('collection-')
                        ? tr('Ta kolekcja jest pusta')
                        : tr('Brak pasujących gier')}
              </h2>
              {view.query || filterCount > 0 || quick !== 'all' ? (
                <button className="cat-button" onClick={reset}>
                  <X size={14} />
                  {tr('Wyczyść wszystko')}
                </button>
              ) : page.startsWith('collection-') ? (
                <p>{tr('Kliknij grę prawym przyciskiem i wybierz „Dodaj do kolekcji”.')}</p>
              ) : !total && page === 'steam' ? (
                <p>{tr('Sprawdź, czy Steam jest zainstalowany i czy wszystkie dyski są podłączone.')}</p>
              ) : page === 'favorites' ? (
                <p>{tr('Oznacz grę gwiazdką, aby pojawiła się tutaj.')}</p>
              ) : (
                <span>
                  <Check size={13} /> {tr('Biblioteka')}
                </span>
              )}
            </div>
          )
        )}
        <VirtualEntries
          restoreRef={restoreRef}
          rows={rows}
          layout={mode}
          size={view.size}
          actionsVisible={updatesView}
          render={render}
        />
      </div>
      {catalog.filtersOpen && <FilterPanel catalog={catalog} />}
    </div>
  );
}
