import { useLayoutEffect, useRef, useState } from 'react';
import { Check, SlidersHorizontal, X } from 'lucide-react';
import { tr } from '../i18n';
import type { Catalog } from './useCatalog';
import { type Group } from './types';
import { groups, selectEntries, toggle } from './model';
const labels: Record<Group, string> = {
  collection: 'Kolekcje',
  source: 'Źródło',
  status: 'Stan gry',
  time: 'Czas gry',
  feature: 'Funkcje',
  runtime: 'Środowisko',
  drive: 'Dysk',
};
const options: Record<Group, Record<string, string>> = {
  collection: { none: 'Bez kolekcji' },
  source: { wine: 'WineRift', steam: 'Steam', gog: 'GOG', epic: 'Epic Games' },
  status: {
    playing: 'Uruchomione',
    downloading: 'W trakcie instalacji',
    update: 'Dostępna aktualizacja',
    unavailable: 'Niedostępne',
  },
  time: {
    never: 'Nigdy nieuruchamiane',
    short: 'Poniżej 2 godzin',
    medium: '2–10 godzin',
    long: '10–50 godzin',
    longest: 'Powyżej 50 godzin',
  },
  feature: {
    favorite: 'Ulubione',
    reshade: 'Z ReShade',
    mods: 'Z aktywnymi modami',
    shared: 'Streaming',
  },
  runtime: { wine: 'Wine', proton: 'Proton', linux: 'Natywne Linux' },
  drive: {},
};
function caption(group: Group, value: string, catalog: Catalog) {
  if (group === 'collection' && value !== 'none')
    return catalog.shelves.collections.find((c) => c.id === value)?.name || tr('Kolekcje');
  if (group === 'drive') return value === '/' ? tr('Dysk systemowy') : value.split('/').at(-1) || value;
  return tr(options[group][value] || value);
}
export function ActiveFilters({ catalog }: { catalog: Catalog }) {
  const { view, change } = catalog;
  if (!Object.keys(view.filters).length) return null;
  return (
    <div className="filter-chips">
      {groups.flatMap(
        (group) =>
          view.filters[group]?.map((id) => (
            <button key={group + id} onClick={() => change({ filters: toggle(view.filters, group, id) })}>
              {caption(group, id, catalog)} <X size={12} />
            </button>
          )) || []
      )}
      <button className="reset-tags" onClick={() => change({ filters: {}, quick: 'all', query: '' })}>
        {tr('Wyczyść wszystko')}
      </button>
    </div>
  );
}
export function FilterPanel({ catalog }: { catalog: Catalog }) {
  const { view, entries, shelves, change, setFiltersOpen, inspecting } = catalog;
  const [draft, setDraft] = useState(view.filters);
  const ref = useRef<HTMLDialogElement>(null);
  const close = () => setFiltersOpen(false);
  useLayoutEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const { rows } = selectEntries(entries, { ...view, filters: draft }, shelves, catalog.language);
  const drives = [
    ...new Set([...entries.flatMap((g) => (g.drive ? [g.drive] : [])), ...(draft.drive || [])]),
  ].sort();
  return (
    <dialog
      className="cat-dialog filters-drawer"
      ref={ref}
      aria-labelledby="filter-title"
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current && e.clientX < ref.current!.getBoundingClientRect().left) close();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          change({ filters: draft });
          close();
        }}
      >
        <header>
          <SlidersHorizontal size={18} />
          <h2 id="filter-title">{tr('Filtry')}</h2>
          <button className="cat-icon" type="button" onClick={close} aria-label={tr('Zamknij')}>
            <X size={18} />
          </button>
        </header>
        <div className="filter-body">
          {groups.map((group) => {
            if (group === 'source' && ['wine', 'steam', 'gog', 'epic'].includes(view.page)) return null;
            const values =
              group === 'drive'
                ? drives
                : group === 'collection'
                  ? [...shelves.collections.map((c) => c.id), 'none']
                  : Object.keys(options[group]).filter(
                      (v) =>
                        draft[group]?.includes(v) ||
                        !(
                          (group === 'source' && !catalog.stores.enabled && ['epic', 'gog'].includes(v)) ||
                          (view.page === 'steam' && ['wine', 'mods'].includes(v)) ||
                          (view.page === 'wine' && v === 'linux')
                        )
                    );
            if (!values.length) return null;
            return (
              <fieldset key={group}>
                <legend>{tr(labels[group])}</legend>
                {values.map((v) => (
                  <label key={v} title={group === 'drive' ? v : undefined}>
                    <input
                      type="checkbox"
                      value={v}
                      checked={!!draft[group]?.includes(v)}
                      onChange={() => setDraft(toggle(draft, group, v))}
                    />
                    {caption(group, v, catalog)}
                  </label>
                ))}
              </fieldset>
            );
          })}
        </div>
        <footer>
          <button type="button" className="cat-button" onClick={() => setDraft({})}>
            {tr('Wyczyść')}
          </button>
          <button className="cat-button primary" type="submit">
            <Check size={16} />
            {tr('Pokaż wyniki')} · {inspecting ? '…' : rows.length}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
