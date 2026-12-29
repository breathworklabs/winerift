import { useEffect, useRef, useState } from 'react';
import { HardDrive, ArrowDownToLine } from 'lucide-react';
import { tr } from '../i18n';
import { formatDiskSize } from '../StoragePanel';
import { titles, type Details, type Estimate, type Product, type Store } from './stores';
import { defaultLanguage, installSize } from '../installSize';

export function recentEstimate(saved?: Estimate) {
  return saved?.expiresAt && saved.expiresAt > Date.now() ? saved : undefined;
}

// A game waiting for installation has no local playtime, runtime or ReShade.
// Reuse the card's estimate without requesting a second manifest on hover.
export function StoreOverlay({
  active,
  product,
  language,
  saved,
}: {
  active: boolean;
  product: Product;
  language: string;
  saved?: Estimate;
}) {
  const info = product.unsupported ? undefined : recentEstimate(saved);
  const size = info && installSize(info, defaultLanguage(info, language));
  return (
    <span className="game-cover-overlay store-overlay" aria-hidden={!active}>
      <span className="game-cover-overlay-row">
        <span>{tr('Sklep')}</span>
        <strong>{titles[product.store]}</strong>
      </span>
      {size?.disk && (
        <span className="game-cover-overlay-row">
          <span>{tr('Po instalacji')}</span>
          <strong>≈ {formatDiskSize(size.disk)}</strong>
        </span>
      )}
      {size?.download && (
        <span className="game-cover-overlay-row">
          <span>{tr('Do pobrania')}</span>
          <strong>≈ {formatDiskSize(size.download)}</strong>
        </span>
      )}
      {!size?.download && product.version && (
        <span className="game-cover-overlay-row">
          <span>{tr('Wersja')}</span>
          <strong title={product.version}>{product.version}</strong>
        </span>
      )}
    </span>
  );
}

export function InstallSizes({
  info,
  language,
  addons,
}: {
  info: Estimate;
  language: string;
  addons?: Details['addons'];
}) {
  const { disk, download } = installSize(info, language, addons);
  if (!disk && !download) return null;
  return (
    <div className="install-sizes">
      <div>
        <span>
          <HardDrive size={15} />
          {tr('Po instalacji')}
        </span>
        <b>{disk ? '≈ ' + formatDiskSize(disk) : '—'}</b>
      </div>
      <div>
        <span>
          <ArrowDownToLine size={15} />
          {tr('Do pobrania')}
        </span>
        <b>{download ? '≈ ' + formatDiskSize(download) : '—'}</b>
      </div>
    </div>
  );
}

// Only one visible card per store requests manifest data at a time.
const queue: Record<Store, Promise<void>> = { epic: Promise.resolve(), gog: Promise.resolve() };
export function StoreSize({
  active,
  product,
  bytes,
  language,
  saved,
  lookup,
}: {
  active: boolean;
  product: Product;
  bytes?: number;
  language: string;
  saved?: Estimate;
  lookup: (product: Product) => Promise<Estimate | null>;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [response, setResponse] = useState<{ game: Product; value: Estimate | null }>();
  const { store, unsupported } = product;
  const known = recentEstimate(saved);
  const info =
    bytes === undefined && !unsupported
      ? (known ?? (response?.game === product ? response.value : undefined))
      : undefined;
  useEffect(() => {
    if (!active || !ref.current || known || bytes !== undefined || unsupported) return;
    let visible = false,
      done = false,
      delay = 450,
      timer: number;
    function schedule() {
      timer = window.setTimeout(() => {
        queue[store] = queue[store].then(async () => {
          if (!visible || done) return;
          const result = await lookup(product).catch(() => null);
          if (!visible) return;
          if (result?.deferred) {
            // An installation or account refresh can keep the store busy.
            delay = Math.min(15000, delay * 2);
            schedule();
            return;
          }
          done = true;
          setResponse({ game: product, value: result });
        });
      }, delay);
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      window.clearTimeout(timer);
      if (visible && !done) schedule();
    });
    observer.observe(ref.current);
    return () => {
      done = true;
      visible = false;
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, [active, product, store, unsupported, bytes, known, lookup]);
  const estimate = info && installSize(info, defaultLanguage(info, language));
  const size = bytes ?? estimate?.disk;
  const pending = !unsupported && info === undefined;
  const label =
    size === undefined
      ? pending
        ? tr('Sprawdzanie…')
        : tr('Rozmiar niedostępny')
      : (bytes === undefined ? tr('Po instalacji') : tr('Na dysku')) +
        ' · ' +
        formatDiskSize(size) +
        (estimate?.download ? ' · ' + tr('Do pobrania') + ' · ' + formatDiskSize(estimate.download) : '');
  return (
    <span className="store-size" ref={ref} title={label} aria-label={label}>
      <HardDrive size={13} />
      {size === undefined ? (pending ? '…' : '—') : (bytes === undefined ? '≈ ' : '') + formatDiskSize(size)}
    </span>
  );
}
