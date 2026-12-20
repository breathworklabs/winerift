import type { Game, API } from './desktop';
import { useEffect, useState, useRef } from 'react';
import type { Preferences } from './Integrations';
import { tr } from './i18n';
export function useArtwork(
  api: API | undefined,
  games: Game[],
  prefs: Preferences,
  selected: string | undefined,
  layout: string
) {
  const [localCovers, setLocalCovers] = useState<Record<string, string>>({});
  const [cachedImages, setCachedImages] = useState<Record<string, string>>({});
  const [visible, setVisible] = useState<string[]>([]);
  useEffect(() => {
    // Both lists follow DOM order. Locate the first visible row by its top
    // edge so a jump to the end doesn't measure every preceding cover.
    const lists = Array.from(document.querySelectorAll('.game-list, .content'), (root) => ({
      root,
      items: root.querySelectorAll<HTMLElement>('[data-art]'),
    })).filter((list) => list.items.length);
    let timer: number | undefined;
    function update() {
      timer = undefined;
      const visible = new Set<string>();
      for (const { root, items } of lists) {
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
          if (rect.bottom >= bounds.top - 180) visible.add(items[i].dataset.art!);
        }
      }
      const ids = [...visible];
      setVisible((old) => (old.length === ids.length && old.every((v, i) => v === ids[i]) ? old : ids));
    }
    const schedule = () => {
      if (timer === undefined) timer = window.setTimeout(update, 60);
    };
    const resize = new ResizeObserver(schedule);
    for (const { root } of lists) {
      root.addEventListener('scroll', schedule);
      resize.observe(root);
      const grid = root.querySelector('.grid');
      if (grid) resize.observe(grid);
    }
    update();
    return () => {
      clearTimeout(timer);
      resize.disconnect();
      for (const { root } of lists) root.removeEventListener('scroll', schedule);
    };
  }, [layout, selected]);
  const wanted = new Set(visible);
  if (selected) wanted.add(selected);
  const ids = JSON.stringify(games.filter((g) => wanted.has(g.id)).map((g) => g.id));
  const requested = useRef(new Set<string>());
  // Keep nearby artwork plus a small recent working set, releasing data URLs on eviction.
  const pending = useRef<string[]>([]);
  const workers = useRef(0);
  useEffect(() => {
    if (!api?.localCover) return;
    const next = JSON.parse(ids) as string[];
    const visibleIds = new Set(next);
    const expired = [...requested.current].filter((id) => !visibleIds.has(id)).slice(0, -16);
    for (const id of expired) requested.current.delete(id);
    if (expired.length)
      setLocalCovers((old) => {
        const copy = { ...old };
        for (const id of expired) {
          delete copy[id];
          delete copy['logo:' + id];
          delete copy['poster:' + id];
        }
        return copy;
      });
    pending.current = next.filter((id) => !requested.current.has(id));
    const queue = pending.current;
    async function work() {
      workers.current++;
      try {
        while (pending.current.length) {
          const id = pending.current.shift()!;
          if (requested.current.has(id)) continue;
          requested.current.add(id);
          const local: Record<string, string> = {};
          for (const kind of ['logo', 'poster', undefined] as const) {
            const value = await api!.localCover(id, kind).catch(() => null);
            if (value) local[kind ? kind + ':' + id : id] = value;
          }
          if (requested.current.has(id) && Object.keys(local).length)
            setLocalCovers((old) => ({ ...old, ...local }));
        }
      } finally {
        workers.current--;
      }
    }
    while (workers.current < 4 && queue.length) void work();
    return () => {
      pending.current = [];
    };
  }, [api, ids]);
  function artwork(game: Game, kind: 'portraitImage' | 'headerImage' | 'heroImage') {
    if (kind === 'portraitImage' && localCovers['poster:' + game.id]) return localCovers['poster:' + game.id];
    if (kind !== 'heroImage' && localCovers['logo:' + game.id]) return localCovers['logo:' + game.id];
    const url = game.steam?.[kind];
    return localCovers[game.id] || (prefs.images && url ? cachedImages[url] : undefined);
  }
  const imageJobs = (prefs.images ? games.filter((g) => wanted.has(g.id)) : []).flatMap((game) =>
    game.steam
      ? (
          [
            ['header', game.steam.headerImage],
            ['portrait', game.steam.portraitImage],
            ['hero', game.steam.heroImage],
          ] as const
        ).filter((entry): entry is readonly ['header' | 'portrait' | 'hero', string] => Boolean(entry[1]))
      : []
  );
  const imageKey = JSON.stringify(
    imageJobs.sort(([a], [b]) => Number(b === 'portrait') - Number(a === 'portrait'))
  );
  const [artStatus, setArtStatus] = useState('');
  const loadedArt = useRef(new Set<string>());
  useEffect(() => {
    if (!api) return;
    loadedArt.current.clear();
    if (!prefs.images) {
      setCachedImages({});
      setArtStatus('');
    }
  }, [prefs.images, prefs.cache]);
  useEffect(() => {
    if (!api || !prefs.images) return;
    let cancelled = false;
    const queue = JSON.parse(imageKey) as Array<['header' | 'portrait' | 'hero', string]>;
    const activeUrls = new Set(queue.map(([, url]) => url));
    const expired = [...loadedArt.current].filter((url) => !activeUrls.has(url)).slice(0, -24);
    for (const url of expired) loadedArt.current.delete(url);
    if (expired.length)
      setCachedImages((old) => {
        const copy = { ...old };
        for (const url of expired) delete copy[url];
        return copy;
      });
    const jobs = queue.filter(([, url]) => !loadedArt.current.has(url));
    let index = 0,
      done = 0,
      failed = 0;
    function report() {
      setArtStatus(
        done < jobs.length
          ? tr('Pobieranie grafik…') + ' ' + done + ' / ' + jobs.length
          : failed
            ? tr('Nie udało się pobrać grafik') + ' (' + failed + ')'
            : tr('Grafiki wczytane')
      );
    }
    async function worker() {
      while (!cancelled && index < jobs.length) {
        const [kind, url] = jobs[index++];
        try {
          const local = await api!.cacheSteamImage(url, kind);
          if (cancelled) return;
          loadedArt.current.add(url);
          setCachedImages((current) => (current[url] === local ? current : { ...current, [url]: local }));
        } catch {
          failed++;
        }
        done++;
        if (!cancelled) report();
      }
    }
    if (queue.length) report();
    else setArtStatus('');
    void Promise.all(Array.from({ length: Math.min(4, jobs.length) }, () => worker()));
    return () => {
      cancelled = true;
    };
  }, [imageKey, prefs]);

  function clearArt() {
    loadedArt.current.clear();
    setArtStatus('');
    setCachedImages({});
  }
  return { artwork, localCovers, artStatus, clearArt, wanted };
}
