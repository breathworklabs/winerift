import { Clock3, Gauge, HardDrive } from 'lucide-react';
import { tr } from '../i18n';
import type { NativeProgress } from './types';
import { DownloadMeter } from './DownloadMeter';

type Props = { title: string; progress?: NativeProgress };

function size(bytes: number) {
  const steps = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  const index = Math.min(steps.length - 1, Math.max(0, Math.floor(Math.log2(bytes || 1) / 10)));
  const count = bytes / 1024 ** index;
  const digits = !index || count >= 1000 ? 0 : index >= 3 && count < 10 ? 2 : 1;
  const value = count.toFixed(digits).replace(/\.0+$/, '');
  return (document.documentElement.lang === 'pl' ? value.replace('.', ',') : value) + ' ' + steps[index];
}

function remaining(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  if (minutes >= 60)
    return Math.floor(minutes / 60) + ' ' + tr('godz.') + (minutes % 60 ? ' ' + (minutes % 60) + ' min' : '');
  if (minutes) return minutes + ' min' + (seconds % 60 ? ' ' + (seconds % 60) + ' s' : '');
  return seconds + ' s';
}

function percentLabel(value?: number) {
  return value === undefined ? undefined : Math.floor(value) + '%';
}

export function NativeDownload({ title, progress }: Props) {
  const { received, total, speed, eta, percent, count, part, phase } = progress || {};
  const tool = phase === 'tool';
  const displayStats = received !== undefined || speed !== undefined || phase === 'downloading';
  return (
    <div className="native-progress">
      <div className="native-progress-heading">
        <div>
          <h3 role="status">{title}</h3>
          {total && count && count > 1 ? (
            <small>
              {tr('Pakiet')} {part}/{count}
            </small>
          ) : null}
        </div>
        {percent !== undefined && <strong>{percentLabel(percent)}</strong>}
      </div>
      <DownloadMeter value={percent} label={tr('Postęp instalacji') + ' · ' + title} />
      {displayStats && (
        <dl
          className="native-stats"
          title={
            tool
              ? undefined
              : tr('Rozmiar plików po rozpakowaniu. Prędkość i czas obliczamy na podstawie zapisu na dysku.')
          }
        >
          <div>
            <dt>
              <HardDrive size={15} aria-hidden="true" />
              {tool ? tr('Pobrano') : tr('Na dysku')}
            </dt>
            <dd>
              {received === undefined ? '—' : size(received)}
              {total ? <span> / {size(total)}</span> : null}
            </dd>
          </div>
          <div>
            <dt>
              <Gauge size={15} aria-hidden="true" />
              {tool ? tr('Prędkość pobierania') : tr('Prędkość zapisu')}
            </dt>
            <dd>{speed ? size(speed) + '/s' : '—'}</dd>
          </div>
          <div title={tr('Szacowany czas do końca')}>
            <dt>
              <Clock3 size={15} aria-hidden="true" />
              {tr('Pozostało')}
            </dt>
            <dd>{eta ? '≈ ' + remaining(eta) : '—'}</dd>
          </div>
        </dl>
      )}
    </div>
  );
}

export function NativeDownloadMini({ name, title, progress }: Props & { name: string }) {
  const { speed, eta, percent, phase, total, count } = progress || {};
  const numbers = phase === 'downloading' && speed && (total || count === 1);
  return (
    <span className="native-mini-info">
      <span>
        <strong>{name}</strong>
        {percent !== undefined && <b>{percentLabel(percent)}</b>}
      </span>
      <small>
        {numbers ? size(speed) + '/s' + (eta ? ' · ' + tr('Pozostało') + ' ≈ ' + remaining(eta) : '') : title}
      </small>
      {phase !== 'qr' && <DownloadMeter label={title} value={percent} />}
    </span>
  );
}
