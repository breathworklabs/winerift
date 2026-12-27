export const sortModes = [
  'default',
  'playtime',
  'recent',
  'updates',
  'disk',
  'az',
  'za',
  'shortest',
] as const;
export type LibrarySort = (typeof sortModes)[number];
export function readSort(value: string | null): LibrarySort {
  return sortModes.find((mode) => mode === value) ?? 'default';
}

type Sortable = {
  id: string;
  name?: string;
  playtimeSeconds?: number;
  bytes?: number;
  lastPlayed?: number;
  state?: string;
};
export function sortLibrary<T extends Sortable>(
  games: T[],
  mode: LibrarySort,
  {
    launches = {},
    updates = {},
    disk = {},
    language = 'pl',
  }: {
    launches?: Record<string, number>;
    updates?: Record<string, string>;
    disk?: Record<string, number>;
    language?: string;
  } = {}
): T[] {
  const compare = new Intl.Collator(language, { sensitivity: 'base', numeric: true }).compare;
  const byName = (a: T, b: T) => compare(a.name || '', b.name || '');
  const score = (g: T) => {
    if (mode === 'default')
      return g.state === 'unavailable' ? 0 : g.state === 'available' || g.state === 'installing' ? 1 : 2;
    if (mode === 'updates') return g.state === 'update' || updates[g.id] ? 1 : 0;
    if (mode === 'recent') return g.lastPlayed ?? launches[g.id] ?? 0;
    if (mode === 'disk') return g.bytes ?? (Number.isFinite(disk[g.id]) ? disk[g.id] : -1);
    if (mode === 'shortest') return g.playtimeSeconds === undefined ? -Infinity : -g.playtimeSeconds;
    return g.playtimeSeconds ?? -1;
  };
  return [...games].sort((a, b) => {
    if (mode === 'az') return byName(a, b);
    if (mode === 'za') return byName(b, a);
    return score(b) - score(a) || byName(a, b);
  });
}
export function duration(seconds = 0) {
  const minutes = Math.floor(seconds / 60);
  if (!minutes) return seconds > 0 ? seconds + ' s' : '0 min';
  return minutes < 60 ? minutes + ' min' : Math.floor(minutes / 60) + ' h ' + (minutes % 60) + ' min';
}
