import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeftRight,
  Check,
  HardDrive,
  MemoryStick,
  RefreshCw,
  Gamepad2,
  Usb,
  Wifi,
  X,
} from 'lucide-react';
import type { Game } from './desktop';
import type { Connection, Presence, Transport } from './RetroidConnection';
import type { Apk } from './AndroidPackage';
import { localizeError, type Language } from './i18n';
import { playDuration } from './playStatsData';
import './retroid.css';

type Volume = { id: string; free: number; unit: number };
type Device = {
  model: string;
  game: string;
  installed: string | null;
  bytes: number;
  files: number;
  reshade: boolean;
  addon: boolean;
  hasReport: boolean;
  moving: boolean;
  canFinish: boolean;
  volumes: Volume[];
  source?: { folder: string; exe: string; token: string };
};
type Save = { size: number; modified: number; hash: string } | null;
type Choice = 'pc' | 'rp' | 'skip';
type Row = { path: string; pc: Save; rp: Save; action: 'pc' | 'rp' | 'conflict' | 'ambiguous' | 'equal' };
type Choices = Record<string, Choice>;
type Plan = {
  rows: Row[];
  token: string;
  sessions: { startedAt: number; seconds: number }[];
  pcSeconds: number;
  newSeconds: number;
};
type Report = {
  session: string;
  status: string;
  stage: string;
  shaders: string[];
  title: boolean;
  issues: string[];
  path: string;
};
type Result = { seconds: number; copied: number; backup: string | null; warning?: string };

function fullCopyBytes(device: Device, volume: Volume) {
  const reserve = volume.id === 'internal' ? 2 * 1024 ** 3 : 256 * 1024 ** 2;
  return device.bytes + device.files * volume.unit + reserve;
}

export interface RetroidApi {
  status(): Promise<Presence>;
  installApk(token: string): Promise<Apk>;
  pair(): Promise<void>;
  forget(): Promise<void>;
  inspect(id: string, transport: Transport): Promise<Device>;
  transfer(
    id: string,
    request: { storage: string; reshade: boolean; move: boolean; source?: string },
    progress: (line: string) => void
  ): Promise<Device>;
  finish(id: string, storage: string): Promise<Device>;
  plan(id: string, transport: Transport): Promise<Plan>;
  report(id: string): Promise<Report>;
  reveal(id: string, session: string): Promise<void>;
  sync(id: string, request: { token: string; choices: Choices; transport: Transport }): Promise<Result>;
}

export function retroidMode(game: Game) {
  if (game.executable) return 'copy';
  if (game.launchScript) return game.steam?.appId === 3259780 ? 'sync' : 'copy';
}

export function RetroidButton({
  game,
  language,
  running,
  onOpen,
}: {
  game: Game;
  language: Language;
  running: boolean;
  onOpen: () => void;
}) {
  const label = (pl: string, en: string) => (language === 'pl' ? pl : en);
  const syncOnly = retroidMode(game) === 'sync';
  return (
    <button
      className="retroid-open"
      aria-label="Android"
      disabled={running}
      aria-haspopup="dialog"
      title={
        syncOnly
          ? label('Synchronizuj postęp i czas gry', 'Sync progress and playtime')
          : label(
              'Kopiuj na Androida lub synchronizuj zapisy i czas gry',
              'Copy to Android or sync saves and playtime'
            )
      }
      onClick={onOpen}
    >
      <Gamepad2 size={16} aria-hidden="true" />
      <span>Android</span>
    </button>
  );
}

