import type { API, Game } from '../desktop.ts';
import type { Fact } from './types.ts';

// One reader per live library view. Hover, keyboard focus and filters share
// in-flight work. The main process rechecks file stamps on the next miss.
export function factReader(read: API['inspectCatalog'] | undefined, offline: Record<string, string>) {
  const results = new Map<string, { task: Promise<Fact>; until: number }>();
  async function batch(games: Game[]) {
    if (!read) return games.map((): Fact => ({}));
    const missing = games.filter(
      (g) =>
        (g.launchScript || g.executable || (g.wizardManaged && g.firejail?.enabled)) &&
        (results.get(g.id)?.until ?? 0) <= Date.now()
    );
    if (missing.length) {
      const response = read(missing.map(({ id }) => ({ id, offline: !!offline[id] }))).catch(() => []);
      missing.forEach(({ id }, index) => {
        const entry = {
          task: response.then((rows): Fact => {
            const fact = rows[index];
            // A disconnected drive or failed read is not a negative result.
            entry.until = !fact || fact.incomplete ? 0 : Date.now() + 30000;
            return fact || {};
          }),
          until: Infinity,
        };
        results.set(id, entry);
      });
    }
    return Promise.all(games.map((g) => results.get(g.id)?.task ?? {}));
  }
  return {
    batch,
    one: async (game: Game) => (await batch([game]))[0],
    clear: () => results.clear(),
  };
}
