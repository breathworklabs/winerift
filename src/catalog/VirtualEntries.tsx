import {
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from 'react';
import type { Entry } from './types';
import { entryScroll, entryTarget, type EntryPosition, type RestoreEntry } from './entryNavigation';

// Keep one set of DOM nodes around the viewport. Card width sets the 2:3 row pitch.
export function VirtualEntries({
  rows,
  layout,
  size = 1,
  actionsVisible = false,
  restoreRef,
  render,
}: {
  rows: Entry[];
  layout: 'sidebar' | 'list' | 'grid';
  size?: number;
  actionsVisible?: boolean;
  restoreRef?: Ref<RestoreEntry>;
  render: (entry: Entry) => ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<{ id: string; from: Element | null; top: number } | null>(null);
  const [offset, setOffset] = useState({ width: 0, top: 0, height: 800 });
  const virtual = rows.length > 80;
  useLayoutEffect(() => {
    const node = ref.current!;
    const viewport = layout === 'sidebar' ? node : node.closest<HTMLElement>('.content')!;
    let frame = 0;
    function measure() {
      frame = 0;
      const top =
        layout === 'sidebar'
          ? node.scrollTop
          : viewport.getBoundingClientRect().top - node.getBoundingClientRect().top;
      const width = node.clientWidth,
        height = viewport.clientHeight;
      setOffset((old) =>
        old.width === width && old.top === top && old.height === height ? old : { width, top, height }
      );
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(measure);
    }
    measure();
    const observer = new ResizeObserver(schedule);
    observer.observe(viewport);
    observer.observe(node);
    if (node.parentElement) observer.observe(node.parentElement);
    if (virtual) viewport.addEventListener('scroll', schedule, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      viewport.removeEventListener('scroll', schedule);
    };
  }, [layout, virtual, rows, size, actionsVisible]);
  const grid = layout === 'grid';
  const width = offset.width || 900;
  const minWidth = [116, 150, 202][size];
  const columns = grid ? Math.max(1, Math.floor((width + 16) / (minWidth + 16))) : 1;
  const row = grid
    ? Math.ceil(((width - 16 * (columns - 1)) / columns) * 1.5) + 62 + (actionsVisible ? 40 : 0)
    : layout === 'list'
      ? 66
      : 48;
  const gap = grid ? 18 : 0;
  const pitch = row + gap;
  const length = Math.ceil(rows.length / columns);
  const first = virtual
    ? Math.min(Math.max(0, length - 1), Math.max(0, Math.floor(offset.top / pitch) - 3))
    : 0;
  const last = virtual
    ? Math.max(first + 1, Math.min(length, Math.ceil((offset.top + offset.height) / pitch) + 3))
    : length;
  const visible = rows.slice(first * columns, last * columns);
  function focusEntry(id: string) {
    const buttons = ref.current?.querySelectorAll<HTMLButtonElement>('button[data-entry-id]');
    const button = Array.from(buttons ?? []).find((b) => b.dataset.entryId === id);
    button?.focus({ preventScroll: true });
    return !!button;
  }
  function move(index: number, position?: EntryPosition, home = false) {
    const node = ref.current;
    if (!node || !rows[index]) return false;
    const viewport = layout === 'sidebar' ? node : node.closest<HTMLElement>('.content')!;
    const origin =
      viewport === node
        ? 0
        : viewport.scrollTop + node.getBoundingClientRect().top - viewport.getBoundingClientRect().top;
    const start = origin + Math.floor(index / columns) * pitch;
    viewport.scrollTop =
      home && start + row <= viewport.clientHeight
        ? 0
        : entryScroll(
            start,
            row,
            viewport.scrollTop,
            viewport.clientHeight,
            position?.offset,
            position?.focus
          );
    const id = rows[index].id;
    pendingFocus.current =
      (!position || position.focus) && !focusEntry(id)
        ? { id, from: document.activeElement, top: viewport.scrollTop }
        : null;
    return true;
  }
  useImperativeHandle(
    restoreRef,
    () => (position) =>
      move(
        rows.findIndex((entry) => entry.id === position.id),
        position
      )
  );
  useLayoutEffect(() => {
    const pending = pendingFocus.current;
    if (!pending) return;
    const node = ref.current!;
    const viewport = layout === 'sidebar' ? node : node.closest<HTMLElement>('.content')!;
    // A click, a new search or scrolling elsewhere takes precedence over a
    // jump whose destination was still outside the mounted rows.
    if (
      (document.activeElement !== pending.from && document.activeElement !== document.body) ||
      Math.abs(viewport.scrollTop - pending.top) > 1 ||
      !rows.some((entry) => entry.id === pending.id) ||
      focusEntry(pending.id)
    )
      pendingFocus.current = null;
  });
  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const button = event.target;
    if (!(button instanceof HTMLButtonElement) || !button.dataset.entryId) return;
    const index = rows.findIndex((entry) => entry.id === button.dataset.entryId);
    const target = entryTarget(event.key, index, rows.length, columns, Math.floor(offset.height / pitch));
    if (target === undefined) return;
    event.preventDefault();
    move(target, undefined, event.key === 'Home');
  }
  return (
    <div
      ref={ref}
      onKeyDown={navigate}
      className={layout === 'sidebar' ? 'game-list' : grid ? 'grid catalog-grid' : 'catalog-list'}
      data-total={rows.length}
      data-rendered={visible.length}
      style={{
        ...(grid
          ? {
              paddingTop: first * pitch,
              paddingBottom: Math.max(0, (length - last) * pitch),
              gridTemplateColumns: 'repeat(' + columns + ', minmax(0,1fr))',
              gridAutoRows: row,
              columnGap: 16,
              rowGap: gap,
            }
          : {}),
      }}
    >
      {!grid && first > 0 && <div aria-hidden="true" style={{ height: first * pitch }} />}
      {visible.map(render)}
      {!grid && last < length && <div aria-hidden="true" style={{ height: (length - last) * pitch }} />}
    </div>
  );
}
