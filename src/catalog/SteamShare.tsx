import { createPortal } from 'react-dom';
import { useEffect, useRef, useState } from 'react';
import { Cast, Settings, X } from 'lucide-react';
import type { API } from '../desktop';
import type { useSharing } from '../StreamSharing';
import { receiverSummary } from '../StreamReceivers';
import { tr, localizeError } from '../i18n';
import type { SteamGame, SteamLaunch } from './types';
import { SteamLaunchDialog } from './SteamLaunchDialog';

type Props = {
  game: SteamGame;
  api: API;
  sharing: ReturnType<typeof useSharing>;
  save: (id: number, value: SteamLaunch) => Promise<void>;
};

export function SteamShare({ game, api, sharing, save }: Props) {
  const [screen, setScreen] = useState<'share' | 'settings'>();
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<{ configured: boolean; exe?: string; tool?: string }>();
  const [error, setError] = useState('');
  const key = 'steam:' + game.appId;
  const selected = sharing.ids.has(key);
  const available = game.state === 'installed' && game.runtime !== 'linux';
  const locked = !available || !!game.tracking || !!game.playing;
  const { snapshot, refresh } = sharing.receivers;
  useEffect(() => {
    if (screen !== 'share') return;
    void refresh();
    const node = dialog.current!;
    node.showModal();
    let active = true;
    setError('');
    setState(undefined);
    Promise.all([api.sharing!.configured(), available ? api.steamLibrary!.launchOptions(game.appId) : null])
      .then(([configured, profile]) => {
        if (active)
          setState({
            configured,
            exe: profile?.exe,
            tool: profile?.runtimes.find((r) => r.path === profile.proton)?.label,
          });
      })
      .catch((e) => {
        if (active) setError(localizeError(e));
      });
    return () => {
      active = false;
      node.close();
    };
  }, [api, game.appId, screen, available, refresh]);
  const ready = !!state?.tool && !!state.exe;
  const label = selected ? tr('Na liście do transmisji') : tr('Udostępnij przez Sunshine');
  if (!api.steamLibrary || !api.sharing || (!selected && game.runtime === 'linux')) return null;
  return (
    <>
      <button
        type="button"
        className="cast-toggle steam-share"
        aria-label={label}
        title={[label, receiverSummary(snapshot)].filter(Boolean).join(' · ')}
        aria-haspopup="dialog"
        aria-pressed={selected}
        onClick={() => setScreen('share')}
      >
        <Cast size={16} />
        <span>Streaming</span>
      </button>
      {createPortal(
        <>
          {screen === 'share' && (
            <dialog
              className="cat-dialog launch-dialog share-dialog"
              ref={dialog}
              aria-labelledby="share-heading"
              onCancel={(e) => {
                e.preventDefault();
                if (!sharing.busy) setScreen(undefined);
              }}
            >
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (sharing.busy || (!selected && (!ready || locked))) return;
                  if (await sharing.change(key, !selected)) setScreen(undefined);
                  else setError(tr('Nie udało się zmienić listy. Odśwież grę i spróbuj ponownie.'));
                }}
              >
                <header>
                  <h2 id="share-heading">{tr('Udostępnij przez Sunshine')}</h2>
                  <button
                    type="button"
                    className="cat-icon"
                    onClick={() => setScreen(undefined)}
                    disabled={sharing.busy}
                    aria-label={tr('Zamknij')}
                  >
                    <X size={18} />
                  </button>
                </header>
                <p className="launch-title">{game.name}</p>
                <p>
                  {tr(
                    'Gra działa na komputerze. Moonlight odbiera obraz i przesyła sterowanie. Transmisja wymaga gry działającej bez klienta Steam.'
                  )}
                </p>
                {state ? (
                  <>
                    <div className="share-route">
                      <Cast size={19} />
                      <div>
                        <strong>
                          {state.configured ? tr('Sunshine skonfigurowany') : tr('Lista lokalna')}
                        </strong>
                        <p>
                          {state.configured
                            ? tr('Wybrane gry widzą wszystkie urządzenia z dostępem w Sunshine.')
                            : tr(
                                'Możesz przygotować listę już teraz. Po skonfigurowaniu Sunshine wybrane gry zobaczą wszystkie urządzenia z dostępem.'
                              )}
                        </p>
                        {snapshot?.devices && <p className="share-receivers">{receiverSummary(snapshot)}</p>}
                      </div>
                    </div>
                    {available && (
                      <div className="share-route">
                        <Settings size={19} />
                        <div>
                          <strong>{ready ? state.tool : tr('Wybierz EXE i Protona')}</strong>
                          {ready && <p>{state.exe}</p>}
                          <p>
                            {tr(
                              'Osobny folder Protona może używać innych zapisów. WineRift zmierzy czas sesji.'
                            )}
                          </p>
                          {!selected && (
                            <button
                              type="button"
                              disabled={locked}
                              className="cat-button share-setup"
                              onClick={() => setScreen('settings')}
                            >
                              {ready ? tr('Zmień ustawienia') : tr('Skonfiguruj uruchamianie')}
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                    {locked && (
                      <p>
                        {tr('Do transmisji potrzebna jest zainstalowana, zaktualizowana i zamknięta gra.')}
                      </p>
                    )}
                  </>
                ) : (
                  !error && <p>{tr('Sprawdzanie…')}</p>
                )}
                {error && (
                  <p className="launch-error" role="alert">
                    {error}
                  </p>
                )}
                <footer>
                  <button
                    type="button"
                    className="cat-button"
                    disabled={sharing.busy}
                    onClick={() => setScreen(undefined)}
                  >
                    {tr('Anuluj')}
                  </button>
                  <button
                    type="submit"
                    className="cat-button primary"
                    disabled={sharing.busy || (!selected && (!ready || locked))}
                  >
                    {selected
                      ? tr('Usuń z listy')
                      : state?.configured
                        ? tr('Udostępnij')
                        : tr('Dodaj do listy')}
                  </button>
                </footer>
              </form>
            </dialog>
          )}
          {screen === 'settings' && (
            <SteamLaunchDialog
              game={game}
              api={api.steamLibrary}
              forStream
              save={async (id, draft) => {
                await save(id, draft);
                sharing.refresh();
              }}
              close={() => setScreen('share')}
            />
          )}
        </>,
        document.body
      )}
    </>
  );
}
