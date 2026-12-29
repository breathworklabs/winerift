import { useEffect, useMemo, useState } from 'react';
import { updateChecks } from './catalog/updateChecks';
import type { API, Game } from './desktop';
import { useWindowVisible } from './useWindowVisible';

// Keep the memoized catalog stable when news is disabled or the grid is closed.
const emptyBadges: Record<string, string> = {};
export function useCoverUpdates(games: Game[], api: API | undefined, inLibrary: boolean, persist: boolean) {
  const visible = useWindowVisible();
  const [revision, setRevision] = useState(0);
  const scan = useMemo(() => api && updateChecks(games, api, persist), [games, api, persist, revision]);
  const [state, setState] = useState<{ scan: typeof scan; badges: Record<string, string> }>();
  useEffect(() => setState(undefined), [scan]);
  useEffect(() => {
    if (!inLibrary || !visible || !scan) return;
    const controller = new AbortController();
    // A page of cached news can finish at once. Rebuild the filtered catalog
    // at most once per frame, and only when at least one badge changed.
    let frame = 0;
    const changes = new Map<string, string>();
    void scan(controller.signal, (id, badge) => {
      changes.set(id, badge);
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const batch = [...changes];
        changes.clear();
        setState((old) => {
          const current = old?.scan === scan ? old.badges : emptyBadges;
          if (batch.every(([key, value]) => (current[key] || '') === value)) return old;
          const badges = { ...current };
          for (const [key, value] of batch) {
            if (value) badges[key] = value;
            else delete badges[key];
          }
          return { scan, badges };
        });
      });
    });
    return () => {
      controller.abort();
      cancelAnimationFrame(frame);
    };
  }, [scan, visible, inLibrary]);
  return {
    badges: inLibrary && state && state.scan === scan ? state.badges : emptyBadges,
    clear: () => setRevision((value) => value + 1),
  };
}
