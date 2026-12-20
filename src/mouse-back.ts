export type NavigationDirection = 'back' | 'forward';
export type MouseNavigationSubscription = (
  callback: (direction: NavigationDirection) => void
) => (() => void) | void;

/** Route hardware Back/Forward buttons to SPA navigation and suppress Chromium history navigation. */
export function bindMouseNavigation(
  navigate: (direction: NavigationDirection) => void,
  target: Window = window,
  subscribeNative?: MouseNavigationSubscription,
  dedupeMs = 350
): () => void {
  const pointerDown = new Set<NavigationDirection>();
  const lastHandled = new Map<NavigationDirection, number>();
  const dispatch = (direction: NavigationDirection, event?: Event) => {
    event?.preventDefault();
    const now = Date.now();
    if (now - (lastHandled.get(direction) ?? Number.NEGATIVE_INFINITY) < dedupeMs) return;
    lastHandled.set(direction, now);
    navigate(direction);
  };
  const directionFor = (event: Event): NavigationDirection | null => {
    if (!('button' in event)) return null;
    const button = (event as MouseEvent).button;
    return button === 3 ? 'back' : button === 4 ? 'forward' : null;
  };
  const onPointerDown = (event: PointerEvent) => {
    const dir = directionFor(event);
    if (!dir) return;
    pointerDown.add(dir);
    event.preventDefault();
  };
  const onPointerUp = (event: PointerEvent) => {
    const dir = directionFor(event);
    if (!dir) return;
    pointerDown.delete(dir);
    dispatch(dir, event);
  };
  const onMouseDown = (event: MouseEvent) => {
    if (directionFor(event)) event.preventDefault();
  };
  const onMouseUp = (event: MouseEvent) => {
    const dir = directionFor(event);
    if (!dir) return;
    event.preventDefault();
    if (pointerDown.has(dir)) return;
    dispatch(dir, event);
  };
  const onAuxClick = (event: MouseEvent) => {
    const dir = directionFor(event);
    if (dir) dispatch(dir, event);
  };
  target.addEventListener('pointerdown', onPointerDown, { capture: true });
  target.addEventListener('pointerup', onPointerUp, { capture: true });
  target.addEventListener('mousedown', onMouseDown, { capture: true });
  target.addEventListener('mouseup', onMouseUp, { capture: true });
  target.addEventListener('auxclick', onAuxClick, { capture: true });
  const unsubscribe = subscribeNative?.((direction) => dispatch(direction));
  return () => {
    target.removeEventListener('pointerdown', onPointerDown, { capture: true });
    target.removeEventListener('pointerup', onPointerUp, { capture: true });
    target.removeEventListener('mousedown', onMouseDown, { capture: true });
    target.removeEventListener('mouseup', onMouseUp, { capture: true });
    target.removeEventListener('auxclick', onAuxClick, { capture: true });
    unsubscribe?.();
  };
}

/** Back-only adapter retained for existing integration call sites. */
export function bindMouseBack(
  onBack: () => void,
  target: Window = window,
  subscribeNative?: (callback: () => void) => (() => void) | void,
  dedupeMs = 350
): () => void {
  return bindMouseNavigation(
    (direction) => {
      if (direction === 'back') onBack();
    },
    target,
    subscribeNative ? (callback) => subscribeNative(() => callback('back')) : undefined,
    dedupeMs
  );
}
