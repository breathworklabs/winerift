import type { Entry, SteamGame } from './types';
import type { PlayedGame } from '../playStatsData';

export function measuredSeconds(game: SteamGame, at?: number) {
  const saved = game.playSessions?.reduce((total, row) => total + row.seconds, 0) ?? 0;
  if (at === undefined || !game.sessionStartedAt) return saved;
  return saved + Math.max(0, Math.floor(((game.sessionLastSeen ?? at) - game.sessionStartedAt) / 1000));
}

// Steam and WineRift can see the same session. Never add their counters together.
export function statisticsGame(entry: Entry): PlayedGame {
  if (entry.game) return entry.game;
  return {
    id: entry.id,
    name: entry.name + ' · Steam',
    playtimeSeconds: measuredSeconds(entry.steam!),
    playSessions: entry.steam!.playSessions,
  };
}

export function rankedBySteam(entries: Entry[]) {
  return entries
    .filter((entry) => entry.steam && !!entry.steam.playtimeSeconds)
    .map((entry) => ({ id: entry.id, name: entry.name, seconds: entry.steam!.playtimeSeconds! }))
    .sort((a, b) => b.seconds - a.seconds)
    .slice(0, 5);
}

export function reportedBySteam(entries: Entry[]) {
  let total: number | undefined;
  for (const entry of entries) {
    if (entry.steam?.playtimeSeconds !== undefined) total = (total ?? 0) + entry.steam.playtimeSeconds;
  }
  return total;
}
