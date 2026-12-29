import { useState } from 'react';
import { localizeError, tr } from './i18n';

export const offline = {
  configured: false,
  metadata: false,
  images: false,
  news: false,
  hltb: false,
  cache: false,
};
export type Preferences = typeof offline & { restricted?: boolean };
export type PrivacyAPI = {
  get(): Promise<Preferences & { root: string }>;
  save(prefs: Preferences): Promise<Preferences>;
  clear(): Promise<void>;
};
type Props = {
  artStatus: string;
  api: PrivacyAPI;
  value: Preferences;
  change: (prefs: Preferences) => void;
  clear: () => void;
};

export function Integrations({ artStatus, api, value, change, clear }: Props) {
  const [draft, setDraft] = useState(value);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const options = [
    [
      'metadata',
      tr('Metadane Steam'),
      tr(
        'Łączy tytuł z AppID w Steam. Na żądanie sprawdza rozmiar gry w SteamCMD.net po AppID. Grafiki włącz osobno poniżej.'
      ),
    ],
    [
      'images',
      tr('Okładki Steam'),
      tr('Automatycznie pobiera okładki po zapisaniu wyboru. Używa AppID lub adresu grafiki Steam.'),
    ],
    ['news', tr('Aktualizacje gier'), tr('Wysyła AppID do Steam w celu pobrania ogłoszeń wydawcy.')],
    [
      'hltb',
      'HowLongToBeat',
      tr(
        'Nieoficjalna integracja. Otwarcie gry bez dopasowania wysyła tytuł do HowLongToBeat. Wynik zapisuje się w bibliotece.'
      ),
    ],
    [
      'cache',
      tr('Pamięć podręczna na dysku'),
      tr(
        'Zapisuje wyniki wyszukiwania, dane gier i sklepów, grafiki i wiadomości Steam oraz odczyty skryptów i stanu ReShade. Wyłączenie usuwa wyniki i kopie list.'
      ),
    ],
  ] as const;
  async function apply(next?: Preferences) {
    setBusy(true);
    try {
      if (next) {
        const saved = await api.save(next);
        setDraft(saved);
        change(saved);
        setMessage(tr('Zapisano ustawienia.'));
      } else {
        await api.clear();
        for (const key of Object.keys(localStorage))
          if (key.startsWith('steam-news-v2:')) localStorage.removeItem(key);
        clear();
        setMessage(tr('Wyczyszczono pamięć podręczną. Zachowano lokalne okładki i dopasowania gier.'));
      }
    } catch (e) {
      setMessage(localizeError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={'settings-panel integrations' + (!value.configured ? ' first-choice' : '')}>
      <h2>{tr('Integracje zewnętrzne')}</h2>
      <p>
        {value.restricted
          ? tr(
              'Konta Steam, GOG i Epic Games połączysz w ustawieniach kont. W tej wersji wyszukiwanie metadanych, okładek i wiadomości Steam oraz czasów HowLongToBeat jest wyłączone.'
            )
          : tr(
              'Komputer łączy się bezpośrednio z poniższymi usługami. Widzą one Twój adres IP. Synchronizacją biblioteki zarządzasz osobno w sekcji „Konto Steam”.'
            )}
      </p>
      <div className="integration-options">
        {options
          .filter(([key]) => !value.restricted || key === 'cache')
          .map(([key, title, hint]) => (
            <label key={key}>
              <input
                type="checkbox"
                checked={draft[key]}
                disabled={busy}
                onChange={(e) => {
                  setDraft({ ...draft, [key]: e.target.checked });
                  setMessage('');
                }}
              />
              <span>
                {title}
                <small>
                  {value.restricted
                    ? tr(
                        'Zapisuje lokalnie listy gier połączonych kont, szczegóły gier i wyniki odczytów z dysku. Wyłączenie usuwa kopie list.'
                      )
                    : hint}
                </small>
              </span>
            </label>
          ))}
      </div>
      <p>
        {tr(
          'Dane Steam mogą być niepełne i są udostępniane bez gwarancji. Projekt jest niezależny od Valve. Linki zewnętrzne otwiera przeglądarka.'
        )}
      </p>
      <div className="privacy-actions">
        <button disabled={busy} className="updates-button" onClick={() => apply(draft)}>
          {tr('Zapisz wybór')}
        </button>
        {!value.restricted && (
          <button disabled={busy} className="secondary" onClick={() => apply(offline)}>
            {tr('Wyłącz te usługi')}
          </button>
        )}
        {value.configured && (
          <button className="text-button" disabled={busy} onClick={() => apply()}>
            {tr('Wyczyść pamięć podręczną')}
          </button>
        )}
      </div>
      {value.images && artStatus && <p role="status">{artStatus}</p>}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
