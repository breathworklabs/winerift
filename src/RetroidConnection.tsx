import { useCallback, useEffect, useRef, useState } from 'react';
import { useWindowVisible } from './useWindowVisible';
import { createPortal } from 'react-dom';
import { Gamepad2, Link2, Link2Off, RefreshCw, Usb, Wifi, X } from 'lucide-react';
import { localizeError, type Language } from './i18n';
import type { RetroidApi } from './RetroidPanel';
import { AndroidPackage, type Apk } from './AndroidPackage';

export type Transport = 'usb' | 'wifi';
export type Presence = {
  usb: string | null;
  wifi: string | null;
  paired: boolean;
  issue: string | null;
  apk?: Apk;
};
const offline: Presence = { usb: null, wifi: null, paired: false, issue: null };

export function useRetroidConnection(api?: RetroidApi) {
  const visible = useWindowVisible();
  const [control, setControl] = useState<boolean>();
  const [presence, setPresence] = useState<Presence>(offline);
  const generation = useRef(0);
  const update = useCallback(async () => {
    if (!api) return offline;
    const sequence = ++generation.current;
    const status = await api.status().catch((e) => ({ ...offline, issue: localizeError(e) }));
    if (sequence === generation.current) {
      // A paired RP6 can start or stop a game even while the PC library is hidden.
      // Keep listening through transient failures, including a sleeping console.
      setControl((previous) => status.paired || !!status.wifi || (!!status.issue && !!previous));
      setPresence((prev) => (JSON.stringify(status) === JSON.stringify(prev) ? prev : status));
    }
    return status;
  }, [api]);
  const listen = visible || control !== false;
  useEffect(() => {
    if (!api || !listen) return;
    let stopped = false;
    let timer: number;
    async function poll() {
      await update();
      if (!stopped) timer = window.setTimeout(poll, 3500);
    }
    void poll();
    return () => {
      stopped = true;
      generation.current++;
      window.clearTimeout(timer);
    };
  }, [api, update, listen]);
  return { presence, update };
}

export type Connection = ReturnType<typeof useRetroidConnection>;

