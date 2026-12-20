import { tr, localizeError } from './i18n';
import { useEffect, useRef, useState } from 'react';

export type SteamMatch = {
  appId: number;
  type?: string;
  name: string;
  headerImage: string;
  portraitImage?: string;
  heroImage?: string;
  steamUrl: string;
  steamDbUrl: string;
};
type Props = {
  images: boolean;
  initialQuery?: string;
  search: (query: string) => Promise<SteamMatch[]>;
  onChoose: (game: SteamMatch) => void;
};

export function SteamSearch({ images, initialQuery = '', search, onChoose }: Props) {
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<SteamMatch[]>([]);
  const [art, setArt] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!images) return;
    let cancelled = false;
    async function previews() {
      for (const game of results) {
        if (cancelled) return;
        if (!game.headerImage) continue;
        try {
          const src = await window.gameManager?.cacheSteamImage(game.headerImage, 'header');
          if (!cancelled && src) setArt((old) => ({ ...old, [game.headerImage]: src }));
        } catch {
          /* Results still work without artwork. */
        }
      }
    }
    void previews();
    return () => {
      cancelled = true;
    };
  }, [results, images]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lastQuery = useRef('');
  async function runSearch(value: string) {
    const term = value.trim();
    if (term.length < 2 || term.toLocaleLowerCase() === lastQuery.current.toLocaleLowerCase()) return;
    lastQuery.current = term;
    setBusy(true);
    setError('');
    setResults([]);
    try {
      const found = await search(term);
      setResults(
        [...found].sort(
          (a, b) =>
            Number(b.name.toLocaleLowerCase() === term.toLocaleLowerCase()) -
            Number(a.name.toLocaleLowerCase() === term.toLocaleLowerCase())
        )
      );
    } catch (e) {
      lastQuery.current = '';
      setError(localizeError(e));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    setQuery(initialQuery);
    if (initialQuery.trim().length >= 2) void runSearch(initialQuery);
  }, [initialQuery]);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    await runSearch(query);
  }
  return (
    <div className="steam-search">
      <h3>{tr('Połącz z grą Steam')}</h3>
      <form onSubmit={submit}>
        <input
          aria-label={tr('Szukaj w Steam')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={tr('Nazwa gry')}
        />
        <button disabled={busy || query.trim().length < 2}>{busy ? tr('Szukam…') : tr('Szukaj')}</button>
      </form>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {results.map((game) => (
        <button className="steam-result" key={game.appId} type="button" onClick={() => onChoose(game)}>
          {images && art[game.headerImage] && <img src={art[game.headerImage]} alt="" />}
          <span>
            {game.name}
            <small>
              AppID {game.appId} {tr('· wybierz, aby potwierdzić')}
            </small>
          </span>
        </button>
      ))}
      {!busy && !error && lastQuery.current && results.length === 0 && (
        <p>{tr('Nie znaleziono pasujących gier.')}</p>
      )}
    </div>
  );
}
