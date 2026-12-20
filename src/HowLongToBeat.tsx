import { tr, localizeError } from './i18n';
import { useEffect, useState } from 'react';
import './updates.css';

export type HltbMatch = {
  id: string;
  name: string;
  mainStoryHours?: number;
  mainExtraHours?: number;
  completionistHours?: number;
  allStylesHours?: number;
  checkedAt?: string;
};
type Props = {
  enabled: boolean;
  gameId: string;
  gameName: string;
  match?: HltbMatch;
  search: (query: string) => Promise<HltbMatch[]>;
  choose: (match: HltbMatch) => Promise<void>;
  open: (url: string) => Promise<void>;
};

function duration(hours?: number) {
  return typeof hours === 'number' && Number.isFinite(hours) && hours > 0 ? `${hours} ${tr('godz.')}` : '—';
}
function checkedDate(value?: string) {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? undefined
    : date.toLocaleDateString(document.documentElement.lang === 'en' ? 'en-US' : 'pl-PL', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
}

export function HowLongToBeat({ enabled, gameId, gameName, match, search, choose, open }: Props) {
  const [query, setQuery] = useState(gameName),
    [items, setItems] = useState<HltbMatch[] | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  useEffect(() => {
    setQuery(gameName);
    setItems(null);
    setError('');
    setNotice('');
  }, [gameId, gameName]);
  async function find() {
    if (busy || query.trim().length < 2) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      setItems(await search(query.trim()));
    } catch (e) {
      setError(
        e instanceof Error
          ? localizeError(e)
          : tr('Nie można pobrać danych HowLongToBeat. Otwórz serwis i wybierz dopasowanie ręcznie.')
      );
    } finally {
      setBusy(false);
    }
  }
  async function select(item: HltbMatch) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await choose({ ...item, checkedAt: new Date().toISOString() });
      setItems(null);
      setNotice(
        document.documentElement.lang === 'en'
          ? `Saved data for “${item.name}”.`
          : `Zapisano dane dla „${item.name}”.`
      );
    } catch (e) {
      setError(localizeError(e));
    } finally {
      setBusy(false);
    }
  }
  async function openPage() {
    try {
      await open(`https://howlongtobeat.com/?q=${encodeURIComponent(gameName)}`);
    } catch (e) {
      setError(localizeError(e));
    }
  }
  return (
    <section className="updates-section hltb-section" aria-labelledby="hltb-heading">
      <header className="updates-section-heading">
        <div>
          <span className="updates-kicker">{tr('PLANOWANIE ROZGRYWKI')}</span>
          <h2 id="hltb-heading">{tr('Czas ukończenia')}</h2>
          <p>{tr('Szacunkowy czas na podstawie zgłoszeń graczy HowLongToBeat.')}</p>
        </div>
        <span className="updates-source hltb-source">HOWLONGTOBEAT</span>
      </header>
      {match ? (
        <>
          <div className="hltb-match">
            <div>
              <span className="updates-label">{tr('DOPASOWANA GRA')}</span>
              <strong>{match.name}</strong>
            </div>
            {enabled && (
              <button className="text-button" onClick={() => setItems([])}>
                {tr('Zmień dopasowanie')}
              </button>
            )}
          </div>
          <div className="hltb-times">
            {[
              [tr('Fabuła'), match.mainStoryHours],
              [tr('Fabuła i dodatki'), match.mainExtraHours],
              [tr('Ukończenie 100%'), match.completionistHours],
            ].map(([label, hours]) => (
              <article className="hltb-time-card" key={String(label)}>
                <span className="updates-label">{label}</span>
                <strong>{duration(hours as number | undefined)}</strong>
              </article>
            ))}
          </div>
          {checkedDate(match.checkedAt) && (
            <p className="hltb-checked">
              {tr('Ostatnio sprawdzono:')} {checkedDate(match.checkedAt)}
            </p>
          )}
        </>
      ) : (
        <div className="updates-empty hltb-empty">
          <span>◴</span>
          <p>{tr('Nie wybrano dopasowania HowLongToBeat.')}</p>
        </div>
      )}
      {enabled ? (
        <div className="hltb-search">
          <label htmlFor="hltb-search-input">{tr('Znajdź grę w HowLongToBeat')}</label>
          <div className="hltb-search-row">
            <input
              id="hltb-search-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void find();
              }}
              placeholder={tr('Wpisz tytuł gry')}
            />
            <button className="updates-button" disabled={busy || query.trim().length < 2} onClick={find}>
              {busy ? (
                <>
                  <span className="spinner" />
                  {tr('Szukam…')}
                </>
              ) : (
                tr('Szukaj')
              )}
            </button>
          </div>
        </div>
      ) : (
        <p>{tr('Automatyczne wyszukiwanie HowLongToBeat możesz włączyć w ustawieniach.')}</p>
      )}
      {busy && !items && (
        <div className="updates-skeleton hltb-skeleton">
          <i />
          <i />
        </div>
      )}
      {items && items.length > 0 && (
        <div className="hltb-results">
          <div className="updates-label">{tr('WYBIERZ WŁAŚCIWY TYTUŁ')}</div>
          {items.map((item) => (
            <button className="hltb-result" key={item.id} disabled={busy} onClick={() => void select(item)}>
              <span>
                <strong>{item.name}</strong>
                <small>
                  {duration(item.mainStoryHours)} · {tr('fabuła')}
                </small>
              </span>
              <b>{busy ? tr('Zapisywanie…') : tr('Wybierz　›')}</b>
            </button>
          ))}
        </div>
      )}
      {items?.length === 0 && (
        <p className="hltb-no-results">
          {tr('Brak wyników. Spróbuj krótszej nazwy albo sprawdź serwis bezpośrednio.')}
        </p>
      )}
      {error && (
        <p className="updates-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="updates-success" role="status">
          {notice}
        </p>
      )}
      <footer className="hltb-footer">
        <span>{tr('Kliknięcie otworzy wyszukiwarkę w przeglądarce i przekaże tytuł gry.')}</span>
        <button className="text-button" onClick={() => void openPage()}>
          {tr('Otwórz HowLongToBeat ↗')}
        </button>
      </footer>
    </section>
  );
}
