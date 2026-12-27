import { tr, localizeError } from './i18n';
import { useLayoutEffect, useRef, useState } from 'react';

export type DeletableGame = {
  store?: unknown;
  id: string;
  name: string;
  installDir?: string;
  executable?: string;
  winePrefix?: string;
  runtimeKind?: string;
  protonCompatDataPath?: string;
};

type Props = {
  game: DeletableGame;
  onDelete: (request: { id: string; deleteInstall: boolean; deletePrefix: boolean }) => Promise<unknown>;
  onClose: () => void;
};

export function DeleteGameDialog({ game, onDelete, onClose }: Props) {
  const [deleteInstall, setDeleteInstall] = useState(!!game.store);
  const [deletePrefix, setDeletePrefix] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  const proton = game.runtimeKind === 'proton';
  const prefix = proton ? game.protonCompatDataPath : game.winePrefix;
  const contains = (dir?: string, child?: string) =>
    !!dir && !!child && (dir === child || child.startsWith(dir.replace(/\/+$/, '') + '/'));
  const incomplete =
    deleteInstall !== deletePrefix &&
    (deleteInstall ? contains(game.installDir, prefix) : contains(prefix, game.installDir));
  const files = deleteInstall || deletePrefix;

  async function submit() {
    setBusy(true);
    setError('');
    try {
      await onDelete({ id: game.id, deleteInstall, deletePrefix });
    } catch (reason) {
      setError(localizeError(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="delete-dialog"
      aria-labelledby="delete-game-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <h2 id="delete-game-title">
        {tr('Usuń')} {game.name}
      </h2>
      <p>{tr('Wybierz, które elementy usunąć. Katalogi zostaną przeniesione do kosza.')}</p>
      <label className="delete-option">
        <input
          type="checkbox"
          checked={deleteInstall}
          disabled={!!game.store || !game.installDir || busy}
          onChange={(event) => setDeleteInstall(event.target.checked)}
        />
        <span>
          <strong>{tr('Usuń katalog gry')}</strong>
          <small>{game.installDir || tr('Nie skonfigurowano katalogu gry')}</small>
        </span>
      </label>
      <label className="delete-option">
        <input
          type="checkbox"
          checked={deletePrefix}
          disabled={!prefix || busy}
          onChange={(event) => setDeletePrefix(event.target.checked)}
        />
        <span>
          <strong>{proton ? tr('Usuń prefix Proton') : tr('Usuń prefix Wine')}</strong>
          <small>{prefix || tr('Nie skonfigurowano prefixu')}</small>
        </span>
      </label>
      {incomplete && (
        <p role="alert" className="delete-warning">
          {tr('Wybrany katalog zawiera drugi katalog. Zaznacz oba, aby przenieść je razem do kosza.')}
        </p>
      )}
      {deletePrefix && !deleteInstall && contains(prefix, game.executable) && (
        <p role="alert" className="delete-warning">
          {tr(
            'W tym prefixie znajduje się plik EXE gry. Razem z prefixem przeniesiesz do kosza także pliki gry.'
          )}
        </p>
      )}
      {files && !incomplete && (
        <p className="delete-warning">
          {tr('Przed usunięciem utworzymy kopię wykrytych zapisów. Sprawdź ich listę w zakładce Zapisy.')}
        </p>
      )}
      {!files && <p className="delete-note">{tr('Usunięty zostanie tylko wpis z biblioteki.')}</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="delete-actions">
        <button type="button" disabled={busy} onClick={onClose}>
          {tr('Anuluj')}
        </button>
        <button type="button" disabled={busy || incomplete} onClick={submit}>
          {busy ? tr('Usuwanie…') : files ? tr('Przenieś do kosza…') : tr('Usuń z biblioteki')}
        </button>
      </div>
    </dialog>
  );
}
