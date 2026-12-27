import { tr, localizeError } from './i18n';
import { useEffect, useRef, useState } from 'react';
import { Timer } from 'lucide-react';
import './updates.css';

export type HltbMatch = {
  id: string;
  name: string;
  releaseYear?: number;
  mainStoryHours?: number;
  mainExtraHours?: number;
  completionistHours?: number;
  allStylesHours?: number;
  checkedAt?: string;
};
export type Lookup = { loading?: boolean; items?: HltbMatch[]; issue?: string };
type Props = {
  lookup?: Lookup;
  children?: React.ReactNode;
  enabled: boolean;
  gameId: string;
  gameName: string;
  match?: HltbMatch;
  search: (query: string) => Promise<HltbMatch[]>;
  choose: (match: HltbMatch) => Promise<void>;
  open: (url: string) => Promise<void>;
};

function duration(hours?: number) {
  if (typeof hours !== 'number' || !Number.isFinite(hours) || hours <= 0) return '—';
  return hours.toLocaleString(document.documentElement.lang === 'en' ? 'en-GB' : 'pl-PL') + ' ' + tr('godz.');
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

export function hltbError(error: unknown) {
  const message = String(error);
  if (/HowLongToBeat (?:sent an HTML page|returned HTTP 40[13])/.test(message)) {
    return tr('Serwis nie udostępnił wyników aplikacji. Otwórz HowLongToBeat w przeglądarce.');
  }
  return tr('Nie udało się połączyć z HowLongToBeat. Spróbuj ponownie później.');
}

export function CompletionCard({
  match,
  lookup,
  onClick,
}: {
  match?: HltbMatch;
  lookup: Lookup;
  onClick: () => void;
}) {
  function summary() {
    if (match?.mainStoryHours) return duration(match.mainStoryHours) + ' · ' + tr('fabuła');
    if (match?.mainExtraHours) return duration(match.mainExtraHours) + ' · ' + tr('z dodatkami');
    if (match?.completionistHours) return duration(match.completionistHours) + ' · 100%';
    if (match?.allStylesHours) return duration(match.allStylesHours) + ' · ' + tr('średnio');
    if (match) return tr('Brak czasu w serwisie');
    if (lookup.loading) return tr('Wyszukiwanie…');
    if (lookup.issue) return tr('Sprawdź w serwisie');
    return lookup.items ? tr('Sprawdź dopasowanie') : tr('Brak danych');
  }
  return (
    <button className="overview-card completion-card" onClick={onClick}>
      <Timer className="overview-icon" aria-hidden="true" size={23} />
      <small>{tr('CZAS UKOŃCZENIA')}</small>
      <strong aria-live="polite">{summary()}</strong>
      <span>{match?.id === 'manual' ? tr('Wpisano ręcznie') : 'HowLongToBeat'}　↗</span>
    </button>
  );
}

export function HowLongToBeat({
  enabled,
  gameId,
  gameName,
  match,
  search,
  choose,
  open,
  lookup,
  children,
}: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState(gameName),
    [results, setItems] = useState<HltbMatch[] | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  useEffect(() => {
    setQuery(gameName);
    setItems(null);
    setError('');
    setNotice('');
  }, [gameId, gameName]);
  useEffect(() => {
    if (match?.id === 'manual') {
      setItems(null);
      setError('');
      setNotice('');
    }
  }, [match]);
  const items = results ?? (enabled && !match && !error && !busy ? lookup?.items : undefined);
  const searching = busy || !!lookup?.loading;
  async function find() {
    if (searching || query.trim().length < 2) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      setItems(null);
      setItems(await search(query.trim()));
    } catch (e) {
      setError(hltbError(e));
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
  const manual = match?.id === 'manual';
  const averagesOnly =
    match?.allStylesHours && !match.mainStoryHours && !match.mainExtraHours && !match.completionistHours;
  const failure = error || (!match && !results && !busy && lookup?.issue);
  async function openPage() {
    try {
      await open(`https://howlongtobeat.com/?q=${encodeURIComponent(query.trim() || gameName)}`);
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
          <p>
            {manual
              ? tr('Czasy zapisane ręcznie w tym profilu.')
              : tr('Szacunkowy czas na podstawie zgłoszeń graczy HowLongToBeat.')}
          </p>
        </div>
        <span className="updates-source hltb-source">{manual ? tr('Wpisano ręcznie') : 'HOWLONGTOBEAT'}</span>
      </header>
      {match ? (
        <>
          <div className="hltb-match">
            <div>
              <span className="updates-label">{manual ? tr('Twoja gra') : tr('DOPASOWANA GRA')}</span>
              <strong>{match.name}</strong>
            </div>
            {enabled && (
              <button
                className="text-button"
                onClick={() => {
                  input.current?.focus();
                  input.current?.select();
                }}
              >
                {manual ? tr('Znajdź grę w HowLongToBeat') : tr('Zmień dopasowanie')}
              </button>
            )}
          </div>
          <div className="hltb-times">
            {(averagesOnly
              ? [[tr('Wszystkie style gry'), match.allStylesHours]]
              : [
                  [tr('Fabuła'), match.mainStoryHours],
                  [tr('Fabuła i dodatki'), match.mainExtraHours],
                  [tr('Ukończenie 100%'), match.completionistHours],
                ]
            ).map(([label, hours]) => (
              <article className="hltb-time-card" key={String(label)}>
                <span className="updates-label">{label}</span>
                <strong>{duration(hours as number | undefined)}</strong>
              </article>
            ))}
          </div>
          {checkedDate(match.checkedAt) && (
            <p className="hltb-checked">
              {manual ? tr('Zapisano') : tr('Ostatnio sprawdzono:')} {checkedDate(match.checkedAt)}
            </p>
          )}
        </>
      ) : (
        !items &&
        !searching &&
        !failure &&
        enabled && (
          <div className="updates-empty hltb-empty">
            <span>◴</span>
            <p>{tr('Nie wybrano dopasowania HowLongToBeat.')}</p>
          </div>
        )
      )}
      {failure && (
        <p className="updates-error" role="alert">
          {failure}
        </p>
      )}
      {enabled ? (
        <div className="hltb-search">
          <label htmlFor="hltb-search-input">{tr('Znajdź grę w HowLongToBeat')}</label>
          <div className="hltb-search-row">
            <input
              id="hltb-search-input"
              maxLength={200}
              ref={input}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void find();
              }}
              placeholder={tr('Wpisz tytuł gry')}
            />
            <button className="updates-button" disabled={searching || query.trim().length < 2} onClick={find}>
              {searching ? (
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
      {searching && !items && (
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
                  {item.releaseYear ? item.releaseYear + ' · ' : ''}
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
      {children}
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
