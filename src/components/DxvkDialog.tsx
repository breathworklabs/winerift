import { useEffect, useRef, useState } from 'react';
import { CircleCheck, Layers, TriangleAlert } from 'lucide-react';
import { tr, localizeError } from '../i18n';

export type DxvkAction = 'installDxvk' | 'updateDxvk' | 'restoreDxvk';
export type DxvkProgress = {
  stage:
    'prepare' | 'cache' | 'download' | 'verify' | 'backup' | 'install' | 'inspect' | 'rollback' | 'restore';
  bytes?: number;
  total?: number;
};
type Props = {
  name: string;
  exe: string;
  action: DxvkAction;
  version?: string;
  rollback: boolean;
  execute: (progress: (next: DxvkProgress) => void) => Promise<void>;
  onClose: () => void;
  onFinish: () => void;
};

export function DxvkDialog({ name, exe, action, version, rollback, execute, onClose, onFinish }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [phase, setPhase] = useState<'confirm' | 'running' | 'done' | 'failed'>('confirm');
  const [progress, setProgress] = useState<DxvkProgress>({ stage: 'prepare' });
  const [error, setError] = useState('');
  const running = phase === 'running',
    restore = action === 'restoreDxvk',
    update = action === 'updateDxvk';
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    element.querySelector('button')?.focus();
    return () => element.close();
  }, []);
  useEffect(() => {
    if (phase === 'done' || phase === 'failed') dialog.current?.querySelector('button')?.focus();
  }, [phase]);
  const title = restore
    ? rollback
      ? tr('Cofnij aktualizację DXVK')
      : tr('Cofnij instalację DXVK')
    : (update ? tr('Aktualizacja DXVK') : tr('Instalacja DXVK')) + ' ' + version;
  const stages = {
    prepare: tr('Sprawdzanie środowiska gry'),
    cache: tr('Sprawdzanie lokalnego pakietu i sumy SHA-256'),
    download: tr('Pobieranie z GitHub'),
    verify: tr('Weryfikacja sumy SHA-256'),
    backup: tr('Tworzenie kopii plików gry'),
    install: tr('Instalowanie bibliotek przez Winetricks'),
    inspect: tr('Sprawdzanie zainstalowanych bibliotek'),
    rollback: tr('Przywracanie plików po błędzie'),
    restore: tr('Przywracanie plików z kopii'),
  };
  const { bytes = 0, total, stage } = progress;
  const percent =
    stage === 'download' && total ? Math.min(100, Math.floor((bytes * 100) / total)) : undefined;
  async function start() {
    if (phase !== 'confirm') return;
    setPhase('running');
    try {
      await execute(setProgress);
      setPhase('done');
    } catch (reason) {
      setError(localizeError(reason));
      setPhase('failed');
    } finally {
      onFinish();
    }
  }
  return (
    <dialog
      ref={dialog}
      className="dxvk-dialog"
      aria-labelledby="dxvk-title"
      aria-describedby="dxvk-description"
      onCancel={(event) => {
        event.preventDefault();
        if (!running) onClose();
      }}
    >
      <header>
        {phase === 'done' ? <CircleCheck /> : phase === 'failed' ? <TriangleAlert /> : <Layers />}
        <div>
          <small>{name} · Wine</small>
          <h2 id="dxvk-title">
            {phase === 'done'
              ? restore
                ? tr('Przywrócono pliki DXVK')
                : tr('Zainstalowano DXVK') + ' ' + version
              : phase === 'failed'
                ? tr('Nie udało się zmienić DXVK')
                : title}
          </h2>
        </div>
      </header>
      <div id="dxvk-description">
        {phase === 'confirm' &&
          (restore ? (
            <p>
              {rollback
                ? tr('Przywrócić wersję DXVK sprzed ostatniej aktualizacji?')
                : tr('Przywrócić pliki sprzed instalacji DXVK w tym prefixie?')}
            </p>
          ) : (
            <>
              <p>
                {tr(
                  'Zmiana dotyczy tylko tej gry. Przed instalacją zapiszemy kopię bibliotek i ustawień Wine.'
                )}
              </p>
              <p>
                {tr('Jeśli pakietu nie ma na dysku, pobierzemy go z GitHub. Sprawdzimy też sumę SHA-256.')}
              </p>
            </>
          ))}
        {running && (
          <div role="status">
            <div className="dxvk-stage">
              <span>{stages[stage]}</span>
              {stage === 'download' && (
                <span>
                  {(bytes / 1e6).toFixed(1)} MB {percent !== undefined && ' · ' + percent + '%'}
                </span>
              )}
            </div>
            <progress aria-label={stages[stage]} value={percent} max={100} />
            <p>{tr('Poczekaj na zakończenie operacji. Nie zamykaj aplikacji.')}</p>
          </div>
        )}
        {phase === 'failed' && <p role="alert">{error}</p>}
        {phase === 'done' && <p role="status">{tr('Uruchom grę, aby sprawdzić wynik.')}</p>}
      </div>
      <details>
        <summary>{tr('Ścieżka do gry')}</summary>
        <code>{exe}</code>
      </details>
      {!running && (
        <footer>
          {phase === 'confirm' ? (
            <>
              <button type="button" onClick={onClose}>
                {tr('Anuluj')}
              </button>
              <button type="button" className="rs-primary" onClick={start}>
                {restore ? tr('Przywróć') : update ? tr('Aktualizuj DXVK') : tr('Zainstaluj')}
              </button>
            </>
          ) : (
            <button type="button" className="rs-primary" onClick={onClose}>
              {tr('Zamknij')}
            </button>
          )}
        </footer>
      )}
    </dialog>
  );
}
