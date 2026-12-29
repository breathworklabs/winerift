import { ChevronDown, CircleAlert, CircleCheck, FilePenLine, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { localizeError, tr } from './i18n';

export type LaunchCheckItem = {
  key: 'exe' | 'cwd' | 'wine' | 'proton' | 'prefix' | 'client' | 'private' | 'firejail';
  path: string;
  ok: boolean;
};

type Props = {
  id: string;
  onlyErrors?: boolean;
  inspect: (id: string) => Promise<LaunchCheckItem[]>;
  repair: () => Promise<void>;
  running: boolean;
  revision: number;
  onRecheck: () => void;
};

export function LaunchCheck({
  id,
  onlyErrors,
  inspect,
  repair,
  running,
  revision: checkRevision,
  onRecheck,
}: Props) {
  const [checks, setChecks] = useState<LaunchCheckItem[]>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    let active = true;
    setChecks(undefined);
    setError('');
    inspect(id)
      .then((data) => {
        if (active) setChecks(data);
      })
      .catch((reason) => {
        if (active) setError(localizeError(reason));
      });
    return () => {
      active = false;
    };
  }, [id, inspect, revision, checkRevision]);
  const labels = {
    exe: tr('Plik EXE'),
    cwd: tr('Katalog roboczy'),
    wine: 'Wine',
    proton: 'Proton',
    prefix: tr('Prefix gry'),
    client: tr('Klient Protona'),
    private: tr('Katalog prywatny'),
    firejail: 'Firejail',
  };
  const missing = checks?.filter((item) => !item.ok) ?? [];
  const status = error || missing.length ? 'error' : checks ? 'ok' : 'loading';
  async function changeExe() {
    setBusy(true);
    setError('');
    try {
      await repair();
      setRevision((value) => value + 1);
    } catch (reason) {
      setError(localizeError(reason));
    } finally {
      setBusy(false);
    }
  }
  if (onlyErrors && status !== 'error') return null;
  const StatusIcon = status === 'ok' ? CircleCheck : status === 'error' ? CircleAlert : RefreshCw;
  return (
    <section className="launch-check" data-status={status}>
      <div className="launch-check-row">
        <strong role="status">
          <StatusIcon size={17} aria-hidden="true" />
          {status === 'loading'
            ? tr('Sprawdzanie konfiguracji…')
            : status === 'ok'
              ? tr('Pliki startowe są dostępne')
              : tr('Sprawdź konfigurację gry')}
        </strong>
        <div className="launch-actions">
          <button onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>
            <ChevronDown size={15} aria-hidden="true" />
            {expanded ? tr('Ukryj ścieżki') : tr('Pokaż ścieżki')}
          </button>
          <button disabled={busy || status === 'loading'} onClick={onRecheck}>
            <RefreshCw size={14} aria-hidden="true" />
            {tr('Sprawdź ponownie')}
          </button>
          <button
            className="repair-exe"
            disabled={busy || running}
            onClick={changeExe}
            title={tr('Zmień EXE i katalog roboczy')}
            aria-label={tr('Zmień EXE i katalog roboczy')}
          >
            <FilePenLine size={15} aria-hidden="true" />
            {tr('Zmień EXE')}
          </button>
        </div>
      </div>
      <div className="launch-details">
        {error && <p role="alert">{error}</p>}
        {missing.length > 0 && (
          <p>
            {tr(
              'Sprawdź dostęp do dysku i wskazanych plików. Po zmianie EXE katalog roboczy zostanie ustawiony na folder nowego pliku.'
            )}
          </p>
        )}
        {(expanded ? checks : missing)?.map((item) => (
          <div className="launch-path" key={item.key} data-ok={item.ok}>
            <span>
              {item.ok ? '✓' : '×'} {labels[item.key]}
            </span>
            <code>{item.path || tr('Nie skonfigurowano')}</code>
          </div>
        ))}
      </div>
    </section>
  );
}
