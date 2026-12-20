export const sortModes = ['default', 'playtime', 'recent', 'updates', 'disk'] as const;
export type LibrarySort = (typeof sortModes)[number];
export function readSort(value: string | null): LibrarySort {
  return sortModes.find((mode) => mode === value) ?? 'default';
}

export function sortLibrary<T extends { id: string; playtimeSeconds?: number }>(
  games: T[],
  mode: LibrarySort,
  launches: Record<string, number>,
  updates: Record<string, string>,
  disk: Record<string, number> = {}
): T[] {
  if (mode === 'default') return games;
  const score = (game: T) => {
    if (mode === 'disk') return Number.isFinite(disk[game.id]) ? disk[game.id] : -1;
    if (mode === 'updates') return updates[game.id] ? 1 : 0;
    const n = mode === 'recent' ? launches[game.id] : game.playtimeSeconds;
    return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0;
  };
  return [...games].sort((a, b) => score(b) - score(a));
}

export function duration(seconds = 0) {
  const minutes = Math.floor(seconds / 60);
  if (!minutes) return seconds > 0 ? seconds + ' s' : '0 min';
  return minutes < 60 ? minutes + ' min' : Math.floor(minutes / 60) + ' h ' + (minutes % 60) + ' min';
}
