import { useEffect, useRef, useState } from 'react';
import { FolderOpen, Gamepad2, X } from 'lucide-react';
import { localizeError, tr } from '../i18n';
import { SteamIcon } from './Steam';
import type { LaunchOptions, SteamAPI, SteamGame, SteamLaunch } from './types';

type Props = {
  game: SteamGame;
  api: SteamAPI;
  save: (id: number, value: SteamLaunch) => Promise<void>;
  close: () => void;
  forStream?: boolean;
};
function readable(error: unknown) {
  return localizeError(error).replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, '');
}
export function SteamLaunchDialog({ game, api, save, close, forStream = false }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [current, setCurrent] = useState<LaunchOptions>();
  const [draft, setDraft] = useState<SteamLaunch>();
  const [progress, setProgress] = useState<'choose' | 'save'>();
  const [error, setError] = useState('');
  const id = game.appId;
  const linux = game.native === 'linux';
  const direct = forStream || draft?.mode === 'direct';
  const changed =
    current &&
    draft &&
    (current.mode !== draft.mode ||
      current.withSteam !== draft.withSteam ||
      (direct && (current.exe !== draft.exe || current.proton !== draft.proton)));
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    let ignore = false;
    api
      .launchOptions(id)
      .then((state) => {
        if (ignore) return;
        setCurrent(state);
        setDraft({ mode: state.mode, exe: state.exe, proton: state.proton, withSteam: state.withSteam });
      })
      .catch((e) => {
        if (!ignore) setError(readable(e));
      });
    return () => {
      ignore = true;
      element.close();
    };
  }, [api, id]);
  async function choose() {
    if (!draft || progress) return;
    setProgress('choose');
    setError('');
    try {
      const exe = await api.chooseProgram(id);
      if (exe) setDraft({ ...draft, exe });
    } catch (e) {
      setError(readable(e));
    } finally {
      setProgress(undefined);
    }
  }
  const blocked = !!progress || game.playing || !!game.tracking;
  const incomplete = direct && (!draft?.exe || (!linux && !draft.proton));
  async function submit() {
    if (!draft || !changed || blocked || incomplete) return;
    setProgress('save');
    setError('');
    try {
      await save(id, { ...draft, configureStream: forStream });
      close();
    } catch (e) {
      setError(readable(e));
      setProgress(undefined);
    }
  }
  return (
    <dialog
      className="cat-dialog launch-dialog"
      ref={dialog}
      aria-labelledby="launch-heading"
      onCancel={(e) => {
        e.preventDefault();
        if (!progress) close();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <header>
          <h2 id="launch-heading">{forStream ? tr('Proton do transmisji') : tr('Sposób uruchamiania')}</h2>
          <button
            type="button"
            className="cat-icon"
            onClick={close}
            disabled={!!progress}
            aria-label={tr('Zamknij')}
          >
            <X size={18} />
          </button>
        </header>
        <p className="launch-title">{game.name}</p>
        {draft && current ? (
          <>
            {game.native && !forStream ? (
              <label className={'launch-route native-client' + (draft.withSteam ? ' chosen' : '')}>
                <input
                  type="checkbox"
                  name="withSteam"
                  checked={!!draft.withSteam}
                  disabled={blocked}
                  onChange={(event) => {
                    setError('');
                    setDraft({ ...draft, withSteam: event.target.checked });
                  }}
                />
                <span>
                  <strong>
                    <SteamIcon size={17} />
                    {tr('Steam w tle')}
                  </strong>
                  <small>
                    {tr(
                      'Dla gier wymagających Steam. WineRift użyje działającego klienta lub uruchomi go po cichu. Steam może poprosić o zalogowanie.'
                    )}
                  </small>
                </span>
              </label>
            ) : game.native ? (
              <p>
                {linux
                  ? tr('Wybierz program Linux z folderu tej gry.')
                  : tr('WineRift Native uruchomi grę przez Proton.')}
              </p>
            ) : forStream ? (
              <p>
                {tr(
                  'Transmisja używa ustawień trybu bezpośredniego. Sposób uruchamiania na komputerze pozostanie bez zmian.'
                )}
              </p>
            ) : (
              <fieldset disabled={blocked}>
                <legend>{tr('Po kliknięciu „Graj”')}</legend>
                {(['steam', 'direct'] as const).map((mode) => (
                  <label className={'launch-route' + (draft.mode === mode ? ' chosen' : '')} key={mode}>
                    <input
                      type="radio"
                      name="route"
                      value={mode}
                      checked={draft.mode === mode}
                      onChange={() => {
                        setError('');
                        setDraft({ ...draft, mode });
                      }}
                    />
                    <span>
                      <strong>
                        {mode === 'steam' ? <SteamIcon size={17} /> : <Gamepad2 size={17} />}
                        {mode === 'steam' ? tr('Steam w tle') : tr('Bezpośrednio przez Proton')}
                      </strong>
                      <small>
                        {mode === 'steam'
                          ? tr(
                              'Steam obsługuje czas gry, osiągnięcia i chmurę. Może pokazać okno logowania lub aktualizacji.'
                            )
                          : tr('Dla gier działających bez klienta Steam. Gra może sama uruchomić klienta.')}
                      </small>
                    </span>
                  </label>
                ))}
              </fieldset>
            )}
            {direct && (
              <div className="direct-program">
                {!linux && (
                  <label>
                    {tr('Wersja Protona')}
                    <select
                      disabled={blocked}
                      value={draft.proton}
                      onChange={(e) => setDraft({ ...draft, proton: e.target.value })}
                    >
                      <option value="">
                        {current.runtimes.length ? tr('Wybierz Protona') : tr('Nie wykryto Protona')}
                      </option>
                      {current.runtimes.map((r) => (
                        <option key={r.path} value={r.path}>
                          {r.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <button
                  className="cat-button pick-game-exe"
                  type="button"
                  onClick={choose}
                  disabled={blocked}
                >
                  <FolderOpen size={16} />
                  <span>{draft.exe || (linux ? tr('Wybierz program…') : tr('Wybierz plik EXE…'))}</span>
                </button>
                <p>
                  {game.native && !forStream
                    ? draft.withSteam
                      ? tr('Gra wystartuje z obecnego folderu. Nie trzeba ponownie pobierać jej w Steam.')
                      : tr(
                          'WineRift uruchomi grę samodzielnie. Jeśli gra prosi o uruchomienie przez Steam, włącz „Steam w tle”.'
                        )
                    : linux
                      ? tr('Gra może wymagać zainstalowanego klienta Steam.')
                      : tr(
                          'Proton uruchomi grę bez Firejail. Gra lokalna w trybie bezpośrednim i transmisja korzystają z tego samego osobnego folderu Protona. Zapisy ze Steam mogą być niedostępne, a Steam może nie naliczyć czasu gry.'
                        )}
                </p>
              </div>
            )}
            {!forStream && !game.native && <p>{tr('WineRift mierzy własne sesje w obu trybach.')}</p>}
          </>
        ) : (
          !error && <p role="status">{tr('Sprawdzanie…')}</p>
        )}
        {error && (
          <p role="alert" className="launch-error">
            {error}
          </p>
        )}
        <footer>
          {changed && <small>{tr('Niezapisane zmiany')}</small>}
          <button className="cat-button" type="button" onClick={close} disabled={!!progress}>
            {tr('Anuluj')}
          </button>
          <button className="cat-button primary" type="submit" disabled={blocked || !changed || incomplete}>
            {progress === 'save' ? tr('Zapisywanie…') : tr('Zapisz')}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
