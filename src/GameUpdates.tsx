import { tr, localizeError } from './i18n';
import { useEffect, useState } from 'react';
import {
  needsRefresh,
  latestRelease,
  readNewsCache,
  saveNewsCache,
  compareRelease,
  type SteamNewsItem,
} from './updates';
import './updates.css';

type Props = {
  enabled: boolean;
  cache: boolean;
  gameId: string;
  appId?: number;
  version?: string;
  source?: string;
  versionDate?: number;
  checkLocal: () => Promise<void>;
  onSave?: (value: string) => Promise<void>;
  steamBuild?: { id?: number; updated?: number; status: string };
  getNews: (appId: number) => Promise<SteamNewsItem[]>;
  openLink: (url: string) => Promise<void>;
};

function formatDate(timestamp: number) {
  return Number.isFinite(timestamp)
    ? new Date(timestamp * 1000).toLocaleDateString(
        document.documentElement.lang === 'en' ? 'en-US' : 'pl-PL',
        { day: 'numeric', month: 'long', year: 'numeric' }
      )
    : tr('Data nieznana');
}

export function GameUpdates({
  enabled,
  cache,
  gameId,
  appId,
  version,
  source,
  versionDate,
  checkLocal,
  onSave,
  steamBuild,
  getNews,
  openLink,
}: Props) {
  const [value, setValue] = useState(version ?? '');
  const [editing, setEditing] = useState(false);
  const [news, setNews] = useState<SteamNewsItem[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [newsError, setNewsError] = useState('');

  const [checked, setChecked] = useState(0);
  const [cached, setCached] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!editing) setValue(version ?? '');
  }, [gameId, version, editing]);
  useEffect(() => {
    let cancelled = false;

    setMessage('');
    setNewsError('');
    if (revision)
      void checkLocal().catch((e) => {
        if (!cancelled) setMessage(localizeError(e));
      });
    if (!enabled || !appId)
      return () => {
        cancelled = true;
      };
    const data = cache && readNewsCache(appId);
    if (data) {
      setNews(data.items);
      setChecked(data.checked);
      setCached(true);
      if (!revision && !needsRefresh(data.checked)) {
        setBusy(false);
        return;
      }
    }
    setBusy(true);
    getNews(appId)
      .then((items) => {
        if (cancelled) return;
        const checked = Date.now();
        setNews(items);
        setChecked(checked);
        setCached(false);
        if (cache) saveNewsCache(appId, items, checked);
      })
      .catch((e) => {
        if (!cancelled) {
          setCached(true);
          setNewsError(tr('Nie udało się pobrać wiadomości Steam: ') + localizeError(e));
        }
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [gameId, appId, revision, enabled, cache]);

  const release = latestRelease(news);
  const comparison = compareRelease(version, release?.windowsVersion || release?.publisherVersion);
  const status = {
    newer: release?.publisherVersion
      ? tr('Wydawca ogłosił nowszą wersję na Steam.')
      : tr('Wydawca ogłosił nowszą wersję Windows.'),
    equal: tr('Numery wersji są zgodne.'),
    ahead: tr('Lokalny numer jest wyższy niż w ogłoszeniu.'),
    unknown: tr('Nie można porównać wersji.'),
  }[comparison];
  const sourceLabel =
    source === 'manual'
      ? tr('Wpisano ręcznie')
      : source?.startsWith('Player.log')
        ? tr('Ostatnie uruchomienie') + ' · ' + source
        : source || tr('Zapis w bibliotece');
  const showDate = (ms: number) =>
    new Date(ms).toLocaleString(document.documentElement.lang === 'en' ? 'en-US' : 'pl-PL', {
      dateStyle: 'short',
      timeStyle: 'short',
    });
  async function save() {
    if (!onSave) return;
    setSaving(true);
    setMessage('');
    try {
      await onSave(value.trim());
      setEditing(false);
    } catch (e) {
      setMessage(localizeError(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="updates-section" aria-labelledby="game-version-heading">
      <header className="updates-section-heading">
        <div>
          <span className="updates-kicker">{tr('WERSJA I AKTUALIZACJE')}</span>
          <h2 id="game-version-heading">{tr('Wersja gry')}</h2>
          <p>
            {steamBuild
              ? tr('Instalacją i aktualizacjami gry zarządza klient Steam.')
              : tr('Sprawdź zapisaną wersję i najnowsze ogłoszenia ze Steam.')}
          </p>
        </div>
        <span className="updates-source">{appId ? 'STEAM' : tr('GRA LOKALNA')}</span>
      </header>
      <div className="version-grid">
        <article className="version-card">
          <span className="updates-label">{steamBuild ? 'STEAM BUILD ID' : tr('ZAINSTALOWANA WERSJA')}</span>
          {steamBuild ? (
            <>
              <strong className="version-value">{steamBuild.id || '—'}</strong>
              {release && <span className="version-explanation">{steamBuild.status}</span>}
              {steamBuild.updated && (
                <span className="version-explanation">
                  {tr('Ostatnia aktualizacja')} · {showDate(steamBuild.updated)}
                </span>
              )}
            </>
          ) : editing ? (
            <div className="version-edit">
              <input
                aria-label={tr('Wersja gry')}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                maxLength={100}
                placeholder={tr('np. 1.2.3')}
              />
              <button disabled={saving} onClick={save}>
                {saving ? tr('Zapisywanie…') : tr('Zapisz')}
              </button>
              <button
                className="quiet-button"
                disabled={saving}
                onClick={() => {
                  setValue(version ?? '');
                  setEditing(false);
                  setMessage('');
                }}
              >
                {tr('Anuluj')}
              </button>
            </div>
          ) : (
            <>
              <strong className="version-value">{version?.trim() || tr('Nie ustalono')}</strong>
              {version && (
                <span className="version-explanation">
                  {sourceLabel}
                  {versionDate ? ' · ' + showDate(versionDate) : ''}
                </span>
              )}
              <button className="text-button" onClick={() => setEditing(true)}>
                {version ? tr('Zmień wersję') : tr('Wpisz wersję ręcznie')}
              </button>
            </>
          )}
        </article>
        {steamBuild && !release ? (
          <article className="version-card">
            <span className="updates-label">{tr('Stan gry')}</span>
            <strong className="version-value">{steamBuild.status}</strong>
            <span className="version-explanation">{tr('Klient Steam')}</span>
          </article>
        ) : (
          <article className="version-card official-version">
            <span className="updates-label">
              {release?.publisherVersion
                ? tr('WERSJA OGŁOSZONA NA STEAM')
                : tr('OSTATNIE OGŁOSZENIE Z WERSJĄ WINDOWS')}
            </span>
            <strong className="version-value">
              {release?.windowsVersion || release?.publisherVersion || tr('Nie ustalono')}
            </strong>
            {release ? (
              <button
                className="text-button"
                onClick={() => void openLink(release.url).catch((e) => setMessage(localizeError(e)))}
              >
                {release.title} · {formatDate(release.date)} ↗
              </button>
            ) : (
              <span className="version-explanation">
                {tr('Steam nie podaje wiarygodnego numeru wersji dla każdej gry.')}
              </span>
            )}
          </article>
        )}
      </div>
      {editing && (
        <p className="version-explanation">
          {tr('Zapisz puste pole, aby przywrócić automatyczne wykrywanie wersji.')}
        </p>
      )}
      <div className="release-check" role="status">
        <strong>
          {steamBuild
            ? tr('Numer kompilacji Steam może różnić się od wersji podanej przez wydawcę.')
            : status}
        </strong>
        {!!checked && (
          <small>
            {cached ? tr('Zapisany wynik') : tr('Sprawdzono')} · {showDate(checked)}
          </small>
        )}
        {appId && (
          <button
            className="text-button"
            onClick={() =>
              void openLink('https://steamdb.info/app/' + appId + '/patchnotes/').catch((e) =>
                setMessage(localizeError(e))
              )
            }
          >
            SteamDB ↗
          </button>
        )}
      </div>
      <div className="updates-feed-head">
        <div>
          <h3>{tr('Aktualizacje Steam')}</h3>
          <p>{tr('Ogłoszenia wydawcy dotyczące tej gry.')}</p>
        </div>
        <button
          className="updates-button"
          disabled={busy || saving}
          onClick={() => setRevision((n) => n + 1)}
        >
          {busy ? (
            <>
              <span className="spinner" />
              {tr('Pobieranie…')}
            </>
          ) : (
            tr('Odśwież')
          )}
        </button>
      </div>
      {!enabled ? (
        <p className="version-explanation">
          {steamBuild
            ? tr('Ogłoszenia są wyłączone. Włącz „Aktualizacje gier” w ustawieniach integracji.')
            : tr('Aktualizacje Steam są wyłączone w ustawieniach.')}
        </p>
      ) : !appId ? (
        <div className="updates-empty">
          <span>↗</span>
          <p>{tr('Połącz grę z jej stroną Steam, aby pobierać ogłoszenia.')}</p>
        </div>
      ) : busy && !news ? (
        <div className="updates-skeleton" aria-label={tr('Ładowanie aktualizacji')}>
          <i />
          <i />
          <i />
        </div>
      ) : news && news.length === 0 ? (
        <div className="updates-empty">
          <span>◷</span>
          <p>{tr('Steam nie zwrócił ogłoszeń dla tej gry.')}</p>
        </div>
      ) : (
        news && (
          <div className="updates-feed">
            {news.map((item, index) => (
              <article className="update-entry" key={`${item.url}-${index}`}>
                <div className="update-entry-meta">
                  <span className="update-dot" />
                  <time>{formatDate(item.date)}</time>
                  {(item.windowsVersion || item.publisherVersion) && (
                    <span>
                      {item.windowsVersion ? 'Windows ' : 'Steam '}
                      {item.windowsVersion || item.publisherVersion}
                      {compareRelease(version, item.windowsVersion || item.publisherVersion) === 'newer'
                        ? ' · ' + tr('Nowsza wersja')
                        : ''}
                    </span>
                  )}
                </div>
                <button
                  className="update-title"
                  onClick={() => void openLink(item.url).catch((e) => setMessage(localizeError(e)))}
                >
                  <span className="update-title-text">{item.title}</span>
                  <span className="update-title-icon" aria-hidden="true">
                    ↗
                  </span>
                </button>
                {item.summary && <p>{item.summary}</p>}
              </article>
            ))}
          </div>
        )
      )}
      {enabled && (
        <aside className="updates-caveat">
          {tr(
            'Ogłoszenia mogą dotyczyć innej edycji lub gałęzi gry. Nie oznaczają same w sobie, że brakuje Ci aktualizacji.'
          )}
        </aside>
      )}
      {newsError && (
        <p className="updates-error" role="alert">
          {newsError}
        </p>
      )}
      {message && (
        <p className="updates-error" role="alert">
          {message}
        </p>
      )}
    </section>
  );
}
