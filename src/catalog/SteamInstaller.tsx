import { useEffect, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  Check,
  ChevronRight,
  CircleAlert,
  FolderOpen,
  ShieldCheck,
  Monitor,
  QrCode,
  ScanLine,
  Minimize2,
  Trash2,
  X,
} from 'lucide-react';
import { tr, localizeError } from '../i18n';
import { NativeSize, SteamSizeTable } from './SteamSize';
import { SteamIcon } from './Steam';
import { SteamLaunchDialog } from './SteamLaunchDialog';
import { NativeDownload, NativeDownloadMini } from './NativeDownload';
import type { NativeOptions, NativePlatform, NativeProgress, SteamAPI, SteamGame } from './types';
import type { Catalog } from './useCatalog';
import './steam-install.css';

type Props = { steam: Catalog['steam']; api: SteamAPI; metadata: boolean };

function QR({ rows }: { rows: string[] }) {
  const path = rows
    .map((row, y) =>
      Array.from(
        row.matchAll(/1+/g),
        ({ index: x, 0: run }) => 'M' + x + ' ' + y + 'h' + run.length + 'v1h-' + run.length + 'z'
      ).join('')
    )
    .join('');
  return (
    <svg
      className="native-qr"
      viewBox={'0 0 ' + rows.length + ' ' + rows.length}
      shapeRendering="crispEdges"
      role="img"
      aria-label={tr('Kod QR logowania Steam')}
    >
      <rect width="100%" height="100%" fill="white" />
      <path d={path} fill="black" />
    </svg>
  );
}

function problem(code: string) {
  const errors: Record<string, string> = {
    access: tr('Steam nie przyznał dostępu do plików. Sprawdź konto i licencję gry.'),
    os: tr('Steam nie udostępnił plików dla tej platformy. Wybierz inną wersję.'),
    login: tr('Logowanie wygasło. Spróbuj ponownie, aby uzyskać nowy kod.'),
    tool: tr('Nie udało się pobrać lub uruchomić DepotDownloadera. Sprawdź połączenie i uprawnienia.'),
    integrity: tr('Suma kontrolna jest niezgodna. WineRift nie uruchomił pobranego narzędzia.'),
    folder: tr('Folder jest niedostępny lub zawiera inną instalację. Sprawdź dysk albo zmień lokalizację.'),
    space: tr('Za mało miejsca na dysku.'),
    qr: tr('Nie udało się odczytać kodu QR. Spróbuj ponownie.'),
    options: tr('Wybierz ponownie folder i wersję gry.'),
  };
  return errors[code] || tr('Pobieranie nie zostało ukończone. Sprawdź połączenie i spróbuj ponownie.');
}
function phaseText(progress: NativeProgress) {
  if (progress.phase === 'downloading' && !progress.total && progress.count && progress.count > 1)
    return tr('Pobieranie pakietu') + ' ' + progress.part + '/' + progress.count;
  return {
    tool: tr('Przygotowywanie DepotDownloadera…'),
    connecting: tr('Łączenie ze Steam…'),
    qr: tr('Zeskanuj kod w Steam Guard'),
    preparing: tr('Sprawdzanie plików gry…'),
    downloading: tr('Pobieranie plików gry'),
    finishing: tr('Kończenie instalacji…'),
    removing: tr('Przenoszenie do kosza…'),
  }[progress.phase];
}

