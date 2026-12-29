import { ArrowUpCircle, CheckCircle2, Download, Package, ShieldAlert } from 'lucide-react';
import type { Language } from './i18n';

export type Apk = {
  state:
    | 'install'
    | 'update'
    | 'current'
    | 'newer'
    | 'incompatible'
    | 'unmanaged'
    | 'missing'
    | 'multiple'
    | 'unauthorized'
    | 'no-adb'
    | 'offline';
  android?: string;
  model?: string;
  build?: number;
  version?: string;
  installedBuild?: number;
  installedVersion?: string;
  token?: string;
};

export function AndroidPackage({
  apk,
  language,
  busy,
  installing,
  install,
}: {
  apk: Apk;
  language: Language;
  busy: boolean;
  installing: boolean;
  install: () => void;
}) {
  const t = (pl: string, en: string) => (language === 'pl' ? pl : en);
  const update = apk.state === 'update';
  const ready = apk.state === 'current' || apk.state === 'newer';
  const available = !!apk.token && (update || apk.state === 'install');
  const labels: Record<Apk['state'], string> = {
    install: t('Aplikacja nie jest zainstalowana', 'App not installed'),
    update: t('Dostępna aktualizacja', 'Update available'),
    current: t('Aktualna wersja', 'Up to date'),
    newer: t('Na urządzeniu jest nowsza wersja', 'Newer version on device'),
    incompatible: t(
      'Wymagany Android 8 lub nowszy z obsługą ARM64.',
      'Requires Android 8 or later with ARM64 support.'
    ),
    unmanaged: t(
      'Ta wersja nie obsługuje połączenia USB. Zachowaj aplikację i jej dane.',
      'This version does not support the USB bridge. Keep the app and its data.'
    ),
    missing: t(
      'Brak lokalnego APK. W projekcie Android zbuduj wersję debug i uruchom scripts/install-cli.sh.',
      'Local APK missing. Build the Android debug app and run scripts/install-cli.sh.'
    ),
    multiple: t('Podłącz tylko jedno urządzenie USB.', 'Connect only one USB device.'),
    unauthorized: t(
      'Odblokuj urządzenie i zaakceptuj debugowanie USB dla tego komputera.',
      'Unlock the device and authorize USB debugging for this PC.'
    ),
    'no-adb': t('Zainstaluj ADB na tym komputerze.', 'Install ADB on this PC.'),
    offline: t(
      'Urządzenie USB nie odpowiada. Sprawdź kabel i autoryzację.',
      'USB device unavailable. Check the cable and authorization.'
    ),
  };
  const version = (name?: string, build?: number) => [name, build && '#' + build].filter(Boolean).join(' ');
  const Icon = ready ? CheckCircle2 : available ? Package : ShieldAlert;
  const Action = update ? ArrowUpCircle : Download;
  return (
    <div className="android-apk" data-state={apk.state} aria-live="polite">
      <div className="apk-summary">
        <Icon size={20} aria-hidden="true" />
        <div>
          <strong>WineRift Android</strong>
          {apk.android && <small>Android {apk.android}</small>}
        </div>
        {available && (
          <button className="retroid-action apk-install" disabled={busy} onClick={install}>
            <Action size={16} />
            {installing
              ? t('Instaluję…', 'Installing…')
              : update
                ? t('Aktualizuj APK', 'Update APK')
                : t('Zainstaluj APK', 'Install APK')}
          </button>
        )}
      </div>
      <div className="apk-version">
        {apk.installedBuild && <span>{version(apk.installedVersion, apk.installedBuild)}</span>}
        {update && <span aria-hidden="true">→</span>}
        {available && (
          <b>{version(apk.version === apk.installedVersion ? undefined : apk.version, apk.build)}</b>
        )}
        <span>{labels[apk.state]}</span>
      </div>
      {available && (
        <small>
          {installing
            ? t(
                'Pozostaw kabel podłączony. Jeśli Android poprosi, potwierdź instalację.',
                'Keep the cable connected. Confirm the installation on Android if prompted.'
              )
            : update
              ? t(
                  'Zakończ grę przed aktualizacją. Gry i zapisy pozostaną na urządzeniu.',
                  'Exit the game before updating. Your games and saves will stay on the device.'
                )
              : t(
                  'Zainstaluj przez USB, aby kopiować gry i sparować Wi-Fi.',
                  'Install over USB to copy games and pair over Wi-Fi.'
                )}
        </small>
      )}
    </div>
  );
}
