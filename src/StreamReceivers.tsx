import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Cast, Link2, Link2Off, Monitor, RefreshCw, X } from 'lucide-react';
import { tr } from './i18n';

const hostLabels = {
  ready: 'Sunshine działa',
  open: 'Otwarta sesja WineRift',
  busy: 'Inna sesja Sunshine',
  offline: 'Sunshine nie odpowiada',
  missing: 'Brak kafelka WineRift',
  mismatch: 'Inny host Sunshine',
  unconfigured: 'Wymaga konfiguracji',
  invalid: 'Błąd konfiguracji',
  unavailable: 'Brak dostępu do listy',
};
type Device = { name: string; enabled: boolean };
export type ReceiverSnapshot = {
  name: string;
  status: keyof typeof hostLabels;
  devices: Device[] | null;
};

export function useReceivers(read?: () => Promise<ReceiverSnapshot>) {
  const [snapshot, setSnapshot] = useState<ReceiverSnapshot>();
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    if (!read) return;
    const current = ++generation.current;
    const next = await read().catch((): ReceiverSnapshot => ({
      name: '',
      status: 'unavailable',
      devices: null,
    }));
    if (current === generation.current)
      setSnapshot((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
  }, [read]);
  useEffect(() => {
    if (!read) return;
    const check = () => {
      if (!document.hidden) void refresh();
    };
    check();
    const timer = window.setInterval(check, 15000);
    document.addEventListener('visibilitychange', check);
    return () => {
      generation.current++;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [read, refresh]);
  return { snapshot, refresh };
}

function deviceName(device: Device) {
  return device.name || tr('Urządzenie bez nazwy');
}

export function receiverSummary(snapshot?: ReceiverSnapshot) {
  if (!snapshot) return '';
  const enabled = snapshot.devices?.filter((device) => device.enabled);
  if (!enabled) return tr(hostLabels[snapshot.status]);
  if (!enabled.length) return tr('Brak urządzeń z dostępem');
  const names = enabled.slice(0, 4).map(deviceName).join(', ');
  return enabled.length > 4 ? names + ' +' + (enabled.length - 4) : names;
}

function guidance({ status, devices }: ReceiverSnapshot) {
  switch (status) {
    case 'unconfigured':
    case 'invalid':
    case 'missing':
      return tr('Skonfiguruj kafelek WineRift w Sunshine na tym komputerze.');
    case 'mismatch':
      return tr('Uruchom profil Sunshine powiązany z WineRift i odśwież listę.');
    case 'unavailable':
      return tr('Nie udało się odczytać parowań Sunshine. Sprawdź dostęp do lokalnej konfiguracji.');
    case 'busy':
      return tr('Zakończ obecną sesję w Moonlight, aby uruchomić WineRift.');
    case 'offline':
      return tr('Uruchom Sunshine na tym komputerze i odśwież listę.');
    default:
      if (!devices?.length)
        return tr('W Moonlight wybierz ten komputer. Wpisz wyświetlony PIN w Sunshine i odśwież listę.');
      if (!devices.some((device) => device.enabled))
        return tr('Włącz dostęp dla wybranego urządzenia w Sunshine.');
      return tr('Na urządzeniu otwórz Moonlight, wybierz ten komputer i uruchom kafelek WineRift.');
  }
}

export function StreamReceivers({ receivers }: { receivers: ReturnType<typeof useReceivers> }) {
  const { snapshot, refresh } = receivers;
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const devices = snapshot?.devices;
  const count = devices?.filter((device) => device.enabled).length;
  const status = snapshot?.status;
  const responding = status === 'ready' || status === 'open';
  const description = ['Streaming', status && tr(hostLabels[status]), devices && receiverSummary(snapshot)]
    .filter(Boolean)
    .join(' · ');
  async function reload() {
    setBusy(true);
    await refresh();
    setBusy(false);
  }
  return (
    <>
      <button
        type="button"
        className="receiver-indicator"
        title={description}
        aria-label={description}
        aria-haspopup="dialog"
        data-responding={responding}
        onClick={() => {
          dialog.current?.showModal();
          void reload();
        }}
      >
        <Cast size={16} aria-hidden="true" />
        <span>Streaming</span>
        {count !== undefined && <b>{count}</b>}
      </button>
      {createPortal(
        <dialog
          ref={dialog}
          className="retroid-panel receiver-dialog"
          aria-labelledby="receivers-title"
          onKeyDown={(e) => e.stopPropagation()}
        >
          <header>
            <div className="retroid-badge">
              <Cast size={23} />
            </div>
            <div>
              <small>WINERIFT · STREAMING</small>
              <h2 id="receivers-title">{tr('Odbiorniki Moonlight')}</h2>
            </div>
            <button
              className="retroid-close"
              aria-label={tr('Zamknij')}
              onClick={() => dialog.current?.close()}
            >
              <X size={18} />
            </button>
          </header>
          <section aria-live="polite" aria-busy={busy}>
            <div className="receiver-host" data-status={status}>
              <Monitor size={18} />
              <strong>{snapshot?.name || tr('Ten komputer')}</strong>
              <span>{status ? tr(hostLabels[status]) : tr('Sprawdzanie…')}</span>
            </div>
            {devices && (
              <>
                <div className="receiver-count">
                  {tr('Urządzenia z dostępem')}{' '}
                  <b>
                    {count} / {devices.length}
                  </b>
                </div>
                {devices.length ? (
                  <ul className="receiver-list">
                    {devices.map((device, index) => {
                      const Icon = device.enabled ? Link2 : Link2Off;
                      return (
                        <li key={index} data-enabled={device.enabled}>
                          <Icon size={17} aria-hidden="true" />
                          <bdi>{deviceName(device)}</bdi>
                          <span>{device.enabled ? tr('Sparowano') : tr('Dostęp wyłączony')}</span>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p>{tr('Brak sparowanych urządzeń Moonlight.')}</p>
                )}
              </>
            )}
            {snapshot && <p>{guidance(snapshot)}</p>}
          </section>
          <footer>
            <button disabled={busy} onClick={() => void reload()}>
              <RefreshCw size={14} />
              {tr('Odśwież')}
            </button>
            <small>{tr('Sparowanie nie potwierdza, że urządzenie jest teraz włączone.')}</small>
          </footer>
        </dialog>,
        document.body
      )}
    </>
  );
}
