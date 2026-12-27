import { useEffect, useRef, useState } from 'react';
import { HardDrive, ArrowDownToLine } from 'lucide-react';
import { tr } from '../i18n';
import { formatDiskSize } from '../StoragePanel';
import type { Details, Estimate, Product, Store } from './stores';

export function defaultLanguage(info: Estimate, preferred: string) {
  const langs = info.languages || [];
  return (
    langs.find((s) => s.startsWith(preferred)) ||
    langs.find((s) => s.startsWith('en')) ||
    langs[0] ||
    preferred
  );
}
function total(info: Estimate, language: string, addons: Details['addons'] = []) {
  const sum = (key: 'disk' | 'download') => {
    const base = (info[key] || 0) + (info.languagesSize?.[language]?.[key] || 0);
    return base > 0
      ? addons.reduce((n, table) => n + (table['*']?.[key] || 0) + (table[language]?.[key] || 0), base)
      : undefined;
  };
  return { disk: sum('disk'), download: sum('download') };
}
export function InstallSizes({ info, language, dlcs }: { info: Details; language: string; dlcs: boolean }) {
  const { disk, download } = total(info, language, dlcs ? info.addons : undefined);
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
  product,
  bytes,
  language,
}: {
  product: Product;
  bytes?: number;
  language: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [info, setInfo] = useState<Estimate | null>();
  const { store, id, version, unsupported } = product;
  useEffect(() => {
    const backend = window.gameManager?.stores;
    setInfo(undefined);
    if (!ref.current || !backend || bytes !== undefined || unsupported) return;
    let visible = false,
      done = false,
      timer: number;
    function schedule() {
      timer = window.setTimeout(() => {
        queue[store] = queue[store].then(async () => {
          if (!visible || done) return;
          const result = await backend!.estimate(id).catch(() => null);
          if (!visible) return;
          if (result?.deferred) {
            schedule();
            return;
          }
          done = true;
          setInfo(result);
        });
      }, 450);
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      window.clearTimeout(timer);
      if (visible && !done) schedule();
    });
    observer.observe(ref.current);
    return () => {
      visible = false;
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, [id, store, version, unsupported, bytes]);
  const estimate = info && total(info, defaultLanguage(info, language));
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
