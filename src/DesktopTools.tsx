import { useEffect, useRef, useState } from 'react';
import type { API, Game } from './desktop';
import { useWindowVisible } from './useWindowVisible';
import { tr, localizeError } from './i18n';
import {
  Play,
  Settings,
  Star,
  Monitor,
  LayoutGrid,
  Archive,
  Copy,
  FolderOpen,
  FolderPlus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import './desktop-tools.css';
type Status = {
  version?: string;
  buildLabel?: string;
  lastCheck?: number | null;
  pending: { id: string; seconds: number; volatile: boolean }[];
  uncertain: string[];
  tray: boolean;
  automatic?: boolean;
  open?: string | null;
};
type Release = { current: string; latest: string; newer: boolean };
type Diagnostic = { name: string; value: string };
type FolderAction = 'gameDir' | 'prefixDir' | 'saveDir' | 'logDir';
export type ToolsAPI = {
  folder(id: string, kind: FolderAction): Promise<void>;
  status(): Promise<Status>;
  retry(id: string): Promise<boolean>;
  tray(enabled: boolean): Promise<boolean>;
  availability(): Promise<{ id: string; file: string }[]>;
  space(dir?: string): Promise<number | null>;
  updates(): Promise<Release>;
  startupUpdate(): Promise<Release | null>;
  automatic(enabled: boolean): Promise<boolean>;
  release(): Promise<void>;
  diagnostics(): Promise<Diagnostic[]>;
  shortcut(id: string, place: 'desktop' | 'menu'): Promise<string>;
};
export function useDesktop(api: API | undefined, games: Game[], onOpen: (id: string | null) => void) {
  const visible = useWindowVisible();
  const [status, setStatus] = useState<Status>({ pending: [], uncertain: [], tray: false });
  const [offer, setOffer] = useState<Release>();
  useEffect(() => {
    if (!api?.tools) return;
    let active = true;
    void api.tools
      .startupUpdate()
      .then((info) => {
        if (active && info?.newer) setOffer(info);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [api]);
  const [offline, setOffline] = useState<Record<string, string>>({});
  const open = useRef(onOpen);
  open.current = onOpen;
  useEffect(() => {
    if (!api?.tools) return;
    let stopped = false,
      busy = false;
    const poll = async () => {
      if (stopped || busy) return;
      busy = true;
      try {
        const { open: requested, ...next } = await api.tools.status();
        if (!stopped) {
          if (requested !== undefined) open.current(requested);
          setStatus((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
        }
      } catch (e) {
        console.warn(e);
      } finally {
        busy = false;
      }
    };
    void poll();
    const timer = setInterval(poll, 2000);
    window.addEventListener('focus', poll);
    return () => {
      stopped = true;
      clearInterval(timer);
      window.removeEventListener('focus', poll);
    };
  }, [api]);
  useEffect(() => {
    if (!api?.tools || !games.length) {
      setOffline({});
      return;
    }
    if (!visible) return;
    let stopped = false,
      busy = false;
    let timer: number;
    const check = async () => {
      if (busy || stopped) return;
      window.clearTimeout(timer);
      busy = true;
      try {
        const rows = await api.tools.availability();
        const next = Object.fromEntries(rows.map((row) => [row.id, row.file]));
        if (!stopped) setOffline((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
        if (!stopped) timer = window.setTimeout(check, rows.length ? 60000 : 300000);
      } catch (e) {
        console.warn(e);
        if (!stopped) timer = window.setTimeout(check, 60000);
      } finally {
        busy = false;
      }
    };
    void check();
    const focus = () => {
      if (!busy) {
        clearTimeout(timer);
        timer = window.setTimeout(check, 250);
      }
    };
    window.addEventListener('focus', focus);
    return () => {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener('focus', focus);
    };
  }, [api, games, visible]);
  return {
    status,
    offline,
    offer,
    setOffer,
    setAutomatic: (automatic: boolean) => setStatus((old) => ({ ...old, automatic })),
    setTray: (tray: boolean) => setStatus((old) => ({ ...old, tray })),
  };
}
export function Space({ folder, required = 0 }: { folder?: string; required?: number }) {
  const [free, setFree] = useState<number | null>();
  useEffect(() => {
    let active = true;
    setFree(undefined);
    const timer = setTimeout(
      () =>
        window.gameManager?.tools
          ?.space(folder)
          .then((value) => {
            if (active) setFree(value);
          })
          .catch(() => {
            if (active) setFree(null);
          }),
      200
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [folder, required]);
  if (free === undefined) return null;
  return (
    <small className="disk-space" role="status">
      {tr('Wolne miejsce')} · {free === null ? '—' : (free / 2 ** 30).toFixed(2) + ' GiB'}{' '}
      {free != null && free < required && <strong>{tr('Brak miejsca na dysku')}</strong>}
    </small>
  );
}
export function UpdateToast({ api, offer, close }: { api: ToolsAPI; offer: Release; close: () => void }) {
  const [error, setError] = useState('');
  return (
    <div className="status-toast update-toast" role="status">
      <span className="status-toast-icon" aria-hidden="true">
        <RefreshCw size={16} />
      </span>
      <div className="status-toast-content">
        <strong>{tr('Dostępna aktualizacja WineRift')}</strong>
        <p>
          {offer.current} → {offer.latest}
        </p>
        <button
          className="update-link"
          onClick={() =>
            api
              .release()
              .then(close)
              .catch((e) => setError(localizeError(e)))
          }
        >
          {tr('Otwórz wydanie')}
        </button>
        {error && <p role="alert">{error}</p>}
      </div>
      <button className="status-toast-close" aria-label={tr('Zamknij powiadomienie')} onClick={close}>
        ×
      </button>
    </div>
  );
}
export function DesktopPanel({
  version,
  lastCheck,
  api,
  tray,
  setTray,
  automatic,
  setAutomatic,
  setOffer,
}: {
  api: ToolsAPI;
  version?: string;
  lastCheck?: number | null;
  tray: boolean;
  setTray: (v: boolean) => void;
  automatic?: boolean;
  setAutomatic: (value: boolean) => void;
  setOffer: (info?: Release) => void;
}) {
  const [release, setRelease] = useState<Release>();
  const [report, setReport] = useState<Diagnostic[]>();
  const [busy, setBusy] = useState(''),
    [error, setError] = useState('');
  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(localizeError(e));
    } finally {
      setBusy('');
    }
  }
  return (
    <section className="settings-panel system-tools">
      <h2>{tr('System i aktualizacje')}</h2>
      <p>
        WineRift {version} · {tr('Ostatnia próba sprawdzenia aktualizacji')} ·{' '}
        {lastCheck ? new Date(lastCheck).toLocaleString() : '—'}
      </p>
      <label className="check">
        <input
          type="checkbox"
          checked={tray}
          disabled={!!busy}
          onChange={() => run('tray', async () => setTray(await api.tray(!tray)))}
        />
        {tr('Pokazuj ikonę w zasobniku podczas gry')}
      </label>
      <label className="check">
        <input
          type="checkbox"
          className="automatic-updates"
          checked={automatic ?? false}
          disabled={!!busy || automatic === undefined}
          onChange={() => run('automatic', async () => setAutomatic(await api.automatic(!automatic)))}
        />
        {tr('Sprawdzaj aktualizacje WineRift przy starcie, najwyżej raz na 24 godziny')}
      </label>
      <p>{tr('Sprawdzenie wersji łączy się z GitHubem. Aktualizację instalujesz samodzielnie.')}</p>
      <div className="tools-buttons">
        <button
          disabled={!!busy}
          onClick={() => run('diagnostics', async () => setReport(await api.diagnostics()))}
        >
          <Monitor size={16} />
          {busy === 'diagnostics' ? tr('Sprawdzanie…') : tr('Diagnostyka komputera')}
        </button>
        <button
          disabled={!!busy}
          onClick={() =>
            run('update', async () => {
              setRelease(undefined);
              const info = await api.updates();
              setRelease(info);
              setOffer(info.newer ? info : undefined);
            })
          }
        >
          <RefreshCw size={16} />
          {busy === 'update' ? tr('Sprawdzanie…') : tr('Sprawdź aktualizacje WineRift')}
        </button>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {release && !release.newer && (
        <p role="status">
          {release.current} · {tr('Brak nowszego wydania')}
        </p>
      )}
      {report && (
        <dl>
          {report.map((row) => (
            <div key={row.name}>
              <dt>{row.name}</dt>
              <dd>{row.value || tr('Nie wykryto lub brak narzędzia diagnostycznego')}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
export type Popup = { game: Game; x: number; y: number };
export type MenuAction =
  | FolderAction
  | 'launch'
  | 'edit'
  | 'favorite'
  | 'collection'
  | 'saves'
  | 'copyRetroid'
  | 'desktop'
  | 'menu'
  | 'details'
  | 'remove';
export function GameMenu({
  popup,
  close,
  select,
  running,
  offline,
  canCopyToRetroid,
}: {
  popup: Popup;
  close: () => void;
  select: (action: MenuAction) => void;
  running: boolean;
  offline: boolean;
  canCopyToRetroid: boolean;
}) {
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = menu.current!;
    const rect = el.getBoundingClientRect();
    el.style.left = Math.max(6, Math.min(window.innerWidth - rect.width - 6, popup.x)) + 'px';
    el.style.top = Math.max(6, Math.min(window.innerHeight - rect.height - 6, popup.y)) + 'px';
    el.querySelector<HTMLButtonElement>('button:enabled')?.focus({ preventScroll: true });
    const outside = (e: Event) => {
      if (!el.contains(e.target as Node)) close();
    };
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('resize', close);
    };
  }, [popup]);
  const actions = [
    ['launch', tr('Graj'), Play],
    ['details', tr('Szczegóły gry'), FolderOpen],
    ['edit', tr('Konfiguracja gry'), Settings],
    ['favorite', popup.game.favorite ? tr('Usuń z ulubionych') : tr('Dodaj do ulubionych'), Star],
    ['collection', tr('Dodaj do kolekcji'), FolderPlus],
    ['saves', tr('Zapisy gry'), Archive],
    ['copyRetroid', tr('Kopiuj na Androida'), Copy],
    ['desktop', tr('Skrót na pulpicie'), Monitor],
    ['menu', tr('Skrót w menu aplikacji'), LayoutGrid],
    ['gameDir', tr('Otwórz folder gry'), FolderOpen],
    ['prefixDir', tr('Otwórz prefix'), FolderOpen],
    ['saveDir', tr('Otwórz folder zapisów'), FolderOpen],
    ['logDir', tr('Otwórz folder logów'), FolderOpen],
    ['remove', tr('Usuń grę'), Trash2],
  ] as const;
  return (
    <div
      ref={menu}
      role="menu"
      aria-label={popup.game.name}
      className="game-context"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) close();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') close();
        if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
          event.preventDefault();
          const buttons = Array.from(
            event.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled')
          );
          buttons[
            (buttons.indexOf(document.activeElement as HTMLButtonElement) +
              (event.key === 'ArrowUp' ? -1 : 1) +
              buttons.length) %
              buttons.length
          ]?.focus();
        }
      }}
    >
      {actions
        .filter(([key]) => key !== 'copyRetroid' || canCopyToRetroid)
        .map(([key, label, Icon]) => (
          <button
            role="menuitem"
            key={key}
            data-action={key}
            className={key === 'remove' ? 'remove-game' : undefined}
            aria-haspopup={key === 'remove' || key === 'copyRetroid' ? 'dialog' : undefined}
            disabled={
              ((key === 'launch' || key === 'copyRetroid') && (running || offline)) ||
              (key === 'remove' && running)
            }
            onClick={() => {
              close();
              select(key);
            }}
          >
            <Icon size={16} />
            {label}
            {key === 'copyRetroid' && <span className="menu-usb">USB</span>}
          </button>
        ))}
    </div>
  );
}