export function RetroidPresence({
  api,
  connection,
  language,
}: {
  api: RetroidApi;
  connection: Connection;
  language: Language;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState<'forget' | 'pair'>();
  const { usb, wifi, paired, issue, apk } = connection.presence;
  const cable = usb || apk?.model;
  const online = !!(usb || wifi);
  const t = (pl: string, en: string) => (language === 'pl' ? pl : en);
  const title = cable && wifi && cable !== wifi ? 'Android' : cable || wifi || 'Android';
  const transport = cable && wifi ? 'USB + Wi-Fi' : cable ? 'USB' : wifi ? 'Wi-Fi' : '';
  const setup =
    apk?.token &&
    (apk.state === 'update' ? t('Aktualizuj APK', 'Update APK') : t('Zainstaluj APK', 'Install APK'));
  const description =
    online || cable
      ? ['WineRift Android', title, transport, setup].filter(Boolean).join(' · ')
      : t('WineRift Android · Rozłączono', 'WineRift Android · Disconnected');

  async function perform(action: 'forget' | 'pair' | 'refresh' | 'install') {
    setBusy(true);
    setConfirm(undefined);
    setMessage('');
    setError('');
    try {
      if (action === 'install') {
        if (!apk?.token) return;
        setInstalling(true);
        const result = await api.installApk(apk.token);
        setMessage(
          t('Potwierdzono instalację WineRift', 'WineRift installation verified') +
            ' · ' +
            result.model +
            ' · #' +
            result.installedBuild
        );
      } else if (action === 'pair') {
        await api.pair();
        setMessage(
          t(
            'Sparowano. Możesz odłączyć kabel, gdy zaświeci się wskaźnik Wi-Fi.',
            'Paired. Disconnect the cable once the Wi-Fi indicator is on.'
          )
        );
      } else if (action === 'forget') {
        await api.forget();
        setMessage(
          t(
            'Usunięto połączenie z tego komputera. Parowanie możesz też usunąć na konsoli.',
            'Connection removed from this PC. You can also unpair on the console.'
          )
        );
      }
      await connection.update();
    } catch (e) {
      setError(localizeError(e).replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, ''));
      if (action === 'install') await connection.update();
    } finally {
      setInstalling(false);
      setBusy(false);
    }
  }
  return (
    <div className="retroid-presence">
      <button
        type="button"
        className="retroid-indicator"
        data-online={online}
        data-setup={!!apk?.token}
        title={description}
        aria-label={description}
        aria-haspopup="dialog"
        onClick={() => {
          setMessage('');
          setError('');
          setConfirm(undefined);
          dialog.current?.showModal();
          void connection.update();
        }}
      >
        <Gamepad2 size={17} aria-hidden="true" />
        <span className="retroid-device-name">{title}</span>
        <span className="retroid-dot" aria-hidden="true" />
        <span aria-live="polite">{transport || t('Rozłączono', 'Offline')}</span>
        {apk?.token && <span className="apk-flag">APK</span>}
      </button>
      {createPortal(
        <dialog
          ref={dialog}
          className="retroid-panel retroid-connection"
          aria-labelledby="connection-title"
          onCancel={(e) => {
            if (busy) e.preventDefault();
          }}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <header>
            <div className="retroid-badge">
              <Gamepad2 size={23} />
            </div>
            <div>
              <small>WINERIFT · ANDROID</small>
              <h2 id="connection-title">{title}</h2>
            </div>
            <button
              className="retroid-close"
              disabled={busy}
              aria-label={t('Zamknij', 'Close')}
              onClick={() => dialog.current?.close()}
            >
              <X size={18} />
            </button>
          </header>
          <section>
            <div className="retroid-links" aria-live="polite">
              <div data-online={!!cable}>
                <Usb size={18} />
                <b>USB</b>
                <span className="retroid-dot" />
                <span>{cable || t('Brak kabla lub autoryzacji', 'No cable or authorization')}</span>
              </div>
              <div data-online={!!wifi}>
                <Wifi size={18} />
                <b>Wi-Fi</b>
                <span className="retroid-dot" />
                <span>
                  {wifi ||
                    (paired
                      ? t('Sparowano · poza zasięgiem', 'Paired · offline')
                      : t('Nie sparowano', 'Not paired'))}
                </span>
              </div>
            </div>
            {apk && !confirm && (
              <AndroidPackage
                apk={apk}
                language={language}
                busy={busy}
                installing={installing}
                install={() => void perform('install')}
              />
            )}
            {confirm ? (
              <p>
                {confirm === 'forget'
                  ? t(
                      'Usunąć parowanie na tym PC? Gry i zapisy pozostaną bez zmian.',
                      'Forget this console on the PC? Games and saves will be kept.'
                    )
                  : t(
                      'Zastąpić obecne parowanie? Poprzednie połączenie Wi-Fi przestanie działać.',
                      'Replace the current pairing? The previous Wi-Fi connection will stop working.'
                    )}
              </p>
            ) : !apk || online ? (
              <>
                <p>
                  {online
                    ? t(
                        'Otwórz grę w bibliotece i wybierz Android → Synchronizuj, aby porównać zapisy i czas gry.',
                        'Open a game and choose Android → Sync to compare saves and playtime.'
                      )
                    : paired
                      ? t(
                          'Otwórz bibliotekę WineRift na konsoli. Oba urządzenia muszą być w tej samej sieci lokalnej.',
                          'Open the WineRift library on the console and connect both devices to the same local network.'
                        )
                      : t(
                          'Podłącz konsolę przez USB. Włącz debugowanie USB i zaakceptuj ten komputer na ekranie konsoli.',
                          'Connect the console via USB. Enable USB debugging and authorize this computer on the console.'
                        )}
                </p>
                <p>
                  {!paired
                    ? t(
                        'Sparuj raz przez USB. Później do synchronizacji wystarczy otwarta biblioteka na Androidzie i wspólna sieć Wi-Fi.',
                        'Pair once over USB. Then sync with the Android library open on the same Wi-Fi network.'
                      )
                    : t(
                        'Przesyłanie gier i raportów wymaga kabla. Debugowanie bezprzewodowe może pozostać wyłączone.',
                        'Game transfers and reports require a cable. Wireless debugging can stay off.'
                      )}
                </p>
              </>
            ) : null}
            {busy && (
              <div role="status" className="retroid-status">
                <progress />
                {installing
                  ? t('Instaluję i sprawdzam wersję APK…', 'Installing and verifying the APK…')
                  : t('Sprawdzam połączenie…', 'Checking connection…')}
              </div>
            )}
            {message && (
              <div role="status" className="retroid-status">
                {message}
              </div>
            )}
            {(error || (issue && !wifi)) && (
              <p className="retroid-alert" role="alert">
                {error || issue}
              </p>
            )}
          </section>
          <footer>
            {confirm ? (
              <>
                <button onClick={() => setConfirm(undefined)}>{t('Anuluj', 'Cancel')}</button>
                <div />
                <button
                  className="retroid-action"
                  disabled={confirm === 'pair' && !usb}
                  onClick={() => void perform(confirm)}
                >
                  {confirm === 'forget'
                    ? t('Usuń parowanie', 'Forget pairing')
                    : t('Sparuj ponownie', 'Pair again')}
                </button>
              </>
            ) : (
              <>
                <button disabled={busy} onClick={() => void perform('refresh')}>
                  <RefreshCw size={14} />
                  {t('Odśwież', 'Refresh')}
                </button>
                <div />
                {paired && (
                  <button className="retroid-forget" disabled={busy} onClick={() => setConfirm('forget')}>
                    <Link2Off size={15} />
                    {t('Zapomnij', 'Forget')}
                  </button>
                )}
                {(!paired || usb) && (!apk || !!usb) && (
                  <button
                    className={paired ? 'retroid-repair' : 'retroid-action retroid-pair'}
                    disabled={busy || !usb}
                    onClick={() => (paired ? setConfirm('pair') : void perform('pair'))}
                  >
                    <Link2 size={16} />
                    {paired ? t('Sparuj ponownie', 'Pair again') : t('Sparuj Wi-Fi', 'Pair Wi-Fi')}
                  </button>
                )}
              </>
            )}
          </footer>
        </dialog>,
        document.body
      )}
    </div>
  );
}