export function RetroidPanel({
  copy,
  onClose,
  game,
  api,
  connection,
  language,
  running,
  refresh,
}: {
  copy: boolean;
  onClose: () => void;
  game: Game;
  api: RetroidApi;
  connection: Connection;
  language: Language;
  running: boolean;
  refresh: () => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [copying, setCopying] = useState(copy);
  const [transport, setTransport] = useState<Transport>('usb');
  const { presence, update } = connection;
  const wifi = transport === 'wifi';
  const resonance = game.steam?.appId === 3259780;
  const syncOnly = retroidMode(game) === 'sync';
  const [device, setDevice] = useState<Device>();
  const disconnected = !!device && !presence[transport];
  const [selected, select] = useState('');
  const [shade, setShade] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [plan, setPlan] = useState<Plan>();
  const [report, setReport] = useState<Report>();
  const [choices, setChoices] = useState<Choices>({});
  const [tested, setTested] = useState(false);
  const [backup, setBackup] = useState('');
  const label = (pl: string, en: string) => (language === 'pl' ? pl : en);
  const locale = label('pl-PL', 'en-GB');
  const fileCount = (count: number) => {
    const plural = new Intl.PluralRules(locale).select(count);
    const unit =
      plural === 'one' ? label('plik', 'file') : label(plural === 'few' ? 'pliki' : 'plików', 'files');
    return count.toLocaleString(locale) + ' ' + unit;
  };
  const volume = (id: string) =>
    id === 'internal'
      ? label('Pamięć wewnętrzna', 'Internal storage')
      : label('Karta SD', 'SD card') + ' · ' + id;
  const size = (bytes: number) => {
    const unit = bytes >= 1024 ** 3 ? 3 : bytes >= 1024 ** 2 ? 2 : bytes >= 1024 ? 1 : 0;
    return (
      (bytes / 1024 ** unit).toLocaleString(locale, { maximumFractionDigits: 2 }) +
      ' ' +
      ['B', 'KiB', 'MiB', 'GiB'][unit]
    );
  };
  const move = !!device?.installed && selected !== device.installed;
  const destination = device?.volumes.find((v) => v.id === selected);
  const estimate = device && destination && !device.installed ? fullCopyBytes(device, destination) : 0;
  const percent = /^\s*(\d{1,3}(?:\.\d+)?)%/.exec(busy)?.[1];
  const saveInfo = (save: Save) =>
    save ? (
      <span title={'SHA-256 · ' + save.hash}>
        {new Date(save.modified * 1000).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'medium' })}
        <small>
          {size(save.size)} · {save.hash.slice(0, 8)}
        </small>
      </span>
    ) : (
      <span>—</span>
    );

  async function work(status: string, action: () => Promise<void>) {
    if (busy) return;
    setBusy(status);
    setReport(undefined);
    setDone('');
    setError('');
    setBackup('');
    try {
      await action();
    } catch (e) {
      setError(localizeError(e));
    } finally {
      setBusy('');
    }
  }

  function showDevice(next: Device) {
    setDevice(next);
    if (next.installed) setCopying(false);
    select(next.installed ?? next.volumes.find((v) => v.free >= fullCopyBytes(next, v))?.id ?? 'internal');
    setShade(false);
    setTested(false);
  }

  function inspect(requested?: Transport) {
    setPlan(undefined);
    setDevice(undefined);
    void work(label('Sprawdzam połączenie z konsolą…', 'Checking console connection…'), async () => {
      const status = await update();
      const channel = requested ?? (status.usb ? 'usb' : status.wifi || status.paired ? 'wifi' : 'usb');
      setTransport(channel);
      if (!status[channel]) {
        if (status.issue) throw new Error(status.issue);
        return;
      }
      showDevice(await api.inspect(game.id, channel));
    });
  }

  function pair() {
    void work(label('Paruję przez USB…', 'Pairing via USB…'), async () => {
      await api.pair();
      await update();
      setDone(
        label(
          'Sparowano WineRift. Możesz korzystać z Wi-Fi przy otwartej bibliotece na konsoli.',
          'WineRift paired. Use Wi-Fi while the console library is open.'
        )
      );
    });
  }

  function transfer() {
    void work(label('Przygotowuję pliki…', 'Preparing files…'), async () => {
      const next = await api.transfer(
        game.id,
        { storage: selected, reshade: !move && shade, move, source: device?.source?.token },
        setBusy
      );
      showDevice(next);
      setDone(
        move
          ? label(
              'Kopia zweryfikowana. Uruchom i zamknij grę na Androidzie, a potem odśwież ten widok.',
              'Copy verified. Launch and close the game on Android, then refresh this view.'
            )
          : label(
              'Pliki gry zweryfikowane. Wybierz Synchronizuj, aby porównać zapisy i czas gry.',
              'Game files verified. Select Sync to compare saves and playtime.'
            )
      );
    });
  }

  function getReport() {
    void work(
      label('Pobieram logi ostatniej sesji…', 'Collecting logs for the latest session…'),
      async () => {
        setReport(await api.report(game.id));
      }
    );
  }

  function compare() {
    setPlan(undefined);
    void work(label('Porównuję zapisy i sesje gry…', 'Comparing saves and sessions…'), async () => {
      const next = await api.plan(game.id, transport);
      setChoices(
        Object.fromEntries(
          next.rows.map((r) => [r.path, r.action === 'pc' || r.action === 'rp' ? r.action : 'skip'])
        )
      );
      setPlan(next);
    });
  }

  function sync() {
    if (!plan) return;
    void work(label('Zabezpieczam zapisy i synchronizuję…', 'Backing up saves and syncing…'), async () => {
      const result = await api.sync(game.id, { token: plan.token, choices, transport });
      setPlan(undefined);
      setBackup(result.backup ?? '');
      setDone(
        label('Zapisane pliki', 'Files written') +
          ' · ' +
          result.copied +
          '   ·   ' +
          label('Dodano do czasu gry', 'Added to playtime') +
          ' +' +
          playDuration(result.seconds)
      );
      setError(result.warning ?? '');
      await refresh();
    });
  }

  const finish = () =>
    void work(label('Sprawdzam obie kopie…', 'Verifying both copies…'), async () => {
      showDevice(await api.finish(game.id, selected));
      setDone(label('Zwolniono miejsce po poprzedniej kopii gry.', 'Removed the previous copy of the game.'));
    });

  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  useEffect(() => {
    inspect(copy ? 'usb' : undefined);
  }, []);

  const waitingForCable = copying && !device && !busy && !presence.usb;
  const wasWaiting = useRef(false);
  useEffect(() => {
    if (wasWaiting.current && presence.usb && !busy) inspect('usb');
    wasWaiting.current = waitingForCable;
  }, [waitingForCable, presence.usb, busy]);

  return createPortal(
    <dialog
      ref={dialog}
      className="retroid-panel retroid-game"
      aria-labelledby="retroid-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <header>
        <div className="retroid-badge">{wifi ? <Wifi size={23} /> : <Usb size={23} />}</div>
        <div>
          <small>
            {copying ? label('Kopiuj na Androida', 'Copy to Android') : 'WINERIFT'} · {wifi ? 'Wi-Fi' : 'USB'}
          </small>
          <h2 id="retroid-title">
            {device?.model || presence[transport] || 'Android'} <span> / {game.name}</span>
          </h2>
        </div>
        <button
          className="retroid-close"
          aria-label={label('Zamknij', 'Close')}
          disabled={!!busy}
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </header>
      <section>
        {!plan && !copying && (
          <div className="retroid-transport" role="group" aria-label={label('Połączenie', 'Connection')}>
            <button disabled={!!busy || !presence.usb} aria-pressed={!wifi} onClick={() => inspect('usb')}>
              <Usb size={16} /> USB {presence.usb && <span className="retroid-dot" data-online="true" />}
            </button>
            <button disabled={!!busy || !presence.wifi} aria-pressed={wifi} onClick={() => inspect('wifi')}>
              <Wifi size={16} /> Wi-Fi {presence.wifi && <span className="retroid-dot" data-online="true" />}
            </button>
            {!presence.paired && presence.usb && (
              <button disabled={!!busy} className="retroid-pair" onClick={pair}>
                {label('Sparuj Wi-Fi', 'Pair Wi-Fi')}
              </button>
            )}
            {presence.paired && presence.usb && !presence.wifi && (
              <small>
                {label(
                  'Otwórz bibliotekę na Androidzie, aby użyć Wi-Fi.',
                  'Open the Android library to use Wi-Fi.'
                )}
              </small>
            )}
          </div>
        )}
        {running && (
          <p className="retroid-alert" role="alert">
            {label('Zamknij grę na PC, aby kontynuować.', 'Close the game on the PC to continue.')}
          </p>
        )}
        {disconnected && !busy && (
          <p className="retroid-alert" role="status">
            {label(
              'Utracono połączenie. Połącz ponownie i odśwież podgląd.',
              'Connection lost. Reconnect and refresh the preview.'
            )}
          </p>
        )}
        {waitingForCable && (
          <div className="retroid-usb-guide" role="status">
            <Usb size={23} aria-hidden="true" />
            <div>
              <strong>
                {presence.apk?.state === 'install'
                  ? label('Zainstaluj WineRift na Androidzie', 'Install WineRift on Android')
                  : label('Podłącz urządzenie przez USB', 'Connect your device via USB')}
              </strong>
              <p>
                {presence.apk?.state === 'install'
                  ? label(
                      'Zamknij to okno, kliknij nazwę urządzenia na górnym pasku i wybierz „Zainstaluj APK”.',
                      'Close this window, click the device name in the top bar and choose “Install APK”.'
                    )
                  : label(
                      'Odblokuj konsolę, włącz debugowanie USB i zaakceptuj połączenie z komputerem. Stan aplikacji sprawdzisz na górnym pasku w sekcji Android.',
                      'Unlock the console, enable USB debugging and authorize this PC. Check the app status under Android in the top bar.'
                    )}
              </p>
              {presence.wifi && (
                <small>
                  {label(
                    'Przez Wi-Fi możesz synchronizować zapisy i czas gry.',
                    'Wi-Fi is available for syncing saves and playtime.'
                  )}
                </small>
              )}
            </div>
          </div>
        )}
        {!copying && !device && !busy && !presence.usb && !presence.wifi && (
          <p>
            {presence.paired
              ? label(
                  'Włącz ekran konsoli i otwórz bibliotekę WineRift w tej samej sieci co PC. Po wykryciu urządzenia wybierz Wi-Fi lub odśwież widok.',
                  'Wake the console and open the WineRift library on the same network as this PC. Choose Wi-Fi or refresh once the device is detected.'
                )
              : label(
                  'Podłącz urządzenie przez USB. Włącz debugowanie USB, odblokuj konsolę i zaakceptuj ten komputer. Na urządzeniu musi być zainstalowany WineRift Android w wersji debug.',
                  'Connect the device via USB. Enable USB debugging, unlock it and authorize this computer. Install the WineRift Android debug build first.'
                )}
          </p>
        )}
        {device && resonance && (
          <p>
            {label(
              'FF Resonance synchronizuje postęp i czas gry. Ustawienia i sterowanie zostają na każdym urządzeniu osobno.',
              'FF Resonance syncs progress and playtime. Settings and controls stay on each device.'
            )}
          </p>
        )}
        {device && !plan && (wifi || syncOnly) && (
          <>
            <div className="retroid-line">
              <strong>
                {device.installed
                  ? volume(device.installed)
                  : label('Brak tej gry na konsoli', 'Game missing on console')}
              </strong>
              {device.installed && <span>{size(device.bytes)}</span>}
            </div>
            <p>
              {device.installed
                ? label(
                    'Wybierz Synchronizuj, by porównać zapisy i czas gry. Pozostaw bibliotekę WineRift otwartą na Androidzie.',
                    'Select Sync to compare saves and playtime. Keep the WineRift library open on Android.'
                  )
                : label(
                    'Prześlij grę przez USB. Później jej zapisy i czas gry możesz synchronizować przez Wi-Fi.',
                    'Send this game over USB first. Then sync saves and playtime over Wi-Fi.'
                  )}
            </p>
            {wifi && (
              <small>
                {syncOnly
                  ? label('Podłącz USB, aby pobrać raporty.', 'Connect USB for reports.')
                  : label(
                      'Do przenoszenia gier i pobierania raportów podłącz USB.',
                      'Connect USB for transfers and reports.'
                    )}
              </small>
            )}
          </>
        )}
        {device && !plan && !wifi && !syncOnly && (
          <>
            <div className="retroid-line">
              <strong>
                {device.installed
                  ? label('Gra na urządzeniu', 'Installed on device')
                  : label('Wybierz miejsce na grę', 'Choose destination')}
              </strong>
              <span>
                {size(device.bytes)} · {fileCount(device.files)}
              </span>
            </div>
            <div
              className="retroid-volumes"
              role="group"
              aria-label={label('Pamięć docelowa', 'Destination')}
            >
              {device.volumes.map((v) => (
                <button
                  key={v.id}
                  disabled={!!busy || device.moving}
                  aria-pressed={selected === v.id}
                  onClick={() => {
                    select(v.id);
                    setDone('');
                  }}
                >
                  {v.id === 'internal' ? <HardDrive size={21} /> : <MemoryStick size={21} />}
                  <span>
                    {volume(v.id)}
                    <small>
                      {size(v.free)} {label('wolne', 'free')}{' '}
                      {device.installed === v.id && label('· tutaj jest gra', '· installed here')}
                    </small>
                    {!device.installed && v.free < fullCopyBytes(device, v) && (
                      <small className="retroid-alert">
                        {label('Za mało na pełną kopię', 'Not enough for a full copy')}
                      </small>
                    )}
                  </span>
                  {selected === v.id && <Check size={17} />}
                </button>
              ))}
            </div>
            {destination && destination.free < estimate && (
              <p className="retroid-alert" role="status">
                {language === 'pl'
                  ? 'Pełna kopia z rezerwą wymaga około ' +
                    size(estimate) +
                    '. Wybierz inny nośnik, zwolnij miejsce lub wznów przerwany transfer.'
                  : 'A full copy including reserve needs about ' +
                    size(estimate) +
                    '. Choose another destination, free up space or resume an interrupted transfer.'}
              </p>
            )}
            {device.source && !move && !device.moving && (
              <details className="retroid-source">
                <summary>
                  {label('Pliki z PC', 'Files from PC')} · {device.source.exe}
                </summary>
                <p className="retroid-copy">{device.source.folder}</p>
                {game.launchScript && (
                  <small>
                    {label(
                      'Kopiowane są pliki gry dla Windows. Skrypt startowy i środowisko z PC zostają na komputerze.',
                      'Only the Windows game files are copied. The PC launcher script and runtime stay on the computer.'
                    )}
                  </small>
                )}
              </details>
            )}
            {device.volumes.length === 1 && (
              <p>
                {label(
                  'Brak zamontowanej karty SD. Po włożeniu karty odśwież widok.',
                  'No mounted SD card. Insert a card and refresh.'
                )}
              </p>
            )}
            {device.moving ? (
              <>
                <p>
                  {label(
                    'Stara kopia pozostaje na miejscu do czasu przetestowania gry z nowej lokalizacji. Po wyjściu z gry odśwież widok.',
                    'The original stays until you test the new location. Refresh this view after closing the game.'
                  )}
                </p>
                {device.canFinish && (
                  <label>
                    <input
                      type="checkbox"
                      disabled={!!busy}
                      checked={tested}
                      onChange={(e) => setTested(e.target.checked)}
                    />
                    {label(
                      'Gra i zapisy działają. Usuń starą kopię po ponownej weryfikacji.',
                      'Game and saves work. Remove the original after verification.'
                    )}
                  </label>
                )}
              </>
            ) : move ? (
              <p>
                {label(
                  'Przeniesienie skopiuje grę, ustawienia i zapisy na urządzeniu. Poprzednią kopię będzie można usunąć dopiero po teście.',
                  'Move copies the game, settings and saves on the device. The original can be removed after testing.'
                )}
              </p>
            ) : (
              <>
                {device.addon ? (
                  <p>
                    {label(
                      'ReShade jest zainstalowany. Ustawienia konsoli zostaną zachowane.',
                      'ReShade is installed. Device settings will be kept.'
                    )}
                  </p>
                ) : (
                  device.reshade && (
                    <label>
                      <input
                        type="checkbox"
                        disabled={!!busy}
                        checked={shade}
                        onChange={(e) => setShade(e.target.checked)}
                      />
                      {label('Dołącz ReShade i preset z PC', 'Include ReShade and PC preset')}
                    </label>
                  )
                )}
                <p>
                  {label(
                    'Gra zostanie na PC. Zapisy i czas gry przeniesiesz osobno przyciskiem „Synchronizuj”.',
                    'The PC copy stays untouched. Transfer saves and playtime separately with Sync.'
                  )}
                </p>
              </>
            )}
          </>
        )}
        {plan && (
          <>
            <div className="retroid-line">
              <strong>{label('Podgląd synchronizacji', 'Sync preview')}</strong>
              <span>
                {label('Nowe sesje na Androidzie', 'New Android sessions')} · {plan.sessions.length}
              </span>
            </div>
            <div className="retroid-time">
              {label('Czas gry', 'Playtime')}{' '}
              <b>
                PC {playDuration(plan.pcSeconds)} + Android {playDuration(plan.newSeconds)}
              </b>
              <strong>= {playDuration(plan.pcSeconds + plan.newSeconds)}</strong>
            </div>
            <p>
              {label(
                'Przed nadpisaniem WineRift zachowa kopie obu wersji na PC. Konflikty domyślnie pomija. Czas gry zsynchronizuje niezależnie od wyboru plików.',
                'WineRift backs up both versions on the PC before overwriting. Conflicts are skipped by default. Playtime syncs independently of the file choices.'
              )}
            </p>
            {!plan.rows.length && (
              <p>{label('Brak zapisów w obsługiwanych folderach.', 'No saves in the supported folders.')}</p>
            )}
            {plan.rows.length > 0 && (
              <div className="retroid-grid">
                <div>
                  <small>{label('Zapis', 'Save')}</small>
                  <small>PC</small>
                  <small>Android</small>
                  <small>{label('Działanie', 'Action')}</small>
                </div>
                {plan.rows.map((row) => (
                  <div key={row.path}>
                    <span>
                      {row.path}
                      {row.action === 'conflict' && (
                        <small className="retroid-alert">
                          {label('Konflikt wersji', 'Version conflict')}
                        </small>
                      )}
                    </span>
                    {saveInfo(row.pc)}
                    {saveInfo(row.rp)}
                    {row.action === 'equal' ? (
                      <small>{label('Identyczne', 'Identical')}</small>
                    ) : row.action === 'ambiguous' ? (
                      <small className="retroid-alert">
                        {label('Różne kopie w profilu. Pominięto.', 'Profile copies differ. Skipped.')}
                      </small>
                    ) : (
                      <select
                        disabled={!!busy}
                        aria-label={row.path}
                        value={choices[row.path]}
                        onChange={(e) => setChoices({ ...choices, [row.path]: e.target.value as Choice })}
                      >
                        <option value="skip">{label('Pomiń', 'Skip')}</option>
                        {row.pc && <option value="pc">PC → Android</option>}
                        {row.rp && <option value="rp">Android → PC</option>}
                      </select>
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        )}
        {busy && (
          <div className="retroid-status" role="status">
            <progress
              max={100}
              value={percent ? Number(percent) : undefined}
              aria-label={label('Postęp', 'Progress')}
            />
            {busy}
          </div>
        )}
        {done && (
          <div className="retroid-status" role="status">
            {done}
          </div>
        )}
        {report && (
          <div className="retroid-status" role="status">
            <strong>
              {label('Ostatnia sesja', 'Latest session')} · {report.status} · {report.stage}
            </strong>
            {report.title && (
              <p>{label('Gra dotarła do ekranu tytułowego.', 'Game reached the title screen.')}</p>
            )}
            {!!report.shaders.length && <p>ReShade · {report.shaders.join(', ')}</p>}
            {!!report.issues.length && <p className="retroid-alert">{report.issues.join(' · ')}</p>}
            <p className="retroid-copy">{report.path}</p>
            <button
              onClick={() =>
                void api.reveal(game.id, report.session).catch((e) => setError(localizeError(e)))
              }
            >
              {label('Pokaż w folderze', 'Show in folder')}
            </button>
          </div>
        )}
        {backup && (
          <p className="retroid-copy">
            {label('Kopia na PC', 'PC backup')} · {backup}
          </p>
        )}
        {error && (
          <p className="retroid-alert" role="alert">
            {error}
          </p>
        )}
      </section>
      <footer>
        <button
          disabled={!!busy}
          onClick={
            plan
              ? compare
              : () => inspect(copying ? 'usb' : device && presence[transport] ? transport : undefined)
          }
        >
          <RefreshCw size={14} />
          {label('Odśwież', 'Refresh')}
        </button>
        {!plan && !wifi && device?.hasReport && (
          <button disabled={!!busy} onClick={getReport}>
            {label('Pobierz raport', 'Get report')}
          </button>
        )}
        <div />
        {plan ? (
          <>
            <button
              disabled={!!busy}
              onClick={() => {
                setPlan(undefined);
                setError('');
              }}
            >
              {label('Wróć', 'Back')}
            </button>
            <button disabled={!!busy || running || disconnected} className="retroid-action" onClick={sync}>
              {label('Zastosuj synchronizację', 'Apply sync')}
            </button>
          </>
        ) : (
          device && (
            <>
              {wifi || syncOnly ? null : device.moving ? (
                <button
                  disabled={!!busy || running || disconnected || !tested || !device.canFinish}
                  onClick={finish}
                >
                  {label('Usuń starą kopię', 'Remove original')}
                </button>
              ) : (
                <button
                  className={!device.installed || move ? 'retroid-action' : ''}
                  disabled={!!busy || running || disconnected}
                  onClick={transfer}
                >
                  {move
                    ? label('Przenieś grę', 'Move game')
                    : device.installed
                      ? label('Aktualizuj grę', 'Update game')
                      : label('Kopiuj na Androida', 'Copy to Android')}
                </button>
              )}
              {device.installed && !move && (
                <button
                  disabled={!!busy || running || disconnected}
                  className="retroid-action"
                  onClick={compare}
                >
                  <ArrowLeftRight size={16} />
                  {label('Synchronizuj', 'Sync')}
                </button>
              )}
            </>
          )
        )}
      </footer>
    </dialog>,
    document.body
  );
}
