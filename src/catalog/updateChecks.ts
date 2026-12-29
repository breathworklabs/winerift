import type { API, Game } from '../desktop.ts';
import {
  needsRefresh,
  compareRelease,
  latestRelease,
  readNewsCache,
  saveNewsCache,
  type SteamNewsItem,
} from '../updates.ts';

type Api = Pick<API, 'detectGameVersions' | 'getSteamNews'>;
type Update = (id: string, badge: string) => void;
function version(items: SteamNewsItem[]) {
  const release = latestRelease(items);
  return release?.windowsVersion || release?.publisherVersion;
}

// A check belongs to one immutable library snapshot. Manual and legacy values
// must not be replaced by discovery. Store games get updates from their store.
export function updateChecks(games: Game[], api: Api, persist: boolean) {
  const linked = games.filter((game) => !game.store && game.steam?.appId);
  const batches: Array<{ group: Game[]; ids: string[]; versions: () => Promise<(string | null)[]> }> = [];
  for (let i = 0; i < linked.length; i += 16) {
    const group = linked.slice(i, i + 16);
    const automatic = group.filter(
      (game) => !game.installedVersion || (game.versionSource && game.versionSource !== 'manual')
    );
    const ids = automatic.map((game) => game.id);
    let pending: Promise<(string | null)[]> | undefined;
    let expires = 0;
    const versions = () => {
      if (!ids.length) return Promise.resolve([]);
      if (!pending || Date.now() >= expires) {
        expires = Infinity;
        pending = api.detectGameVersions(ids).then(
          (rows) => {
            expires = Date.now() + 30000;
            return rows;
          },
          () => {
            expires = 0;
            return [];
          }
        );
      }
      return pending;
    };
    batches.push({ group, ids, versions });
  }

  return async function scan(signal: AbortSignal, update: Update) {
    const news = new Map<number, Promise<{ remote?: string } | undefined>>();
    async function check(game: Game, local?: string | null) {
      if (!local) return update(game.id, '');
      const id = game.steam!.appId;
      const cache = persist && readNewsCache(id);
      const show = (remote?: string) =>
        update(game.id, compareRelease(local, remote) === 'newer' ? local + ' → ' + remote : '');
      if (cache) show(version(cache.items));
      if (cache && !needsRefresh(cache.checked)) return;
      if (!news.has(id)) {
        news.set(
          id,
          api
            .getSteamNews(id)
            .then((items) => {
              if (!signal.aborted && persist) saveNewsCache(id, items, Date.now());
              return { remote: version(items) };
            })
            .catch(() => undefined)
        );
      }
      const result = await news.get(id);
      if (signal.aborted) return;
      if (result) show(result.remote);
      else if (!cache) update(game.id, '');
    }
    for (const { group, ids, versions } of batches) {
      if (signal.aborted) break;
      const detected = await versions();
      let index = 0;
      async function worker() {
        while (!signal.aborted && index < group.length) {
          const game = group[index++];
          const i = ids.indexOf(game.id);
          await check(game, i < 0 ? game.installedVersion : detected[i]);
        }
      }
      await Promise.all([worker(), worker()]);
    }
  };
}
