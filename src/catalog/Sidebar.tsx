import { StoreArt } from './StoreViews';
import { useState } from 'react';
import {
  ChartColumn,
  ShoppingBag,
  Shield,
  ChevronDown,
  Clock3,
  Ellipsis,
  Gamepad2,
  Grid3X3,
  Plus,
  Star,
  ArrowDownToLine,
  AlertTriangle,
} from 'lucide-react';
import type { Catalog } from './useCatalog';
import type { Entry, Page } from './types';
import type { CollectionRequest } from './Collections';
import { CollectionIcon } from './Collections';
import { SteamIcon, SteamArt } from './Steam';
import { tr, type Language } from '../i18n';
import { GameBadges } from '../StreamSharing';
import { VirtualEntries } from './VirtualEntries';
import type { useArtwork } from '../useArtwork';
import { gray } from './model';

type SideProps = Pick<ReturnType<typeof useArtwork>, 'artwork' | 'localCovers'> & {
  catalog: Catalog;
  language: Language;
  images: boolean;
  cache: boolean;
  selectedId?: string;
  stats: boolean;
  settings: boolean;
  go: (page: Page) => void;
  showStats: () => void;
  choose: (entry: Entry) => void;
  add: () => void;
  collect: (value: CollectionRequest) => void;
};
export function CatalogSidebar({
  catalog,
  language,
  images,
  cache,
  selectedId,
  stats,
  settings,
  go,
  showStats,
  choose,
  add,
  collect,
  artwork,
  localCovers,
}: SideProps) {
  const { entries, sources, view, rows, shelves, byId, steam } = catalog;
  const [fold, setFold] = useState({ sources: false, collections: false, games: false });
  const group = (key: keyof typeof fold, name: string, onAdd?: () => void) => (
    <div className="sidebar-heading cat-side-heading">
      <button aria-expanded={!fold[key]} onClick={() => setFold({ ...fold, [key]: !fold[key] })}>
        <ChevronDown size={13} />
        {name}
      </button>
      {onAdd && (
        <button
          className="side-add"
          aria-label={key === 'games' ? tr('Dodaj grę') : tr('Nowa kolekcja')}
          title={key === 'games' ? tr('Dodaj grę') : tr('Nowa kolekcja')}
          onClick={onAdd}
        >
          <Plus size={16} />
        </button>
      )}
    </div>
  );
  const item = (
    page: Page,
    title: string,
    Icon: typeof Star | typeof SteamIcon,
    count?: number | typeof sources.wine
  ) => {
    const active = !stats && !settings && view.page === page;
    return (
      <button
        data-page={page}
        className={
          'cat-side-link ' +
          (page === 'all' ? 'nav-all' : page === 'favorites' ? 'nav-favorites' : '') +
          (active ? ' active' : '')
        }
        aria-current={active ? 'page' : undefined}
        onClick={() => go(page)}
      >
        <Icon size={16} />
        {title}
        {typeof count === 'object' ? (
          <span
            className="source-count"
            title={tr('Zainstalowane / wszystkie')}
            aria-label={
              tr('Zainstalowane') + ' ' + count.installed + ', ' + tr('Wszystkie') + ' ' + count.total
            }
          >
            <b>{count.installed}</b> / {count.total}
          </span>
        ) : (
          count !== undefined && <span>{count}</span>
        )}
      </button>
    );
  };
  return (
    <>
      <div className="catalog-nav">
        {item('all', tr('Biblioteka'), Grid3X3, { installed: sources.installed, total: entries.length })}
        {item('favorites', tr('Ulubione'), Star, entries.filter((g) => g.favorite).length)}
        {item('recent', tr('Ostatnio grane'), Clock3)}
        <button
          className={'nav-stats cat-side-link' + (stats ? ' active' : '')}
          aria-current={stats ? 'page' : undefined}
          onClick={showStats}
        >
          <ChartColumn size={16} />
          {tr('Statystyki')}
        </button>
        {catalog.stores.enabled && (
          <button className="cat-side-link" data-downloads onClick={() => catalog.stores.show(true)}>
            <ArrowDownToLine size={16} />
            {tr('Pobieranie')}
            <span>{catalog.stores.jobs.length}</span>
          </button>
        )}
        {group('sources', tr('Źródła'))}
        {!fold.sources && (
          <>
            {item('wine', 'WineRift', Gamepad2, sources.wine)}
            {steam.available && item('steam', 'Steam', SteamIcon, sources.steam)}
            {catalog.stores.enabled && item('gog', 'GOG', ShoppingBag, sources.gog)}
            {catalog.stores.enabled && item('epic', 'Epic Games', Shield, sources.epic)}
          </>
        )}
        {group('collections', tr('Kolekcje'), () => collect({}))}
        {!fold.collections && (
          <div className="sidebar-collections">
            {!shelves.collections.length && (
              <button className="create-collection" onClick={() => collect({})}>
                <Plus size={13} />
                {tr('Nowa kolekcja')}
              </button>
            )}
            {shelves.collections.map((c) => (
              <div className="collection-row" key={c.id}>
                <button
                  title={c.name}
                  className={'cat-side-link' + (!stats && !settings && view.page === c.id ? ' active' : '')}
                  onClick={() => go(c.id as Page)}
                >
                  <CollectionIcon collection={c} />
                  <b>{c.name}</b>
                  <span>{c.ids.filter((id) => byId.has(id)).length}</span>
                </button>
                <button
                  className="edit-collection"
                  aria-label={tr('Edytuj kolekcję') + ' ' + c.name}
                  onClick={() => collect({ editId: c.id })}
                >
                  <Ellipsis size={16} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
      {group('games', tr('Twoje gry'), add)}
      {!fold.games && (
        <VirtualEntries
          rows={rows}
          layout="sidebar"
          render={(entry) => {
            const g = entry.game;
            return (
              <button
                key={entry.id}
                data-entry-id={entry.id}
                data-art={g?.id}
                data-steam={entry.steam?.appId}
                title={entry.name}
                className={
                  'game-row state-' +
                  entry.state +
                  (entry.state === 'unavailable' ? ' unavailable' : '') +
                  (selectedId === entry.id ? ' active' : '') +
                  (entry.favorite ? ' game-row-favorite' : '')
                }
                onClick={() => choose(entry)}
              >
                {entry.product ? (
                  <StoreArt product={entry.product} kind="header" />
                ) : entry.steam ? (
                  <SteamArt game={entry.steam} kind="header" images={images} cache={cache} />
                ) : g && artwork(g, 'headerImage') ? (
                  <img
                    className={localCovers[g.id]?.logo ? 'local-logo' : undefined}
                    src={artwork(g, 'headerImage')}
                    alt=""
                  />
                ) : (
                  <span className="mini-placeholder">
                    <Gamepad2 size={17} />
                  </span>
                )}
                <span className="game-row-name">{entry.name}</span>
                {gray(entry) && <ArrowDownToLine size={12} aria-label={tr('Do instalacji')} />}
                {entry.state === 'unavailable' && <AlertTriangle size={13} aria-label={tr('Niedostępna')} />}
                <GameBadges
                  favorite={entry.favorite}
                  shared={entry.shared}
                  steam={!!entry.steam}
                  language={language}
                  small
                />
              </button>
            );
          }}
        />
      )}
    </>
  );
}
