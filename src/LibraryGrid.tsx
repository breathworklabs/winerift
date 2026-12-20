import type { Game, API } from './desktop';
import { tr, libraryCount, type Language } from './i18n';
import { LibrarySortMenu } from './LibrarySortMenu';
import { GameHover } from './components/GameHover';
import { formatDiskSize } from './StoragePanel';
import type { LibrarySort } from './librarySort';
import type { useArtwork } from './useArtwork';
type Props = Pick<ReturnType<typeof useArtwork>, 'artwork' | 'localCovers'> & {
  offline: Record<string, string>;
  api?: API;
  games: Game[];
  visibleGames: Game[];
  favoritesOnly: boolean;
  language: Language;
  addGame: () => void;
  pick: (game: Game) => void;
  diskSizes: Record<string, number>;
  sortMode: LibrarySort;
  setSortMode: (mode: LibrarySort) => void;
  launching: Record<string, string>;
  coverUpdates: Record<string, string>;
};
export function LibraryGrid({
  offline,
  api,
  games,
  visibleGames,
  favoritesOnly,
  language,
  addGame,
  pick,
  diskSizes,
  sortMode,
  setSortMode,
  launching,
  coverUpdates,
  artwork,
  localCovers,
}: Props) {
  return (
    <div className="library-view">
      <div className="library-title">
        <div className="rift-brand">
          <div className="rift-label" lang="en">
            Open source
          </div>
          <h1>
            Wine<span>Rift</span>
          </h1>
          <p>{tr('Twoja biblioteka gier Windows na Linuksie')}</p>
        </div>
        <div className="library-actions">
          <p>{libraryCount(language, games.length)}</p>
          <button className="secondary" onClick={addGame}>
            {tr('＋ Dodaj grę')}
          </button>
        </div>
      </div>
      <div className="section-label library-toolbar">
        <div>
          {favoritesOnly ? tr('ULUBIONE GRY') : tr('WSZYSTKIE GRY')} <span>{visibleGames.length}</span>
        </div>
        <LibrarySortMenu
          value={sortMode}
          onChange={(mode) => {
            setSortMode(mode);
            localStorage.setItem('wine-library-sort', mode);
          }}
        />
      </div>
      <div className="library-games">
        {favoritesOnly && !games.some((g) => g.favorite) && (
          <p className="favorites-empty">
            {tr('Nie masz jeszcze ulubionych gier. Otwórz grę i kliknij gwiazdkę, aby ją dodać.')}
          </p>
        )}
        <div className="grid">
          {visibleGames.map((g) => (
            <GameHover
              key={g.id}
              game={g}
              getScriptProfile={api?.getScriptProfile}
              inspect={api?.reshade.inspect}
            >
              {(overlay) => (
                <button
                  data-art={g.id}
                  className={`card ${g.favorite ? 'card-favorite' : ''}`}
                  onClick={() => pick(g)}
                >
                  <div className="poster">
                    {offline[g.id] && (
                      <span title={offline[g.id]} className="missing-path">
                        ⚠ {tr('Niedostępna')}
                      </span>
                    )}
                    {coverUpdates[g.id] && !launching[g.id] && (
                      <span className="cover-update" title={coverUpdates[g.id]}>
                        ↑ {tr('Nowsza wersja')}
                      </span>
                    )}
                    {g.favorite && (
                      <span className="favorite-badge" aria-label={tr('Ulubiona')}>
                        ★
                      </span>
                    )}
                    {artwork(g, 'portraitImage') ? (
                      <img
                        className={
                          localCovers['logo:' + g.id] && !localCovers['poster:' + g.id]
                            ? 'local-logo'
                            : undefined
                        }
                        src={artwork(g, 'portraitImage')}
                        alt=""
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                      />
                    ) : (
                      <div className="poster-placeholder">
                        🎮<span>{g.name}</span>
                      </div>
                    )}
                    {launching[g.id] && <small className="launch-status">● {tr('Uruchomiono')}</small>}
                    {overlay}
                  </div>
                  <strong>{g.name}</strong>
                  {sortMode === 'disk' && (
                    <small className="sort-detail">
                      {Number.isFinite(diskSizes[g.id]) ? formatDiskSize(diskSizes[g.id]) : '—'}
                    </small>
                  )}
                </button>
              )}
            </GameHover>
          ))}
        </div>
      </div>
    </div>
  );
}
