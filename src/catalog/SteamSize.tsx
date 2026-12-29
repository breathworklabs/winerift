import { useState } from 'react';
import { ArrowDownToLine, HardDrive, Database, RefreshCw, TriangleAlert } from 'lucide-react';
import { formatDiskSize } from '../StoragePanel';
import { tr } from '../i18n';
import type { NativePlatform, SteamGame, SteamSizes } from './types';
import './steam-size.css';

const platforms = ['windows', 'linux'] as const;
const label = (platform: NativePlatform) => (platform === 'linux' ? 'Linux' : 'Windows · Proton');

// Use a range when both editions differ. A compact row should never imply
// one of the platforms has been selected before opening the installer.
export function compactSteamSize(sizes: SteamSizes | undefined, field: 'disk' | 'download') {
  if (!sizes) return;
  const values = platforms.flatMap((os) => (sizes[os] ? [sizes[os][field]] : []));
  const numbers = values.filter((v): v is number => !!v);
  if (!numbers.length || numbers.length !== values.length) return;
  const min = Math.min(...numbers),
    max = Math.max(...numbers);
  const unit = max >= 1024 ** 3 ? 3 : max >= 1024 ** 2 ? 2 : max >= 1024 ? 1 : 0;
  const suffix = ['B', 'KiB', 'MiB', 'GiB'][unit];
  const format = (n: number) => {
    const v = n / 1024 ** unit;
    const s = v < 0.1 ? '<0.1' : v.toFixed(unit === 3 || v < 10 ? 1 : 0).replace(/\.0$/, '');
    return document.documentElement.lang === 'pl' ? s.replace('.', ',') : s;
  };
  const low = format(min),
    high = format(max);
  return '≈ ' + (low === high ? low : low + '–' + high) + ' ' + suffix;
}

export function steamSizeLabel(sizes: SteamSizes) {
  return platforms
    .flatMap((os) => {
      const item = sizes[os];
      return item
        ? [
            [
              label(os),
              tr('Po instalacji') + ' ≈ ' + formatDiskSize(item.disk),
              item.download && tr('Do pobrania') + ' ≈ ' + formatDiskSize(item.download),
            ]
              .filter(Boolean)
              .join(' · '),
          ]
        : [];
    })
    .join('\n');
}

type Props = {
  game: SteamGame;
  metadata: boolean;
  check: (id: number) => Promise<boolean>;
};

function CheckSize({ game, metadata, check }: Props) {
  const [state, setState] = useState<'ready' | 'checking' | 'failed' | 'checked'>('ready');
  if (!game.canNative) return null;
  const pending = state === 'checking';
  async function request() {
    setState('checking');
    const ok = await check(game.appId).catch(() => false);
    setState(ok ? 'checked' : 'failed');
  }
  return (
    <div className="steam-size-lookup">
      {state === 'checked' ? (
        <span role="status">{tr('SteamCMD.net nie podał brakujących danych.')}</span>
      ) : metadata ? (
        <>
          {state === 'failed' && <span role="status">{tr('Nie udało się ustalić rozmiaru.')}</span>}
          <button
            type="button"
            onClick={() => void request()}
            disabled={pending}
            title={tr('Wyślij AppID tej gry do SteamCMD.net, aby sprawdzić rozmiar.')}
          >
            <RefreshCw size={13} aria-hidden="true" />
            {pending ? tr('Sprawdzanie…') : tr('Sprawdź w SteamCMD.net')}
          </button>
        </>
      ) : (
        <span>{tr('Aby sprawdzić online, włącz „Metadane Steam” w ustawieniach.')}</span>
      )}
    </div>
  );
}

export function SteamSizeTable({ game, metadata, check }: Props) {
  const sizes = game.installSizes;
  const rows = platforms.filter((os) => sizes?.[os]);
  return (
    <div className="steam-size-comparison">
      {sizes && rows.length > 0 ? (
        <table aria-label={tr('Szacowany rozmiar gry')}>
          <thead>
            <tr>
              <th scope="col">{tr('Wersja gry')}</th>
              <th scope="col">{tr('Po instalacji')}</th>
              <th scope="col">{tr('Do pobrania')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((os) => {
              const item = sizes[os]!;
              return (
                <tr key={os} data-version={os}>
                  <th scope="row">{label(os)}</th>
                  <td>≈ {formatDiskSize(item.disk)}</td>
                  <td>{item.download ? '≈ ' + formatDiskSize(item.download) : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p>{tr('Rozmiar niedostępny')}</p>
      )}
      {sizes && <small>{tr('Szacunek dla podstawowej gry, bez DLC i plików Protona.')}</small>}
      {(!sizes || rows.some((os) => !sizes[os]?.download)) && (
        <CheckSize key={game.appId} {...{ game, metadata, check }} />
      )}
    </div>
  );
}

export function NativeSize({
  game,
  metadata,
  check,
  platform,
  free,
  resume,
}: Props & {
  platform: NativePlatform;
  free: number;
  resume: boolean;
}) {
  const size = game.installSizes?.[platform];
  const low = !!size && !resume && size.disk > free;
  return (
    <>
      <dl
        className="steam-size-numbers"
        aria-live="polite"
        aria-atomic="true"
        aria-label={tr('Szacowany rozmiar gry')}
        title={tr('Szacunek dla podstawowej gry, bez DLC i plików Protona.')}
      >
        <div>
          <dt>
            <HardDrive size={15} aria-hidden="true" />
            {tr('Po instalacji')}
          </dt>
          <dd>{size ? '≈ ' + formatDiskSize(size.disk) : '—'}</dd>
        </div>
        <div>
          <dt>
            <ArrowDownToLine size={15} aria-hidden="true" />
            {resume ? tr('Pełne pobranie') : tr('Do pobrania')}
          </dt>
          <dd>{size?.download ? '≈ ' + formatDiskSize(size.download) : '—'}</dd>
        </div>
        <div className={low ? 'space-warning' : undefined}>
          <dt>
            <Database size={15} aria-hidden="true" />
            {tr('Wolne miejsce')}
          </dt>
          <dd>{formatDiskSize(free)}</dd>
        </div>
      </dl>
      {low && (
        <p className="steam-size-warning" role="alert">
          <TriangleAlert size={16} />
          {tr('Może zabraknąć miejsca. Wybierz inny dysk lub zwolnij około')}{' '}
          {formatDiskSize(size.disk - free)}.
        </p>
      )}
      {!size?.download && (
        <div className="native-size-missing">
          <span>
            {size
              ? tr('Brak rozmiaru pobierania.')
              : game.previousInstall
                ? tr('Rozmiar poprzedniej instalacji') + ' · ' + formatDiskSize(game.previousInstall.bytes)
                : tr('Brak danych dla tej wersji.')}
          </span>
          <CheckSize key={game.appId} {...{ game, metadata, check }} />
        </div>
      )}
    </>
  );
}