function Installation({ api, steam, game, metadata }: Props & { game: SteamGame }) {
  const id = game.appId;
  const dialog = useRef<HTMLDialogElement>(null);
  const [options, setOptions] = useState<NativeOptions>();
  const [platform, setPlatform] = useState<NativePlatform>('windows');
  const [route, setRoute] = useState<'native' | 'client'>('native');
  const [step, setStep] = useState<
    'loading' | 'choose' | 'client' | 'pick' | 'discard' | 'install' | 'cancel' | 'done'
  >(steam.result.nativeJob === id ? 'install' : 'loading');
  const [progress, setProgress] = useState<NativeProgress>();
  const [error, setError] = useState('');
  const [remember, setRemember] = useState(true);
  const login = steam.result.downloadLogin;
  const saved = login === 'saved';
  const locked = login === 'locked';
  const reusable = saved || (remember && (login === 'ready' || login === 'failed'));
  const visible = steam.installFor === id;
  const running = step === 'install' || step === 'cancel';
  const partial = game.native && game.state === 'installing';
  const switching = step === 'pick' || step === 'discard' || step === 'client';
  const close = () => steam.setInstallFor(undefined);
  const dismissible = !switching && (!running || steam.result.nativeJob === id);
  const client = route === 'client' && !partial && !!options?.client;
  const qr = progress?.phase === 'qr' && step === 'install' && progress.rows;
  const nativeTitle =
    step === 'cancel' ? tr('Anulowanie…') : progress ? phaseText(progress) : tr('Łączenie ze Steam…');

  useEffect(() => {
    if (!visible) return;
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, [visible]);
  useEffect(() => {
    if (step !== 'loading') return;
    let ignore = false;
    api
      .installOptions(id, false)
      .then((value) => {
        if (ignore) return;
        setOptions(value);
        setPlatform(value.resume || (value.proton ? 'windows' : 'linux'));
      })
      .catch((e) => {
        if (!ignore) setError(localizeError(e));
      })
      .finally(() => {
        if (!ignore) setStep('choose');
      });
    return () => {
      ignore = true;
    };
  }, [api, id, step]);
  useEffect(() => {
    if (!running) return;
    let ignore = false;
    let timer: number;
    async function sync() {
      try {
        const value = await api.installStatus(id);
        if (ignore) return;
        if (value) setProgress(visible ? value : { ...value, rows: undefined });
        else if (steam.result.nativeJob === id) await steam.scan();
      } catch {
        // A missed update should not cancel the backend's download.
      } finally {
        if (!ignore) timer = window.setTimeout(sync, visible ? 500 : 1000);
      }
    }
    void sync();
    return () => {
      ignore = true;
      window.clearTimeout(timer);
    };
  }, [api, id, visible, running, steam.result.nativeJob, steam.scan]);

  async function start() {
    if (!options || step !== 'choose') return;
    setError('');
    steam.notify('');
    if (client) {
      setStep('client');
      if (await steam.clientInstall(id)) close();
      else {
        setStep('choose');
        setError(tr('Nie udało się otworzyć instalatora Steam.'));
      }
      return;
    }
    setStep('install');
    setProgress({ phase: 'tool' });
    try {
      const { outcome } = await api.installNative(id, platform, reusable);
      setProgress(undefined);
      await steam.scan();
      if (outcome === 'installed') {
        setStep('done');
        steam.notify(game.name + ' · ' + tr('Zainstalowano'));
        return;
      }
      if (outcome !== 'cancelled') {
        setError(problem(outcome));
        steam.notify(game.name + ' · ' + tr('Instalacja przerwana'));
      } else steam.notify(tr('Anulowano pobieranie.'));
      setStep('loading');
    } catch (e) {
      setProgress(undefined);
      setError(localizeError(e));
      setStep('choose');
    }
  }
  async function pick() {
    setStep('pick');
    setError('');
    try {
      setOptions(await api.installOptions(id, true));
    } catch (e) {
      setError(localizeError(e));
    } finally {
      setStep('choose');
    }
  }
  async function cancel() {
    if (step !== 'install') return;
    setStep('cancel');
    setProgress(undefined);
    try {
      await api.cancelInstall(id);
    } catch (e) {
      setStep('install');
      setError(localizeError(e));
    }
  }
  async function discard() {
    setStep('discard');
    try {
      if (await api.discardInstall(id)) {
        close();
        await steam.scan();
      }
    } catch (e) {
      setError(localizeError(e));
    } finally {
      setStep('choose');
    }
  }
  function dismiss() {
    if (!dismissible) return;
    if (running) setProgress((old) => (old ? { ...old, rows: undefined } : old));
    close();
  }
  if (!visible)
    return (
      <button
        className="native-mini"
        onClick={() => steam.setInstallFor(id)}
        title={game.name + ' · ' + nativeTitle}
      >
        {progress?.phase === 'qr' ? <QrCode size={20} /> : <ArrowDownToLine size={20} />}
        <NativeDownloadMini name={game.name} title={nativeTitle} progress={progress} />
        <ChevronRight size={17} />
      </button>
    );
  return (
    <dialog
      className="cat-dialog native-install"
      ref={dialog}
      aria-labelledby="install-title"
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
    >
      <header>
        <span className="native-emblem">
          <SteamIcon size={24} />
        </span>
        <div>
          <small>
            {running || step === 'done' || options?.resume ? 'WineRift Native' : tr('Instalacja gry')}
          </small>
          <h2 id="install-title" title={game.name}>
            {game.name}
          </h2>
        </div>
        <button
          type="button"
          className="cat-icon"
          disabled={!dismissible}
          onClick={dismiss}
          aria-label={running ? tr('Pobieraj w tle') : tr('Zamknij')}
        >
          {running ? <Minimize2 size={18} /> : <X size={19} />}
        </button>
      </header>
      <div className="native-body">
        {running ? (
          <div className={'native-transfer' + (qr ? ' with-qr' : '')}>
            {qr && <QR rows={qr} />}
            {qr ? (
              <div>
                <h3 role="status">{nativeTitle}</h3>
                <p>
                  {tr(
                    'Otwórz Steam na telefonie, wybierz Steam Guard i zeskanuj kod. Potwierdź tylko własne logowanie.'
                  )}
                </p>
                <p>
                  {reusable
                    ? tr(
                        'Sesja pobierania zostanie zaszyfrowana na tym komputerze. Usuniesz ją w ustawieniach konta Steam.'
                      )
                    : tr('Logowanie dotyczy tego pobrania. WineRift nie zapisze hasła ani kodu QR.')}
                </p>
              </div>
            ) : (
              <NativeDownload title={nativeTitle} progress={step === 'cancel' ? undefined : progress} />
            )}
          </div>
        ) : step === 'done' ? (
          <div className="native-done">
            <Check size={24} />
            <div>
              <h3>{tr('Gra jest zainstalowana')}</h3>
              {saved && <p>{tr('Zapamiętano logowanie do pobierania gier.')}</p>}
              <p>
                {game.needsSetup
                  ? tr('Wybierz program uruchamiający w ustawieniach gry.')
                  : tr('Możesz ją uruchomić z biblioteki WineRift.')}
              </p>
            </div>
          </div>
        ) : step === 'loading' ? (
          <p role="status">{tr('Sprawdzanie…')}</p>
        ) : (
          options && (
            <>
              {!options.resume && (
                <fieldset className="native-routes" disabled={switching}>
                  <legend>{tr('Wybierz sposób instalacji')}</legend>
                  {(['native', 'client'] as const).map((choice) => {
                    const isNative = choice === 'native';
                    return (
                      <label key={choice} className={'native-route' + (choice === route ? ' chosen' : '')}>
                        <input
                          type="radio"
                          name="install-mode"
                          value={choice}
                          checked={route === choice}
                          onChange={() => {
                            setError('');
                            setRoute(choice);
                          }}
                          disabled={!isNative && !options.client}
                        />
                        <span>
                          <strong>
                            {isNative ? <ScanLine size={17} /> : <SteamIcon size={17} />}
                            {isNative ? 'WineRift Native' : tr('Klient Steam')}
                          </strong>
                          <small>
                            {isNative
                              ? saved
                                ? tr('Pobieranie z zapamiętaną sesją Steam.')
                                : tr('Pobieranie w WineRift. Logowanie kodem QR.')
                              : options.client
                                ? tr('Instalacja i aktualizacje w aplikacji Steam.')
                                : tr('Nie wykryto klienta Steam.')}
                          </small>
                        </span>
                      </label>
                    );
                  })}
                </fieldset>
              )}
              {client ? (
                <>
                  <SteamSizeTable game={game} metadata={metadata} check={steam.checkSize} />
                  <p>
                    {tr(
                      'W Steam wybierzesz dysk i potwierdzisz instalację. Jeśli klient dopiero się uruchamia, poczekaj na zalogowanie.'
                    )}
                  </p>
                </>
              ) : (
                <>
                  <div className="native-platform">
                    <span>
                      <Monitor size={16} />
                      {tr('Wersja gry')}
                    </span>
                    {options.resume ? (
                      <strong>{options.resume === 'windows' ? 'Windows · Proton' : 'Linux'}</strong>
                    ) : (
                      <div>
                        {(['windows', 'linux'] as const).map((os) => (
                          <button
                            key={os}
                            type="button"
                            disabled={switching}
                            aria-pressed={platform === os}
                            data-os={os}
                            onClick={() => {
                              setPlatform(os);
                              setError('');
                            }}
                          >
                            {os === 'windows' ? 'Windows · Proton' : 'Linux'}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="native-storage">
                    <NativeSize
                      game={game}
                      metadata={metadata}
                      check={steam.checkSize}
                      platform={platform}
                      free={options.free}
                      resume={!!options.resume}
                    />
                    <div className="native-target">
                      <FolderOpen size={18} aria-hidden="true" />
                      <div>
                        <strong title={options.install}>{options.install}</strong>
                      </div>
                      {!options.resume && (
                        <button
                          className="cat-button native-choose"
                          disabled={switching}
                          onClick={() => void pick()}
                        >
                          {tr('Zmień')}
                        </button>
                      )}
                    </div>
                  </div>
                  {game.canNative && login && (
                    <div className="download-login">
                      {saved || locked ? (
                        <>
                          <span>
                            <ShieldCheck size={16} />
                            {saved
                              ? tr('Logowanie do pobierania zapisane')
                              : tr('Magazyn kluczy jest zablokowany.')}
                          </span>
                          <button
                            type="button"
                            className="cat-button"
                            disabled={switching || !!steam.busy}
                            onClick={() => {
                              setRemember(false);
                              void steam.account('forget-download');
                            }}
                          >
                            {tr('Zapomnij logowanie')}
                          </button>
                        </>
                      ) : login === 'single' ? (
                        <span>{tr('Jednorazowy QR. Brak bezpiecznego magazynu sesji.')}</span>
                      ) : (
                        <label>
                          <input
                            type="checkbox"
                            checked={remember}
                            disabled={switching}
                            onChange={(event) => setRemember(event.target.checked)}
                          />
                          <span>{tr('Zapamiętaj logowanie do pobierania na tym komputerze')}</span>
                        </label>
                      )}
                    </div>
                  )}
                  <div className="native-hint">
                    <CircleAlert size={16} />
                    <div>
                      {options.resume && <p>{tr('WineRift sprawdzi pobrane pliki i wznowi instalację.')}</p>}
                      {!game.canNative && <p>{tr('Aby wznowić pobieranie, połącz konto z tą grą.')}</p>}
                      {!options.proton && platform === 'windows' && (
                        <p>{tr('Nie wykryto Protona. Przed grą zainstaluj go w ustawieniach WineRift.')}</p>
                      )}
                      <p>{tr('Jeśli gra wymaga Steam, włącz „Steam w tle” w ustawieniach gry.')}</p>
                      <p>{tr('Przy pierwszym użyciu WineRift pobierze DepotDownloader z GitHuba.')}</p>
                    </div>
                  </div>
                </>
              )}
            </>
          )
        )}
        {error && (
          <p role="alert" className="native-error">
            {error}
          </p>
        )}
        {login === 'failed' && !client && (
          <p role="status" className="native-error">
            {tr('Nie udało się zapamiętać logowania. Kolejne pobranie wymaga kodu QR.')}
          </p>
        )}
      </div>
      <footer>
        {running ? (
          <>
            <button
              className="cat-button danger native-cancel"
              title={tr('Anuluj pobieranie i zachowaj pobrane pliki')}
              disabled={
                step === 'cancel' || progress?.phase === 'finishing' || progress?.phase === 'removing'
              }
              onClick={() => void cancel()}
            >
              {tr('Anuluj pobieranie')}
            </button>
            <button className="cat-button native-background" disabled={!dismissible} onClick={dismiss}>
              <Minimize2 size={15} aria-hidden="true" />
              {tr('Pobieraj w tle')}
            </button>
          </>
        ) : step === 'done' ? (
          <>
            {game.needsSetup && (
              <button
                className="cat-button"
                onClick={() => {
                  close();
                  steam.setConfigureFor(id);
                }}
              >
                {tr('Ustawienia')}
              </button>
            )}
            <button className="cat-button primary" onClick={close}>
              {tr('Gotowe')}
            </button>
          </>
        ) : (
          <>
            {partial && (
              <button
                className="cat-icon danger"
                aria-label={tr('Usuń pobrane pliki')}
                title={tr('Usuń pobrane pliki')}
                disabled={step !== 'choose'}
                onClick={() => void discard()}
              >
                <Trash2 size={17} />
              </button>
            )}
            <button className="cat-button" onClick={dismiss} disabled={switching}>
              {tr('Anuluj')}
            </button>
            {!options && error ? (
              <button
                className="cat-button primary"
                onClick={() => {
                  setError('');
                  setStep('loading');
                }}
              >
                {tr('Spróbuj ponownie')}
              </button>
            ) : (
              <button
                type="button"
                className="cat-button primary native-start"
                disabled={!options || step !== 'choose' || (!client && !game.canNative)}
                onClick={() => void start()}
              >
                {client ? <SteamIcon size={16} /> : <ArrowDownToLine size={16} />}
                {client ? tr('Otwórz w Steam') : options?.resume ? tr('Wznów') : tr('Zainstaluj')}
              </button>
            )}
          </>
        )}
      </footer>
    </dialog>
  );
}

export function SteamInstaller({ api, steam, metadata }: Props) {
  const id = steam.installFor ?? steam.result.nativeJob;
  const target = id && steam.result.games.find((g) => g.appId === id);
  const setup = steam.configureFor && steam.result.games.find((g) => g.appId === steam.configureFor);
  return (
    <>
      {target && (
        <Installation api={api} steam={steam} game={target} metadata={metadata} key={target.appId} />
      )}
      {setup && (
        <SteamLaunchDialog
          api={api}
          game={setup}
          save={steam.saveLaunch}
          close={() => steam.setConfigureFor(undefined)}
        />
      )}
    </>
  );
}
