import type { Collection, Entry, Filters, Group, Shelves, ViewState, Fact, SteamGame } from './types.ts';
import { colors, symbols } from './types.ts';
import type { Game } from '../desktop.ts';
import { readSort, sortLibrary } from '../librarySort.ts';
export const initialShelves: Shelves = { collections: [], stars: [] };
export const initial: ViewState = {
  page: 'all',
  quick: 'all',
  query: '',
  filters: {},
  mode: 'grid',
  size: 1,
  sort: 'default',
};
export const groups: Group[] = ['source', 'status', 'collection', 'time', 'feature', 'runtime', 'drive'];
export function loadShelves(raw: string | null): Shelves {
  if (!raw) return initialShelves;
  const value = JSON.parse(raw);
  if (
    !Array.isArray(value?.collections) ||
    !Array.isArray(value.stars) ||
    (value.storeStars !== undefined &&
      (!Array.isArray(value.storeStars) || !value.storeStars.every((x: unknown) => typeof x === 'string'))) ||
    !value.stars.every((v: number) => Number.isSafeInteger(v) && v > 0 && v <= 0xffffffff) ||
    new Set(value.collections.map((c: Collection) => c?.id)).size !== value.collections.length ||
    !value.collections.every(
      (c: Collection) =>
        c &&
        typeof c.id === 'string' &&
        /^collection-[\w-]+$/.test(c.id) &&
        typeof c.name === 'string' &&
        c.name.trim().length > 0 &&
        c.name.length <= 60 &&
        colors.includes(c.color) &&
        symbols.includes(c.symbol) &&
        Array.isArray(c.ids) &&
        c.ids.every((id) => typeof id === 'string')
    )
  )
    throw Error('Invalid collections');
  return value;
}
export function loadView(raw: string | null, shelves: Shelves, sort: string | null): ViewState {
  let data: Partial<ViewState> = {};
  try {
    data = JSON.parse(raw || '{}') || {};
  } catch {
    /* discard invalid display settings */
  }
  const filters: Filters = {};
  for (const group of groups) {
    const values = data.filters?.[group];
    if (Array.isArray(values) && values.length && values.every((v) => typeof v === 'string'))
      filters[group] = values;
  }
  if (filters.collection) {
    filters.collection = filters.collection.filter(
      (v) => v === 'none' || shelves.collections.some((c) => c.id === v)
    );
    if (filters.collection.length === 0) delete filters.collection;
  }
  return {
    ...initial,
    filters,
    sort: readSort(sort ?? data.sort ?? null),
    mode: data.mode === 'list' ? 'list' : 'grid',
    size: data.size === 0 || data.size === 2 ? data.size : 1,
    quick:
      data.quick === 'installed' ||
      data.quick === 'available' ||
      (data.quick === 'updates' && data.page !== 'wine')
        ? data.quick
        : 'all',
    page:
      data.page &&
      (['all', 'favorites', 'recent', 'wine', 'steam', 'gog', 'epic'].includes(data.page) ||
        shelves.collections.some((c) => c.id === data.page))
        ? data.page
        : 'all',
  };
}
export function toggle(filters: Filters, group: Group, id: string): Filters {
  const next = { ...filters },
    current = filters[group] || [];
  const values = current.includes(id) ? current.filter((v) => v !== id) : [...current, id];
  if (values.length) next[group] = values;
  else delete next[group];
  return next;
}
export function driveOf(dir?: string) {
  if (!dir || !dir.startsWith('/')) return undefined;
  return dir.match(/^\/(?:run\/media|media)\/[^/]+\/[^/]+|^\/mnt\/[^/]+/)?.[0] || '/';
}
type Context = {
  products?: import('./stores').Product[];
  jobs?: import('./stores').Download[];
  storeStars?: string[];
  stars: number[];
  shared: ReadonlySet<string>;
  offline: Record<string, string>;
  playing: Record<string, string>;
  launches: Record<string, number>;
  updates: Record<string, string>;
  sizes: Record<string, number>;
  facts: Record<string, Fact>;
};
export function catalog(local: Game[], steam: SteamGame[], ctx: Context): Entry[] {
  const favorites = new Set(ctx.stars);
  const products = new Map(ctx.products?.map((p) => [p.id, p]));
  const pending = new Set(ctx.jobs?.map((j) => j.id));
  const entries: Entry[] = local.map((game) => {
    const id = game.id,
      fact = ctx.facts[id];
    const product = game.store ? products.get(id) || game.store : undefined;
    if (product) products.delete(id);
    const versionChange = product
      ? product.version && game.store?.version && game.store.version !== product.version
        ? game.store.version + ' → ' + product.version
        : undefined
      : Object.hasOwn(ctx.updates, id)
        ? ctx.updates[id]
        : undefined;
    return {
      game,
      product,
      id,
      name: game.name,
      favorite: !!game.favorite,
      shared: ctx.shared.has(id),
      playing: !!ctx.playing[id],
      versionChange,
      state: ctx.offline[id]
        ? 'unavailable'
        : pending.has(id)
          ? 'updating'
          : versionChange
            ? 'update'
            : 'installed',
      lastPlayed: ctx.launches[id] || 0,
      playtimeSeconds: game.playtimeSeconds,
      bytes: ctx.sizes[id],
      runtime: game.runtimeKind || fact?.runtime || (game.wineBinary ? 'wine' : undefined),
      reshade: fact?.reshade,
      mods: fact?.mods,
      drive: driveOf(game.installDir || game.executable || fact?.directory || game.winePrefix),
    };
  });
  const stars = new Set(ctx.storeStars);
  for (const product of products.values()) {
    const { id, name } = product;
    entries.push({
      id,
      name,
      game: { id, name, store: product },
      product,
      remote: true,
      playing: false,
      lastPlayed: 0,
      shared: false,
      favorite: stars.has(id),
      state: pending.has(id) ? 'installing' : 'available',
    });
  }
  for (const app of steam) {
    entries.push({
      steam: app,
      id: 'steam:' + app.appId,
      name: app.name,
      favorite: favorites.has(app.appId),
      shared: ctx.shared.has('steam:' + app.appId),
      reshade: app.reshade,
      state: app.state,
      playing: !!app.playing,
      bytes: app.bytes,
      runtime: app.runtime,
      lastPlayed: app.lastPlayed || 0,
      playtimeSeconds: app.playtimeSeconds,
      drive: driveOf(app.library),
    });
  }
  return entries;
}
export function installed(g: Entry) {
  return ['installed', 'updating', 'update'].includes(g.state);
}
export function sourceCounts(entries: Entry[]) {
  const empty = () => ({ installed: 0, total: 0 });
  const counts = { wine: empty(), steam: empty(), gog: empty(), epic: empty(), installed: 0 };
  for (const entry of entries) {
    const group = counts[entry.product?.store || (entry.steam ? 'steam' : 'wine')];
    group.total++;
    if (installed(entry)) {
      group.installed++;
      counts.installed++;
    }
  }
  return counts;
}
export function gray(g: Entry) {
  return g.state === 'available' || g.state === 'installing';
}
// Wine profiles can have a newer publisher announcement even when a Steam
// installation of the same title is up to date. Only the latter has a queue.
function steamUpdate(g: Entry) {
  return !!(g.steam || g.product) && (g.state === 'update' || g.state === 'updating');
}
const quickFilters = { installed, available: gray, updates: steamUpdate };
function matches(g: Entry, group: Group, v: string, memberships: Map<string, Set<string>>) {
  switch (group) {
    case 'collection':
      return v === 'none' ? !memberships.has(g.id) : memberships.get(g.id)?.has(v);
    case 'source':
      return v === (g.product?.store || (g.steam ? 'steam' : 'wine'));
    case 'runtime':
      return g.runtime === v;
    case 'drive':
      return g.drive === v;
    case 'status':
      return v === 'playing'
        ? g.playing
        : v === 'downloading'
          ? ['installing', 'updating'].includes(g.state)
          : g.state === v;
    case 'feature':
      return v === 'favorite' ? g.favorite : v === 'shared' ? g.shared : v === 'mods' ? g.mods : g.reshade;
    case 'time': {
      if (g.playtimeSeconds === undefined) return false;
      const hours = g.playtimeSeconds / 3600;
      return (
        v ===
        (hours === 0
          ? 'never'
          : hours < 2
            ? 'short'
            : hours < 10
              ? 'medium'
              : hours <= 50
                ? 'long'
                : 'longest')
      );
    }
  }
}
function normalize(value: string) {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('ł', 'l');
}
export function selectEntries(games: Entry[], view: ViewState, shelves: Shelves, language: string) {
  const { page, quick } = view;
  const selected = new Set(shelves.collections.find((c) => c.id === page)?.ids);
  const needle = normalize(view.query.trim());
  const filters = Object.entries(view.filters) as [Group, string[]][];
  const memberships = new Map<string, Set<string>>();
  if (view.filters.collection)
    for (const c of shelves.collections)
      for (const id of c.ids) {
        const labels = memberships.get(id) ?? new Set<string>();
        labels.add(c.id);
        memberships.set(id, labels);
      }
  const scoped = games.filter(
    (g) =>
      page === 'all' ||
      (page === 'wine' && g.game && !g.product) ||
      page === g.product?.store ||
      (page === 'steam' && g.steam) ||
      (page === 'recent' && g.lastPlayed > 0) ||
      (page === 'favorites' && g.favorite) ||
      selected.has(g.id)
  );
  const candidates = scoped.filter(
    (g) =>
      (!needle || normalize(g.name).includes(needle)) &&
      filters.every(([group, ids]) => ids.some((v) => matches(g, group, v, memberships)))
  );
  const counts = {
    all: candidates.length,
    installed: candidates.filter(installed).length,
    available: candidates.filter(gray).length,
    updates: candidates.filter(steamUpdate).length,
  };
  const filtered = quick === 'all' ? candidates : candidates.filter(quickFilters[quick]);
  const disk: Record<string, number> = {};
  if (view.sort === 'disk') {
    for (const { id, steam } of filtered) {
      if (steam?.state !== 'available') continue;
      const sizes = steam.installSizes;
      // Use the larger edition when the platform has not been chosen yet.
      const estimate =
        Math.max(sizes?.windows?.disk || 0, sizes?.linux?.disk || 0) || steam.previousInstall?.bytes;
      if (estimate) disk[id] = estimate;
    }
  }
  const rows = sortLibrary(filtered, page === 'recent' ? 'recent' : view.sort, {
    language,
    disk,
  });
  return { rows, counts, total: scoped.length };
}
