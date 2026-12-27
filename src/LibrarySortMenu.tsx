import { useEffect, useRef, useState } from 'react';
import {
  HardDrive,
  ArrowDownWideNarrow,
  Check,
  ChevronDown,
  Clock3,
  History,
  LayoutGrid,
  ArrowDownAZ,
  ArrowDownZA,
  ArrowUpCircle,
} from 'lucide-react';
import { sortModes, type LibrarySort } from './librarySort';
import { tr } from './i18n';

const choices = {
  az: { label: 'Nazwa A–Z', icon: ArrowDownAZ },
  za: { label: 'Nazwa Z–A', icon: ArrowDownZA },
  shortest: { label: 'Najkrótszy czas gry', icon: Clock3 },
  default: { label: 'Najpierw zainstalowane', icon: LayoutGrid },
  playtime: { label: 'Najdłuższy czas gry', icon: Clock3 },
  recent: { label: 'Ostatnio uruchamiane', icon: History },
  disk: { label: 'Najwięcej miejsca na dysku', icon: HardDrive },
  updates: { label: 'Najpierw z aktualizacją', icon: ArrowUpCircle },
};

export function LibrarySortMenu({
  value,
  onChange,
}: {
  value: LibrarySort;
  onChange: (mode: LibrarySort) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const items = useRef<Array<HTMLButtonElement | null>>([]);
  const firstFocus = useRef(0);
  function show(index = sortModes.indexOf(value)) {
    firstFocus.current = index;
    setOpen(true);
  }
  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }
  useEffect(() => {
    if (!open) return;
    items.current[firstFocus.current]?.focus({ preventScroll: true });
    function outside(e: PointerEvent) {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  return (
    <div
      className="library-sort"
      ref={root}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.preventDefault();
          e.stopPropagation();
          close();
          return;
        }
        const count = sortModes.length;
        const i = items.current.findIndex((item) => item === e.target);
        const next =
          e.key === 'ArrowDown'
            ? (i + 1) % count
            : e.key === 'ArrowUp'
              ? i < 0
                ? count - 1
                : (i + count - 1) % count
              : e.key === 'Home'
                ? 0
                : e.key === 'End'
                  ? count - 1
                  : null;
        if (next === null) return;
        e.preventDefault();
        if (open) items.current[next]?.focus();
        else show(next);
      }}
    >
      <button
        type="button"
        id="library-sort"
        ref={trigger}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? 'library-sort-options' : undefined}
        aria-label={tr('Sortuj według') + ' · ' + tr(choices[value].label)}
        onClick={() => (open ? close() : show())}
      >
        <ArrowDownWideNarrow size={17} aria-hidden />
        {tr(choices[value].label)}
        <ChevronDown size={15} aria-hidden />
      </button>
      {open && (
        <div id="library-sort-options" role="menu" aria-label={tr('Sortuj według')}>
          <div className="sort-caption">{tr('Sortuj według')}</div>
          {sortModes.map((mode, index) => {
            const { icon: Icon, label } = choices[mode];
            return (
              <button
                key={mode}
                ref={(el) => {
                  items.current[index] = el;
                }}
                type="button"
                role="menuitemradio"
                aria-checked={mode === value}
                data-sort={mode}
                tabIndex={-1}
                onClick={() => {
                  onChange(mode);
                  close();
                }}
              >
                <Icon size={16} aria-hidden />
                {tr(label)}
                {mode === value && <Check size={16} strokeWidth={2.5} aria-hidden />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
