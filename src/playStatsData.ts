export type PlaySession = { startedAt: number; seconds: number; retroidId?: string };
export type PlayedGame = { id: string; name: string; playtimeSeconds?: number; playSessions?: PlaySession[] };
export type Period = 7 | 30 | 'all';

export function playStats(games: PlayedGame[], period: Period, now = new Date()) {
  // Local calendar boundaries keep the weekday labels correct across DST changes.
  const count = period === 'all' ? 7 : period;
  const days = Array.from({ length: count }, (_, i) => ({
    date: new Date(now.getFullYear(), now.getMonth(), now.getDate() - count + 1 + i),
    seconds: 0,
  }));
  const dayMap = new Map(days.map((day) => [day.date.toDateString(), day]));
  const rows: Array<PlaySession & { id: string; name: string }> = [];
  const ranking = [];
  let total = 0,
    measured = 0,
    longest = 0;
  for (const game of games) {
    let seconds = 0;
    for (const session of Array.isArray(game.playSessions) ? game.playSessions : []) {
      if (
        !session ||
        !Number.isSafeInteger(session.startedAt) ||
        session.startedAt <= 0 ||
        session.startedAt > now.getTime() ||
        !Number.isSafeInteger(session.seconds) ||
        session.seconds < 2 ||
        session.startedAt + session.seconds * 1000 > 8640000000000000
      )
        continue;
      const day = dayMap.get(new Date(session.startedAt).toDateString());
      if (!day && period !== 'all') continue;
      if (day) day.seconds += session.seconds;
      rows.push({ ...session, id: game.id, name: game.name });
      seconds += session.seconds;
      longest = Math.max(longest, session.seconds);
    }
    measured += seconds;
    const value = period === 'all' ? (game.playtimeSeconds ?? 0) : seconds;
    total += value;
    if (value > 0) ranking.push({ id: game.id, name: game.name, seconds: value });
  }
  rows.sort((a, b) => b.startedAt - a.startedAt);
  ranking.sort((a, b) => b.seconds - a.seconds);
  return {
    days,
    rows,
    ranking,
    total,
    measured,
    longest,
    average: rows.length ? Math.round(measured / rows.length) : 0,
  };
}

export function playDuration(seconds: number) {
  const hours = Math.floor(seconds / 3600),
    minutes = Math.floor((seconds % 3600) / 60);
  if (hours) return hours + ' h ' + minutes + ' min';
  if (minutes) return minutes + ' min' + (seconds % 60 ? ' ' + (seconds % 60) + ' s' : '');
  return seconds + ' s';
}
