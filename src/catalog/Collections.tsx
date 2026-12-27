import { useLayoutEffect, useRef, useState } from 'react';
import { Check, Folder, Heart, Plus, Rocket, Swords, Target, Trash2, X } from 'lucide-react';
import type { Catalog } from './useCatalog';
import { toggle } from './model';
import { colors, symbols, type Collection } from './types';
import { tr } from '../i18n';
const pictograms = {
  folder: Folder,
  target: Target,
  check: Check,
  heart: Heart,
  swords: Swords,
  rocket: Rocket,
};
const names = {
  folder: 'Folder',
  target: 'Cel',
  check: 'Ukończone',
  heart: 'Serce',
  swords: 'Miecze',
  rocket: 'Rakieta',
};
export function CollectionIcon({ collection: c }: { collection: Collection }) {
  const Icon = pictograms[c.symbol];
  return <Icon size={16} color={c.color} aria-hidden />;
}
export type CollectionRequest = { entryId?: string; editId?: string };
export function CollectionDialog({
  catalog,
  request,
  close,
}: {
  catalog: Catalog;
  request: CollectionRequest;
  close: () => void;
}) {
  const { shelves, save, byId } = catalog;
  const original = shelves.collections.find((c) => c.id === request.editId);
  const [editing, setEditing] = useState(!request.entryId || !shelves.collections.length);
  const [removing, setRemoving] = useState(false);
  const [draft, setDraft] = useState<Collection>(
    () =>
      original || {
        id: 'collection-' + crypto.randomUUID(),
        name: '',
        color: colors[0],
        symbol: symbols[0],
        ids: [],
      }
  );
  const [chosen, setChosen] = useState(() =>
    shelves.collections.filter((c) => request.entryId && c.ids.includes(request.entryId)).map((c) => c.id)
  );
  const ref = useRef<HTMLDialogElement>(null);
  const item = request.entryId ? byId.get(request.entryId) : null;
  const duplicate = shelves.collections.some(
    (c) => c.id !== draft.id && c.name.toLowerCase() === draft.name.trim().toLowerCase()
  );
  const [failed, setFailed] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useLayoutEffect(() => {
    if (editing) ref.current?.querySelector('input')?.focus();
  }, [editing]);
  function submit() {
    let collections = shelves.collections;
    if (removing) collections = collections.filter((c) => c.id !== draft.id);
    else if (editing) {
      if (duplicate || !draft.name.trim()) return;
      const next = { ...draft, name: draft.name.trim(), ids: item ? [item.id] : draft.ids };
      collections = original
        ? collections.map((c) => (c.id === draft.id ? next : c))
        : [...collections, next];
    }
    if (item) {
      const ids = new Set(chosen);
      if (editing) ids.add(draft.id);
      collections = collections.map((c) => {
        const members = new Set(c.ids);
        if (ids.has(c.id)) members.add(item.id);
        else members.delete(item.id);
        return { ...c, ids: [...members] };
      });
    }
    if (!save({ ...shelves, collections })) {
      setFailed(true);
      return;
    }
    if (removing) {
      const { page, filters } = catalog.view;
      catalog.change({
        page: page === draft.id ? 'all' : page,
        filters: filters.collection?.includes(draft.id) ? toggle(filters, 'collection', draft.id) : filters,
      });
    }
    close();
  }
  return (
    <dialog className="cat-dialog" ref={ref} onCancel={close} aria-labelledby="collection-heading">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <header>
          <h2 id="collection-heading">
            {removing
              ? tr('Usunąć kolekcję?')
              : original
                ? tr('Edytuj kolekcję')
                : editing
                  ? tr('Nowa kolekcja')
                  : tr('Dodaj do kolekcji')}
          </h2>
          <button type="button" className="cat-icon" aria-label={tr('Zamknij')} onClick={close}>
            <X size={18} />
          </button>
        </header>
        {item && <p className="collection-game">{item.name}</p>}
        {removing ? (
          <p>
            <strong>{draft.name}</strong> · {tr('Wszystkie gry pozostaną w bibliotece.')}
          </p>
        ) : editing ? (
          <>
            <label className="collection-name">
              {tr('Nazwa kolekcji')}
              <input
                placeholder={tr('np. Do ogrania')}
                value={draft.name}
                maxLength={60}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            </label>
            {duplicate && <p className="catalog-warning">{tr('Ta nazwa jest już zajęta.')}</p>}
            <div className="collection-choice">
              {colors.map((color) => (
                <button
                  type="button"
                  key={color}
                  aria-pressed={draft.color === color}
                  aria-label={tr('Kolor') + ' ' + color}
                  onClick={() => setDraft({ ...draft, color })}
                >
                  <i style={{ background: color }}>{draft.color === color && <Check size={15} />}</i>
                </button>
              ))}
            </div>
            <div className="collection-choice">
              {symbols.map((symbol) => {
                const Icon = pictograms[symbol];
                return (
                  <button
                    type="button"
                    key={symbol}
                    aria-pressed={draft.symbol === symbol}
                    aria-label={tr(names[symbol])}
                    onClick={() => setDraft({ ...draft, symbol })}
                  >
                    <Icon color={draft.color} size={20} />
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <>
            <div className="collection-pick">
              {shelves.collections.map((c) => (
                <label key={c.id}>
                  <CollectionIcon collection={c} />
                  <span>{c.name}</span>
                  <input
                    type="checkbox"
                    checked={chosen.includes(c.id)}
                    onChange={(e) =>
                      setChosen(e.target.checked ? [...chosen, c.id] : chosen.filter((k) => k !== c.id))
                    }
                  />
                </label>
              ))}
            </div>
            <button type="button" className="cat-button" onClick={() => setEditing(true)}>
              <Plus size={15} />
              {tr('Nowa kolekcja')}
            </button>
          </>
        )}
        {failed && <p role="alert">{tr('Nie udało się zapisać kolekcji.')}</p>}
        <footer>
          {original && !removing && (
            <button
              type="button"
              className="cat-icon danger"
              aria-label={tr('Usuń kolekcję')}
              onClick={() => setRemoving(true)}
            >
              <Trash2 size={16} />
            </button>
          )}
          <button
            type="button"
            className="cat-button"
            onClick={() => {
              if (removing) setRemoving(false);
              else if (item && editing && shelves.collections.length) setEditing(false);
              else close();
            }}
          >
            {tr('Anuluj')}
          </button>
          <button
            className={'cat-button ' + (removing ? 'danger' : 'primary')}
            type="submit"
            disabled={!removing && editing && (!draft.name.trim() || duplicate)}
          >
            {removing ? tr('Usuń kolekcję') : editing && !original ? tr('Utwórz') : tr('Zapisz')}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
