import { CalendarClock, Download, ArrowUpCircle, PauseCircle } from 'lucide-react';
import { formatDiskSize } from '../StoragePanel';
import { tr, type Language } from '../i18n';
import type { SteamGame } from './types';
import type { Catalog } from './useCatalog';
import { DownloadMeter } from './DownloadMeter';
import './steam-transfer.css';

function transfer(game: SteamGame, language: Language) {
  const { scheduled, total, received, paused } = game.transfer ?? {};
  const when =
    scheduled && scheduled > Date.now()
      ? new Date(scheduled).toLocaleString(language === 'pl' ? 'pl-PL' : 'en-GB', {
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        })
      : undefined;
  const percent = total && received !== undefined ? Math.floor((100 * received) / total) : undefined;
  const bytes = total
    ? (received === undefined
        ? tr('Do pobrania') + ' '
        : tr('Pobrano') + ' ' + formatDiskSize(received) + ' / ') + formatDiskSize(total)
    : undefined;
  return { when, percent, bytes, paused, total };
}

export function SteamDownloads({ catalog }: { catalog: Catalog }) {
  const { steam } = catalog;
  if (steam.result.clientAvailable === false) return null;
  return (
    <button
      className="cat-button steam-downloads"
      disabled={!!steam.queued}
      onClick={() => void steam.run(null, 'downloads')}
      title={tr('Otwórz kolejkę pobierania w Steam')}
      aria-label={tr('Pobieranie w Steam')}
    >
      <Download size={16} aria-hidden="true" />
      <span>{tr('Pobieranie w Steam')}</span>
    </button>
  );
}

type Props = { game: SteamGame; language: Language };

export function TransferSummary({ game, language }: Props) {
  const { when, percent, bytes, paused, total } = transfer(game, language);
  const pending = game.state === 'update';
  const Icon = paused ? PauseCircle : when ? CalendarClock : pending ? ArrowUpCircle : Download;
  const description = when
    ? tr('Zaplanowano w Steam') + ' ' + when
    : paused
      ? tr('Pobieranie wstrzymane')
      : pending
        ? tr('Dostępna aktualizacja')
        : tr('Aktualizowanie');
  const text = paused ? tr('Wstrzymano') : when || (total ? formatDiskSize(total) : description);
  return (
    <span className="transfer-summary" title={[description, bytes].filter(Boolean).join(' · ')}>
      <Icon size={13} aria-hidden="true" />
      {percent === undefined ? (
        <span>{text}</span>
      ) : (
        <>
          <DownloadMeter value={percent} label={tr('Pobrano')} />
          {percent}%
        </>
      )}
    </span>
  );
}

export function SteamTransferBar({ game, catalog }: { game: SteamGame; catalog: Catalog }) {
  const { when, percent, paused, bytes } = transfer(game, catalog.language);
  const pending = game.state === 'update';
  const Icon = paused ? PauseCircle : when ? CalendarClock : pending ? ArrowUpCircle : Download;
  const title = paused
    ? tr('Wznów pobieranie w kolejce Steam.')
    : when
      ? tr('Zaplanowano w Steam') + ' ' + when
      : pending
        ? tr('Dostępna aktualizacja')
        : percent === 100
          ? tr('Steam kończy aktualizację.')
          : tr('Aktualizowanie');
  return (
    <div className="steam-transfer">
      <Icon size={19} aria-hidden="true" />
      <div className="transfer-copy">
        <strong>{title}</strong>
        {bytes && <span>{bytes}</span>}
        {pending && <span>{tr('Na karcie gry w Steam kliknij „Aktualizuj”.')}</span>}
      </div>
      {pending ? (
        <SteamDownloads catalog={catalog} />
      ) : (
        percent !== undefined && (
          <div className="transfer-meter">
            <DownloadMeter value={percent} label={tr('Pobrano')} />
            {percent}%
          </div>
        )
      )}
    </div>
  );
}
