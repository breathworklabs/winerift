import { requestSteamArt, clearSteamArt } from './steamArtwork';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Cast,
  ArrowDownToLine,
  Check,
  CloudOff,
  Download,
  ExternalLink,
  FolderOpen,
  FolderPlus,
  Gamepad2,
  HardDrive,
  LoaderCircle,
  Play,
  RefreshCw,
  Star,
  Trash2,
  Unplug,
  X,
} from 'lucide-react';
import { tr } from '../i18n';
import type { Catalog } from './useCatalog';
import type { Entry, SteamAction, SteamGame } from './types';

// Steam icon by Valve. Source and attribution are in docs/STEAM.md.
export function SteamIcon({ size = 18 }: { size?: number }) {
  return (
    <img
      className="steam-logo"
      src="./steam.svg"
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      draggable={false}
    />
  );
}
export function SteamArt({
  game,
  kind,
  images,
  cache,
}: {
  game: SteamGame;
  kind: 'portrait' | 'header' | 'hero';
  images: boolean;
  cache: boolean;
}) {
  const [image, setImage] = useState<string | null>(null);
  const host = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = host.current!;
    let cancel: (() => void) | undefined;
    setImage(null);
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        cancel = requestSteamArt(game.appId, kind, images, cache, setImage);
      },
      { rootMargin: '180px' }
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancel?.();
    };
  }, [game.appId, game.state, kind, images, cache]);
  return (
    <span className={'steam-art steam-' + kind} ref={host}>
      {image ? (
        <img src={image} alt="" onError={() => setImage(null)} />
      ) : (
        <span className="steam-placeholder">
          <SteamIcon size={kind === 'header' ? 18 : 30} />
          {kind === 'portrait' && <span>{game.name}</span>}
        </span>
      )}
    </span>
  );
}
export function steamPrimary(game: SteamGame): {
  action: SteamAction | 'scan';
  label: string;
  Icon: typeof Play;
  hint?: string;
} {
  if (game.streaming && game.tracking === 'running')
    return { action: 'details', label: 'Streaming', Icon: Cast };
  if (game.tracking === 'starting')
    return { action: 'details', label: tr('Uruchamianie…'), Icon: LoaderCircle };
  if (game.tracking === 'saving') return { action: 'details', label: tr('Zapisywanie…'), Icon: LoaderCircle };
  if (game.playing) return { action: 'details', label: tr('Uruchomiono'), Icon: Gamepad2 };
  if (game.state === 'unavailable') return { action: 'scan', label: tr('Sprawdź ponownie'), Icon: RefreshCw };
  if (game.state === 'installing' || game.state === 'updating')
    return { action: 'downloads', label: tr('Pobieranie'), Icon: Download };
  if (game.state === 'update')
    return {
      action: 'update',
      label: tr('Aktualizuj w Steam'),
      Icon: ExternalLink,
      hint: tr('Otwórz kartę gry i potwierdź aktualizację w Steam.'),
    };
  if (game.state === 'available')
    return { action: 'install', label: tr('Zainstaluj'), Icon: ArrowDownToLine };
  return { action: 'play', label: tr('Graj'), Icon: Play };
}
export function SteamAccount({ catalog, settings = false }: { catalog: Catalog; settings?: boolean }) {
  const { steam } = catalog;
  const { result, busy, account } = steam;
  const { account: state } = result;
  const [disconnect, setDisconnect] = useState(false);
  if (!steam.available) return null;
  const waiting = busy === 'connect';
  const sync = () => void account(state.id ? 'sync' : 'scan');
  const privateGames = state.status === 'private';
  const signIn = () => void account('connect');
  const text = !state.configured
    ? settings
      ? tr('Synchronizacja konta wymaga skonfigurowanego serwera WineRift.')
      : tr('Gry z dysków • synchronizacja niedostępna')
    : waiting
      ? tr('Dokończ logowanie w przeglądarce.')
      : state.status === 'expired'
        ? tr('Sesja wygasła. Połącz konto ponownie.')
        : !state.id
          ? tr('Połącz konto, aby zobaczyć również gry do instalacji.')
          : privateGames
            ? tr('Steam nie udostępnia listy gier. Widać tylko instalacje z dysków.')
            : state.status === 'offline'
              ? tr('Brak połączenia z usługą Steam.')
              : tr('Konto połączone');
  return (
    <section className={'steam-account' + (settings ? ' settings-panel' : '')} aria-label={tr('Konto Steam')}>
      <div className="steam-account-row">
        <span className="account-state">
          {privateGames || state.status === 'offline' ? (
            <CloudOff size={21} />
          ) : state.id ? (
            <Check size={20} />
          ) : !settings && !state.configured ? (
            <HardDrive size={18} />
          ) : (
            <SteamIcon size={26} />
          )}
        </span>
        <div className="steam-account-description">
          {settings && <h2>{tr('Konto Steam')}</h2>}
          <div role="status">{text}</div>
          {state.id && (
            <small>
              {settings && <>{state.id} · </>}
              {state.syncedAt
                ? tr('Ostatnia synchronizacja') +
                  ' ' +
                  new Date(state.syncedAt).toLocaleString(catalog.language === 'pl' ? 'pl-PL' : 'en-GB')
                : ''}
              {!state.remembered && tr(' Połączenie tylko na tę sesję. Brak systemowego magazynu kluczy.')}
            </small>
          )}
          {privateGames && (
            <small>
              {tr('Aby zobaczyć całą bibliotekę, ustaw publiczną widoczność „Szczegółów gier” i odśwież.')}
            </small>
          )}
          {settings && (
            <small>
              {tr(
                'Logowanie odbywa się w Steam. Serwer WineRift weryfikuje SteamID i przekazuje publiczną listę gier oraz czas gry. Kopię offline włącza opcja pamięci podręcznej.'
              )}
            </small>
          )}
        </div>
        <div className="steam-account-actions">
          {privateGames && (
            <button
              className="cat-button"
              onClick={() =>
                void window.gameManager
                  ?.openExternalLink('https://steamcommunity.com/my/edit/settings')
                  .catch(() => {})
              }
            >
              {tr('Prywatność Steam')}
              <ExternalLink size={14} />
            </button>
          )}
          {waiting ? (
            <button className="cat-button" onClick={() => void account('cancel')}>
              <X size={15} />
              {tr('Anuluj')}
            </button>
          ) : (
            <>
              {(!state.id || settings || state.status === 'expired') && (
                <button
                  className="cat-button"
                  disabled={!!busy || !state.configured}
                  title={
                    state.configured
                      ? undefined
                      : tr('Synchronizacja konta wymaga skonfigurowanego serwera WineRift.')
                  }
                  onClick={signIn}
                >
                  <SteamIcon />
                  {state.id ? tr('Zmień konto') : tr('Połącz ze Steam')}
                </button>
              )}
              <button
                className="cat-button"
                disabled={!!busy}
                onClick={sync}
                title={tr('Odśwież bibliotekę')}
                aria-label={tr('Odśwież bibliotekę')}
              >
                {busy ? <LoaderCircle className="spin" size={16} /> : <RefreshCw size={15} />}
              </button>
              {state.id && (
                <button
                  className="cat-button"
                  disabled={!!busy}
                  onClick={() => setDisconnect(true)}
                  title={tr('Rozłącz konto')}
                  aria-label={tr('Rozłącz konto')}
                >
                  <Unplug size={15} />
                </button>
              )}
            </>
          )}
        </div>
      </div>
      {!!result.offline.length && (
        <p className="catalog-warning">
          <AlertTriangle size={14} />
          {tr('Brak dostępu do biblioteki')} · {result.offline.join(', ')}
        </p>
      )}
      {!!result.failed && (
        <p className="catalog-warning">
          {tr('Nie udało się odczytać części manifestów Steam.')} ({result.failed})
        </p>
      )}
      {disconnect && (
        <div className="disconnect-confirm">
          {tr('Rozłączyć konto i usunąć lokalną kopię listy gier Steam?')}
          <button
            className="cat-button"
            onClick={() => {
              setDisconnect(false);
              clearSteamArt();
              void account('disconnect');
            }}
          >
            {tr('Rozłącz konto')}
          </button>
          <button className="cat-button" onClick={() => setDisconnect(false)}>
            {tr('Anuluj')}
          </button>
        </div>
      )}
    </section>
  );
}
type SteamProps = { catalog: Catalog; entry: Entry; collect: () => void };
export function SteamMenu({
  entry,
  catalog,
  point,
  close,
  pick,
  collect,
}: SteamProps & { point: { x: number; y: number }; close: () => void; pick: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = ref.current!;
    const box = node.getBoundingClientRect();
    node.style.left = Math.max(6, Math.min(point.x, innerWidth - box.width - 6)) + 'px';
    node.style.top = Math.max(6, Math.min(point.y, innerHeight - box.height - 6)) + 'px';
    node.querySelector('button')?.focus({ preventScroll: true });
    const outside = (event: PointerEvent) => {
      if (!node.contains(event.target as Node)) close();
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [point]);
  const game = entry.steam!;
  const { action, label, Icon, hint } = steamPrimary(game);
  const run = (v: SteamAction | 'scan') =>
    v === 'scan' ? void catalog.steam.scan() : void catalog.steam.run(game.appId, v);
  return (
    <div
      className="game-context"
      ref={ref}
      role="menu"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) close();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') close();
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          const buttons = Array.from(e.currentTarget.querySelectorAll('button'));
          buttons[
            (buttons.indexOf(e.target as HTMLButtonElement) +
              (e.key === 'ArrowUp' ? -1 : 1) +
              buttons.length) %
              buttons.length
          ]?.focus();
        }
      }}
      onClick={close}
    >
      <button
        key={action}
        role="menuitem"
        title={hint}
        disabled={!!game.tracking || !!catalog.steam.queued}
        onClick={() => run(action)}
      >
        <Icon size={16} />
        {label}
      </button>
      {action === 'update' && (
        <button role="menuitem" disabled={!!catalog.steam.queued} onClick={() => run('downloads')}>
          <Download size={16} />
          {tr('Pobieranie w Steam')}
        </button>
      )}
      <button role="menuitem" onClick={pick}>
        <Gamepad2 size={16} />
        {tr('Szczegóły gry')}
      </button>
      <button role="menuitem" onClick={() => catalog.star(entry)}>
        <Star size={16} />
        {entry.favorite ? tr('Usuń z ulubionych') : tr('Dodaj do ulubionych')}
      </button>
      <button role="menuitem" onClick={collect}>
        <FolderPlus size={16} />
        {tr('Dodaj do kolekcji')}
      </button>
      {action !== 'details' && action !== 'update' && (
        <button role="menuitem" onClick={() => run('details')}>
          <SteamIcon />
          {tr('Otwórz w Steam')}
        </button>
      )}
      <button
        role="menuitem"
        onClick={() =>
          void window.gameManager
            ?.openExternalLink('https://store.steampowered.com/app/' + game.appId + '/')
            .catch(() => {})
        }
      >
        <ExternalLink size={16} />
        {tr('Strona sklepu')}
      </button>
      {['installed', 'update'].includes(game.state) && (
        <>
          <button role="menuitem" onClick={() => run('folder')}>
            <FolderOpen size={16} />
            {tr('Otwórz folder gry')}
          </button>
          {!game.playing && !game.tracking && (
            <button role="menuitem" className="remove-game" onClick={() => run('uninstall')}>
              <Trash2 size={16} />
              {tr('Odinstaluj przez Steam')}
            </button>
          )}
        </>
      )}
    </div>
  );
}
