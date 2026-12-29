import { needsRefresh } from '../updates';
import { useState, useEffect, useCallback } from 'react';
import type { API } from '../desktop';
import { localizeError } from '../i18n';
export type Store = 'gog' | 'epic';
export const titles = { gog: 'GOG', epic: 'Epic Games' };
export type Product = {
  id: string;
  store: Store;
  name: string;
  key: string;
  version?: string;
  portrait?: string;
  header?: string;
  unsupported?: boolean;
};
export type Download = {
  id: string;
  name: string;
  action: 'install' | 'update' | 'repair';
  state: 'running' | 'queued' | 'failed' | 'paused';
  error?: string;
  progress?: { percent?: number; speed?: number; eta?: string };
};
type Account = { connected?: boolean; name?: string; remembered?: boolean; synced?: number; error?: boolean };
type Sizes = Record<string, { disk: number; download: number }>;
export type Estimate = {
  expiresAt?: number;
  languagesSize?: Sizes;
  deferred?: boolean;
  download?: number;
  disk?: number;
  languages?: string[];
  version?: string;
};
export type Details = Estimate & {
  dlcs: number;
  addons?: Sizes[];
};
type Snapshot = {
  enabled: boolean;
  revision: number;
  accounts: Record<Store, Account>;
  games: Product[];
  estimates: Record<string, Estimate>;
  jobs: Download[];
};
export type StoresAPI = {
  list(): Promise<Snapshot>;
  account(k: Store, action: 'open' | 'login' | 'disconnect' | 'sync', code?: string): Promise<void>;
  cover(id: string, kind: 'portrait' | 'header'): Promise<string | null>;
  command(
    id: string,
    action: Download['action'] | 'cancel' | 'pause' | 'resume',
    options?: {
      root: string;
      runtime: string;
      network: boolean;
      dlcs: boolean;
      language: string;
      favorite?: boolean;
    }
  ): Promise<void>;
  info(id: string, refresh?: boolean): Promise<Details>;
  estimate(id: string): Promise<Estimate | null>;
  onChange(cb: (library: boolean, jobs?: Download[]) => void): () => void;
};
export function useStores(api: API | undefined, onError: (text: string) => void) {
  const backend = api?.stores;
  const [state, set] = useState<Snapshot>({
    enabled: false,
    revision: -1,
    accounts: { epic: {}, gog: {} },
    games: [],
    estimates: {},
    jobs: [],
  });
  const [product, open] = useState<Product>();
  const [downloads, show] = useState(false);
  // Keep results even if a virtualized card disappears while its request runs.
  // A fresh catalog (including disconnect and cache clear) owns new product objects.
  const estimate = useCallback(
    async (game: Product) => {
      if (!backend) return null;
      const result = await backend.estimate(game.id);
      if (result?.expiresAt) {
        set((prev) =>
          prev.games.includes(game) ? { ...prev, estimates: { ...prev.estimates, [game.id]: result } } : prev
        );
      }
      return result;
    },
    [backend]
  );
  useEffect(() => {
    if (!backend) return;
    let active = true;
    const refresh = (initial = false) =>
      backend
        .list()
        .then((s) => {
          if (!active) return;
          set((prev) => (prev.revision > s.revision ? prev : s));
          if (initial && s.enabled)
            for (const k of ['epic', 'gog'] as const)
              if (s.accounts[k].connected && needsRefresh(s.accounts[k].synced))
                void backend.account(k, 'sync').catch((e) => onError(localizeError(e)));
        })
        .catch((e) => onError(localizeError(e)));
    void refresh(true);
    const off = backend.onChange((_, jobs) => {
      if (jobs) set((prev) => ({ ...prev, jobs }));
      else void refresh();
    });
    return () => {
      active = false;
      off();
    };
  }, [backend, onError]);
  return { ...state, backend, product, open, downloads, show, estimate };
}
