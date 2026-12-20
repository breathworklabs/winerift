import { useRef, useSyncExternalStore } from 'react';

export type NavigationHistory<T> = {
  current: T;
  canBack: boolean;
  canForward: boolean;
  navigate(value: T): void;
  replace(value: T): void;
  back(): T | undefined;
  forward(): T | undefined;
  reset(value: T): void;
};
type Snapshot<T> = { current: T; canBack: boolean; canForward: boolean };

export function createNavigationHistory<T>(initial: T, equal: (a: T, b: T) => boolean = Object.is) {
  let entries = [initial],
    index = 0;
  let snapshot: Snapshot<T> = { current: initial, canBack: false, canForward: false };
  const listeners = new Set<() => void>();
  const publish = () => {
    snapshot = { current: entries[index], canBack: index > 0, canForward: index < entries.length - 1 };
    for (const listener of listeners) listener();
  };
  return {
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    navigate(value: T) {
      if (equal(entries[index], value)) return;
      entries = entries.slice(0, index + 1);
      entries.push(value);
      index++;
      publish();
    },
    replace(value: T) {
      entries[index] = value;
      publish();
    },
    back() {
      if (index === 0) return undefined;
      index--;
      publish();
      return entries[index];
    },
    forward() {
      if (index >= entries.length - 1) return undefined;
      index++;
      publish();
      return entries[index];
    },
    reset(value: T) {
      entries = [value];
      index = 0;
      publish();
    },
  };
}

/** Use as the source of truth for page/view state, e.g. {gameId, section}. */
export function useNavigationHistory<T>(
  initial: T,
  equal: (a: T, b: T) => boolean = Object.is
): NavigationHistory<T> {
  const ref = useRef<ReturnType<typeof createNavigationHistory<T>> | null>(null);
  if (!ref.current) ref.current = createNavigationHistory(initial, equal);
  const history = ref.current;
  const snapshot = useSyncExternalStore(history.subscribe, history.getSnapshot, history.getSnapshot);
  return {
    ...snapshot,
    navigate: history.navigate,
    replace: history.replace,
    back: history.back,
    forward: history.forward,
    reset: history.reset,
  };
}
