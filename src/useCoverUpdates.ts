import { useEffect, useState } from 'react';
import { compareRelease, latestRelease, readNewsCache, saveNewsCache, type SteamNewsItem } from './updates';

type Entry = { id: string; steam?: { appId: number }; installedVersion?: string; versionSource?: string };
type Api = {
  detectGameVersion(id: string): Promise<{ version: string } | null>;
  getSteamNews(id: number): Promise<SteamNewsItem[]>;
};
export function useCoverUpdates(games: Entry[], api: Api | undefined, visible: boolean, persist: boolean) {
  const [badges, setBadges] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!visible || !api) return;
    let stopped = false;
    const manager = api;
    const queue = games.filter((game) => game.steam?.appId);
    async function worker() {
      while (!stopped && queue.length) {
        const game = queue.shift()!;
        const id = game.steam!.appId;
        const manual = game.installedVersion && (!game.versionSource || game.versionSource === 'manual');
        const local = manual
          ? game.installedVersion
          : (await manager.detectGameVersion(game.id).catch(() => null))?.version;
        if (stopped || !local) continue;
        const cache = persist && readNewsCache(id);
        function show(items: SteamNewsItem[]) {
          const release = latestRelease(items);
          const remote = release?.windowsVersion || release?.publisherVersion;
          if (!stopped)
            setBadges((old) => ({
              ...old,
              [game.id]: compareRelease(local, remote) === 'newer' ? local + ' → ' + remote : '',
            }));
        }
        if (cache) show(cache.items);
        if (cache && Date.now() - cache.checked < 6 * 3600000) continue;
        try {
          const items = await manager.getSteamNews(id);
          if (stopped) return;
          if (persist) saveNewsCache(id, items, Date.now());
          show(items);
        } catch {
          /* Keep the most recent successful response when offline. */
        }
      }
    }
    setBadges({});
    void worker();
    void worker();
    return () => {
      stopped = true;
    };
  }, [games, api, visible, persist]);
  return visible ? badges : {};
}
