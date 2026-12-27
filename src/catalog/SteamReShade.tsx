import { useEffect, useState } from 'react';
import { Check, Copy, FolderOpen, RefreshCw } from 'lucide-react';
import { ReshadeSettings } from '../components/ReshadeSettings';
import type { API } from '../desktop';
import { tr, localizeError } from '../i18n';
import type { SteamGame, SteamEffects } from './types';

type Props = { game: SteamGame; api: API; update: () => Promise<void> };

export function SteamReShade({ game, api, update }: Props) {
  const backend = api.steamLibrary!;
  const [target, setTarget] = useState<SteamEffects>();
  const [choosing, setChoosing] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [copied, setCopied] = useState(false);
  const id = game.appId;
  const available = game.runtime !== 'linux' && ['installed', 'update'].includes(game.state);
  const locked = !!game.playing || !!game.tracking || game.state !== 'installed';
  useEffect(() => {
    if (!available) return;
    let active = true;
    setError('');
    setCopied(false);
    backend
      .effects(id, 'info')
      .then((result) => {
        if (active && result) setTarget(result);
      })
      .catch((e) => {
        if (active) setError(localizeError(e));
      });
    return () => {
      active = false;
    };
  }, [backend, id, revision, game.buildId, game.direct, game.library, available, locked]);
  async function choose() {
    setChoosing(true);
    setError('');
    try {
      const result = await backend.effects(id, 'choose');
      if (result) {
        setTarget(result);
        setCopied(false);
        await update();
      }
    } catch (e) {
      setError(localizeError(e));
    } finally {
      setChoosing(false);
    }
  }
  const refresh = () => {
    setRevision((n) => n + 1);
    void update();
  };
  if (!available)
    return <p>{tr('ReShade jest dostępny dla zainstalowanych gier Windows uruchamianych przez Proton.')}</p>;
  const key = target?.key;
  const rs = api.reshade;
  // Use an opaque main-process target for every operation. Only show the relative file name.
  const effectsApi = key && {
    ...rs,
    inspect: () => rs.inspect(key),
    applyPreset: (_: string, file: string) => rs.applyPreset(key, file),
    savePreset: (_: string, name: string) => rs.savePreset(key, name),
    install: (_: string, dll: string, shaders: string, confirmed: boolean, proxy?: 'dxgi.dll' | 'd3d9.dll') =>
      rs.install(key, dll, shaders, confirmed, proxy),
    remove: (_: string, confirmed: boolean) => rs.remove(key, confirmed),
  };
  const proxy = (target?.proxy || 'dxgi.dll').split('.')[0];
  const option = 'WINEDLLOVERRIDES="' + proxy + '=n,b" %command%';
  return (
    <section className="steam-rs">
      <div className="steam-rs-top">
        <header>
          <h2>ReShade</h2>
          {target && (
            <small className={target.installed ? 'found' : ''}>
              {target.installed ? tr('Wykryto') : tr('Nie wykryto')}
            </small>
          )}
          <button
            className="cat-icon"
            aria-label={tr('Odśwież')}
            title={tr('Odśwież')}
            disabled={choosing}
            onClick={refresh}
          >
            <RefreshCw size={15} />
          </button>
        </header>
        <p>
          {tr(
            'Wybierz właściwy plik gry, pomijając program startowy. Zmiany dotyczą wspólnych plików Steam. Używaj wyłącznie w grach, które na to pozwalają.'
          )}
        </p>
        <div className="steam-rs-file">
          <code>{target?.relative || (target ? tr('Nie wybrano pliku EXE') : tr('Sprawdzanie…'))}</code>
          <button className="cat-button" onClick={choose} disabled={choosing || locked}>
            <FolderOpen size={16} />
            {target?.relative ? tr('Zmień EXE') : tr('Wybierz plik EXE…')}
          </button>
        </div>
        {target?.installed && target.relative && (
          <>
            <p>
              {!target.managed &&
                tr('Zewnętrzna instalacja. Oryginalną kopię przywrócisz w jej instalatorze.')}
            </p>
            {target.expected !== undefined && (
              <p className="steam-rs-log">
                {target.stale
                  ? tr('Brak aktualnego logu ReShade.')
                  : tr('Efekty skompilowane') +
                    ' · ' +
                    target.compiled +
                    ' / ' +
                    target.expected +
                    '　' +
                    tr('Błędy') +
                    ' · ' +
                    target.errors}
                {target.overlay === 46 && '　' + tr('Menu') + ' · Delete'}
              </p>
            )}
            {game.direct ? (
              <p>
                {target.direct
                  ? tr(
                      'Przy starcie przez Proton WineRift ustawia bibliotekę ReShade dla rozpoznanych instalacji.'
                    )
                  : tr('Sprawdź, czy plik EXE w ustawieniach uruchamiania odpowiada wybranej grze.')}
              </p>
            ) : (
              <details className="steam-rs-option">
                <summary>{tr('Jak włączyć ReShade w Steam?')}</summary>
                <p>
                  {tr(
                    'Jeśli ReShade się nie włącza, sprawdź Właściwości gry w Steam i Opcje uruchamiania. Gdy pole jest puste, możesz wkleić poniższy wpis. Zachowaj własne polecenia i istniejące ustawienia DLL.'
                  )}
                </p>
                <div className="steam-rs-file">
                  <code>{option}</code>
                  <button
                    className="cat-button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(option);
                        setCopied(true);
                      } catch {
                        setError(tr('Zaznacz i skopiuj polecenie ręcznie.'));
                      }
                    }}
                  >
                    {copied ? <Check size={15} /> : <Copy size={15} />}
                    {copied ? tr('Skopiowano') : tr('Kopiuj')}
                  </button>
                </div>
              </details>
            )}
          </>
        )}
        {error && <p role="alert">{error}</p>}
        {locked && <p role="status">{tr('Zamknij grę i zakończ aktualizacje w Steam.')}</p>}
      </div>
      {key && effectsApi && (
        <fieldset className="steam-rs-settings" disabled={locked || choosing}>
          <ReshadeSettings
            key={key}
            api={effectsApi}
            game={{ id: key, name: game.name, executable: target.relative }}
            getScriptProfile={api.getScriptProfile}
            openEdit={choose}
            steam={{ preset: target.preset, onChange: refresh }}
          />
        </fieldset>
      )}
    </section>
  );
}
