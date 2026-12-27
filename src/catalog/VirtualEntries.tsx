import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Entry } from './types';

// Keep one set of DOM nodes around the viewport. Card width sets the 2:3 row pitch.
export function VirtualEntries({
  rows,
  layout,
  size = 1,
  actionsVisible = false,
  render,
}: {
  rows: Entry[];
  layout: 'sidebar' | 'list' | 'grid';
  size?: number;
  actionsVisible?: boolean;
  render: (entry: Entry) => ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState({ width: 0, top: 0, height: 800 });
  const virtual = rows.length > 600;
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
  return (
    <div
      ref={ref}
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
