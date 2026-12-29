import type { API, Game, LocalArtwork } from '../desktop.ts';

type Kind = 'hero' | 'portrait' | 'header';
type Request = [string, Kind];
type Progress = (total: number, done: number, failed: number) => void;

export function libraryArtwork(
  games: Game[],
  visible: { portraits: Set<string>; headers: Set<string> },
  selected: string | undefined,
  local: Record<string, LocalArtwork>
): Request[] {
  const portraits: Request[] = [];
  const headers: Request[] = [];
  const heroes: Request[] = [];
  for (const { id, steam, store } of games) {
    // Wait for the user's local files before requesting any Steam fallback.
    if (!steam || store || !Object.hasOwn(local, id)) continue;
    const { logo, poster, cover } = local[id];
    if (cover) continue;
    if (selected === id && steam.heroImage) heroes.push([steam.heroImage, 'hero']);
    if (logo) continue;
    if (!poster && steam.portraitImage && visible.portraits.has(id))
      portraits.push([steam.portraitImage, 'portrait']);
    if (steam.headerImage && visible.headers.has(id)) headers.push([steam.headerImage, 'header']);
  }
  return [...heroes, ...portraits, ...headers];
}

// Reconcile with the current viewport without starting another set of workers
// on each scroll. Keep visible images plus a bounded, recently used set.
function viewportQueue<K, T>(
  load: (key: string, kind: K) => Promise<T>,
  show: (images: Record<string, T>) => void,
  measure: (value: T) => number,
  maxRecent: number,
  maxBytes: number,
  progress?: Progress
) {
  const images = new Map<string, T>();
  const running = new Set<string>();
  let pending = new Map<string, K>();
  let generation = 0,
    total = 0,
    failed = 0;
  function pump() {
    for (const [key, kind] of pending) {
      if (running.size >= 4) break;
      if (running.has(key)) continue;
      running.add(key);
      void fetchImage(key, kind, generation);
    }
  }
  async function fetchImage(key: string, kind: K, version: number) {
    try {
      const data = await load(key, kind);
      if (version === generation && pending.has(key)) {
        images.set(key, data);
        show(Object.fromEntries(images));
      }
    } catch {
      if (version === generation && pending.has(key)) failed++;
    } finally {
      running.delete(key);
      if (version === generation && pending.delete(key)) progress?.(total, total - pending.size, failed);
      pump();
    }
  }
  return {
    update(requests: Array<[string, K]>) {
      pending = new Map(requests);
      let count = 0,
        bytes = 0,
        changed = false;
      for (const [key, value] of [...images].reverse()) {
        if (pending.delete(key)) {
          images.delete(key);
          images.set(key, value);
        } else if (count >= maxRecent || bytes + measure(value) > maxBytes) {
          images.delete(key);
          changed = true;
        } else {
          count++;
          bytes += measure(value);
        }
      }
      if (changed) show(Object.fromEntries(images));
      total = pending.size;
      failed = 0;
      progress?.(total, 0, 0);
      pump();
    },
    clear() {
      generation++;
      pending.clear();
      images.clear();
    },
  };
}

export function artworkQueue(
  load: API['cacheSteamImage'],
  show: (images: Record<string, string>) => void,
  progress: Progress
) {
  return viewportQueue<Kind, string>(load, show, (image) => image.length, 64, 12 * 1024 * 1024, progress);
}

export function localArtworkQueue(
  load: API['localArtwork'],
  show: (images: Record<string, LocalArtwork>) => void
) {
  const queue = viewportQueue<null, LocalArtwork>(
    (key) => load(key).catch(() => ({})),
    show,
    (a) => (a.cover?.length || 0) + (a.logo?.length || 0) + (a.poster?.length || 0),
    96,
    8 * 1024 * 1024
  );
  return {
    clear: queue.clear,
    update(ids: string[]) {
      queue.update(ids.map((id) => [id, null]));
    },
  };
}
