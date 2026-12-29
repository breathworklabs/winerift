export type EntryPosition = { id: string; offset?: number; focus: boolean };
export type RestoreEntry = (position: EntryPosition) => boolean;

export function captureEntry(root: HTMLElement | null): EntryPosition | undefined {
  if (!root) return;
  const active = document.activeElement;
  const bounds = root.getBoundingClientRect();
  let fallback: EntryPosition | undefined;
  for (const button of Array.from(root.querySelectorAll<HTMLButtonElement>('button[data-entry-id]'))) {
    const row = button.closest('.catalog-tile, .catalog-line');
    if (!row) continue;
    const rect = row.getBoundingClientRect();
    if (rect.bottom <= bounds.top || rect.top >= bounds.bottom) continue;
    const position = {
      id: button.dataset.entryId!,
      offset: rect.top - bounds.top,
      focus: active === button && button.matches(':focus-visible'),
    };
    if (active === button) return position;
    if (root.scrollTop && !fallback) fallback = position;
  }
  return fallback;
}

// Use the full filtered ordering. Most of the destination buttons may not
// exist in the DOM yet, especially for End and Page Down.
export function entryTarget(key: string, index: number, count: number, columns: number, pageRows: number) {
  if (index < 0 || index >= count) return;
  const last = count - 1;
  switch (key) {
    case 'Home':
      return 0;
    case 'End':
      return last;
    case 'ArrowLeft':
      return columns > 1 ? Math.max(0, index - 1) : undefined;
    case 'ArrowRight':
      return columns > 1 ? Math.min(last, index + 1) : undefined;
    case 'ArrowUp':
      return index < columns ? index : index - columns;
    case 'ArrowDown':
      return Math.floor(index / columns) === Math.floor(last / columns)
        ? index
        : Math.min(last, index + columns);
    case 'PageUp':
      return Math.max(0, index - Math.max(1, pageRows) * columns);
    case 'PageDown':
      return Math.min(last, index + Math.max(1, pageRows) * columns);
  }
}

export function entryScroll(
  start: number,
  height: number,
  top: number,
  viewport: number,
  offset?: number,
  focused = false
) {
  if (offset !== undefined) {
    // The viewport may have shrunk while the details page was open.
    const limit = Math.max(0, viewport - height);
    const position = focused
      ? Math.max(0, Math.min(offset, limit))
      : offset <= -height
        ? 0
        : offset >= viewport
          ? limit
          : offset;
    return Math.max(0, start - position);
  }
  if (start < top || height > viewport) return start;
  return Math.max(top, start + height - viewport);
}
