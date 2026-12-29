import { Cast, Star } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { localizeError, tr, type Language } from './i18n';
import type { Game } from './desktop';
import { receiverSummary, useReceivers, type ReceiverSnapshot } from './StreamReceivers';
import './stream-sharing.css';

export type SharingApi = {
  receivers(): Promise<ReceiverSnapshot>;
  configured(): Promise<boolean>;
  list(): Promise<string[]>;
  set(id: string, enabled: boolean): Promise<string[]>;
  onStarted(callback: (id: string) => void): () => void;
};

export function useSharing(api: SharingApi | undefined, games: Game[], onError: (message: string) => void) {
  const receivers = useReceivers(api?.receivers);
  const [ids, setIds] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const sequence = useRef(0);
  const [reload, setReload] = useState(0);
  const refresh = () => setReload((n) => n + 1);
  useEffect(() => {
    if (!api) return;
    const generation = ++sequence.current;
    api
      .list()
      .then((list) => {
        if (sequence.current === generation) setIds(new Set(list));
      })
      .catch((error) => {
        if (sequence.current === generation) onError(localizeError(error));
      });
    return () => {
      if (sequence.current === generation) sequence.current++;
    };
  }, [api, games, onError, reload]);
  async function change(id: string, enabled: boolean) {
    if (!api || busy) return false;
    setBusy(true);
    const generation = ++sequence.current;
    try {
      const list = await api.set(id, enabled);
      if (sequence.current === generation) setIds(new Set(list));
      else refresh();
      return true;
    } catch (error) {
      onError(localizeError(error));
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { ids, change, busy, refresh, receivers };
}

export function GameBadges({
  favorite,
  shared,
  steam,
  language,
  small = false,
}: {
  favorite?: boolean;
  shared: boolean;
  steam?: boolean;
  language: Language;
  small?: boolean;
}) {
  if (!favorite && !shared) return null;
  const title = steam
    ? tr('Na liście do transmisji')
    : language === 'pl'
      ? 'Udostępniono przez Sunshine'
      : 'Shared via Sunshine';
  return (
    <span className="game-badges">
      {favorite && (
        <span className={small ? 'game-row-star' : 'favorite-badge'} role="img" aria-label={tr('Ulubiona')}>
          <Star size={small ? 14 : 16} fill="currentColor" aria-hidden="true" />
        </span>
      )}
      {shared && (
        <span className={small ? 'cast-row' : 'cast-badge'} role="img" aria-label={title} title={title}>
          <Cast size={small ? 14 : 16} strokeWidth={2.2} aria-hidden="true" />
        </span>
      )}
    </span>
  );
}

export function ShareButton({
  game,
  sharing,
  language,
}: {
  game: Game;
  sharing: ReturnType<typeof useSharing>;
  language: Language;
}) {
  const active = sharing.ids.has(game.id);
  const pl = language === 'pl';
  const label = active ? (pl ? 'Udostępniono' : 'Shared') : pl ? 'Udostępnij' : 'Share';
  const help = active
    ? pl
      ? 'Wyłącz udostępnianie przez Sunshine'
      : 'Stop sharing via Sunshine'
    : pl
      ? 'Udostępnij wszystkim urządzeniom z dostępem w Sunshine'
      : 'Share with all devices allowed in Sunshine';
  const details = [help, receiverSummary(sharing.receivers.snapshot)].filter(Boolean).join(' · ');
  return (
    <button
      type="button"
      className="cast-toggle"
      aria-pressed={active}
      disabled={sharing.busy}
      title={details}
      aria-label={details}
      onClick={() => sharing.change(game.id, !active)}
    >
      <Cast size={16} aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}
