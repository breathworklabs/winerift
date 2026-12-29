import type { Game, API, LocalArtwork } from './desktop';
import { useEffect, useMemo, useState } from 'react';
import { artworkQueue, libraryArtwork, localArtworkQueue } from './catalog/libraryArtwork';
import type { Preferences } from './Integrations';
import { tr } from './i18n';
export function useArtwork(
  api: API | undefined,
  games: Game[],
  prefs: Preferences,
  selected: string | undefined,
  layout: string
) {
  const [localCovers, setLocalCovers] = useState<Record<string, LocalArtwork>>({});
  const [cachedImages, setCachedImages] = useState<Record<string, string>>({});
  const [visible, setVisible] = useState({ portraits: new Set<string>(), headers: new Set<string>() });
  useEffect(() => {
    // Both lists follow DOM order. Locate the first visible row by its top
    // edge so a jump to the end doesn't measure every preceding cover.
    const lists = Array.from(document.querySelectorAll('.game-list, .content'));
    let timer: number | undefined;
    function update() {
      timer = undefined;
      const next = { portraits: new Set<string>(), headers: new Set<string>() };
      for (const root of lists) {
        const target = root.classList.contains('game-list') ? next.headers : next.portraits;
        const items = root.querySelectorAll<HTMLElement>('[data-art]');
        const bounds = root.getBoundingClientRect();
        let lo = 0,
          hi = items.length;
        while (lo < hi) {
          const mid = (lo + hi) >>> 1;
          if (items[mid].getBoundingClientRect().top < bounds.top - 180) lo = mid + 1;
          else hi = mid;
        }
        // Include the preceding row when a card straddles the top edge.
        if (lo) {
          const previous = items[lo - 1].getBoundingClientRect().top;
          while (lo && items[lo - 1].getBoundingClientRect().top === previous) lo--;
        }
        for (let i = lo; i < items.length; i++) {
          const rect = items[i].getBoundingClientRect();
          if (rect.top > bounds.bottom + 180) break;
          if (rect.bottom >= bounds.top - 180) target.add(items[i].dataset.art!);
        }
      }
      const same = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((id) => b.has(id));
      setVisible((old) =>
        same(next.portraits, old.portraits) && same(next.headers, old.headers) ? old : next
      );
    }
    const schedule = () => {
      if (timer === undefined) timer = window.setTimeout(update, 60);
    };
    const resize = new ResizeObserver(schedule);
    for (const root of lists) {
      root.addEventListener('scroll', schedule);
      resize.observe(root);
      const grid = root.querySelector('.grid');
      if (grid) resize.observe(grid);
    }
    update();
    return () => {
      clearTimeout(timer);
      resize.disconnect();
      for (const root of lists) root.removeEventListener('scroll', schedule);
    };
  }, [layout, selected]);
  const wanted = useMemo(() => {
    const ids = new Set([...visible.portraits, ...visible.headers]);
    if (selected) ids.add(selected);
    return ids;
  }, [visible, selected]);
  const localQueue = useMemo(() => api && localArtworkQueue(api.localArtwork, setLocalCovers), [api]);
  const localIds = useMemo(() => {
    const ids = games.filter((g) => !g.store && wanted.has(g.id)).map((g) => g.id);
    if (selected && ids.includes(selected)) return [selected, ...ids.filter((id) => id !== selected)];
    return ids;
  }, [games, wanted, selected]);
  useEffect(() => () => localQueue?.clear(), [localQueue]);
  useEffect(() => localQueue?.update(localIds), [localQueue, localIds]);

  function artwork(game: Game, kind: 'portraitImage' | 'headerImage' | 'heroImage') {
    const local = localCovers[game.id];
    if (kind === 'portraitImage' && local?.poster) return local.poster;
    if (kind !== 'heroImage' && local?.logo) return local.logo;
    const url = game.steam?.[kind];
    return local?.cover || (prefs.images && url ? cachedImages[url] : undefined);
  }
  const imageKey = useMemo(
    () => JSON.stringify(prefs.images ? libraryArtwork(games, visible, selected, localCovers) : []),
    [prefs.images, games, visible, selected, localCovers]
  );
  const missingArt = useMemo(() => {
    if (!prefs.images) return '[]';
    const ids = new Set<number>();
    for (const { id, steam, store } of games) {
      if (store || !steam?.appId || steam.portraitImage || !Object.hasOwn(localCovers, id)) continue;
      const { cover, logo, poster } = localCovers[id];
      if (cover) continue;
      // Enabling artwork in Settings also repairs the missing URL for games
      // visible in the sidebar. The image itself waits for a visible card.
      if ((!logo && !poster && wanted.has(id)) || (id === selected && !steam.heroImage)) ids.add(steam.appId);
    }
    return JSON.stringify([...ids]);
  }, [prefs.images, games, wanted, selected, localCovers]);
  const [artStatus, setArtStatus] = useState('');
  const queue = useMemo(
    () =>
      api &&
      artworkQueue(api.cacheSteamImage, setCachedImages, (total, done, failed) => {
        setArtStatus(
          done < total
            ? tr('Pobieranie grafik…') + ' ' + done + ' / ' + total
            : failed
              ? tr('Nie udało się pobrać grafik') + ' (' + failed + ')'
              : tr('Grafiki wczytane')
        );
      }),
    [api]
  );
  useEffect(() => {
    setCachedImages({});
    setArtStatus('');
    return () => queue?.clear();
  }, [queue, prefs.images, prefs.cache]);
  useEffect(() => {
    if (!queue || !prefs.images) return;
    queue.update(JSON.parse(imageKey));
    if (imageKey === '[]') setArtStatus('');
  }, [queue, imageKey, prefs.images, prefs.cache]);

  function clearArt() {
    queue?.clear();
    setArtStatus('');
    setCachedImages({});
  }
  return { artwork, localCovers, artStatus, clearArt, missingArt };
}
