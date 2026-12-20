import { SlidersHorizontal } from 'lucide-react';
import { tr, localizeError } from '../i18n';
import { useEffect, useState } from 'react';

export type ReshadeGame = { id: string; name: string; executable?: string };
export type ReshadeState = {
  managed?: boolean;
  verifiedFormat?: boolean;
  installed: boolean;
  presetPath: string | null;
  backupPath: string | null;
  shadersPath: string | null;
};
export type ReshadeApi = {
  inspect: (exe: string) => Promise<ReshadeState>;
  list: () => Promise<string[]>;
  importPreset: (file: string, name?: string) => Promise<string>;
  savePreset: (exe: string, name: string) => Promise<string>;
  applyPreset: (exe: string, file: string) => Promise<string>;
  chooseFile: () => Promise<string | null>;
};

/** Preset management only. Installation and removal are intentionally outside this panel. */
export function ReshadePresets({
  game,
  api,
  activePreset,
  onApplied,
}: {
  activePreset?: string;
  game: ReshadeGame;
  api: ReshadeApi;
  onApplied?: () => void;
}) {
  const [status, setStatus] = useState<ReshadeState | null>(null);
  const [presets, setPresets] = useState<string[]>([]);
  const [selected, setSelected] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const exe = game.executable;

  async function refresh() {
    setMessage('');
    const [state, entries] = await Promise.all([exe ? api.inspect(exe) : Promise.resolve(null), api.list()]);
    setStatus(state);
    setPresets(entries);
    if (!selected && entries.length)
      setSelected(entries.includes('Domyślny.ini') ? 'Domyślny.ini' : entries[0]);
  }
  useEffect(() => {
    refresh().catch((error) => setMessage(localizeError(error)));
  }, [game.id, exe]);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setMessage('');
    try {
      await action();
      await refresh();
      setMessage(tr('Gotowe.'));
    } catch (error) {
      setMessage(error instanceof Error ? localizeError(error) : tr('Operacja nie powiodła się.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="reshade-panel rs-card">
      <div className="rs-title">
        <h3>
          <SlidersHorizontal />
          {tr('Preset')}
        </h3>
        {activePreset && (
          <span title={activePreset}>
            {tr('W konfiguracji')} · {activePreset}
          </span>
        )}
      </div>
      <div className="rs-line">
        <select
          aria-label={tr('Biblioteka presetów')}
          value={selected}
          onChange={(event) => setSelected(event.target.value)}
          disabled={busy || !presets.length}
        >
          {presets.length ? (
            presets.map((preset) => (
              <option key={preset} value={preset}>
                {preset}
              </option>
            ))
          ) : (
            <option value="">{tr('Brak zapisanych presetów')}</option>
          )}
        </select>
        <button
          className="rs-primary"
          disabled={busy || !exe || !selected}
          onClick={() =>
            run(async () => {
              await api.applyPreset(exe!, selected);
              onApplied?.();
            })
          }
        >
          {tr('Zastosuj preset')}
        </button>
      </div>
      <details className="rs-library">
        <summary>{tr('Zapisz lub importuj preset')}</summary>
        <div className="rs-line">
          <input
            aria-label={tr('Nazwa presetu')}
            placeholder={tr('Nazwa presetu')}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <button
            disabled={busy || !exe || !name.trim()}
            onClick={() => run(() => api.savePreset(exe!, name))}
          >
            {tr('Zapisz preset tej gry')}
          </button>
        </div>
        <button
          disabled={busy}
          onClick={() =>
            run(async () => {
              const file = await api.chooseFile();
              if (file) await api.importPreset(file);
            })
          }
        >
          {tr('Importuj preset INI')}
        </button>
        <button disabled={busy} onClick={() => run(refresh)}>
          {tr('Odśwież')}
        </button>
        {status?.presetPath && (
          <small>
            {tr('Plik docelowy:')} <code>{status.presetPath}</code>
          </small>
        )}
      </details>
      {message && <p role="status">{message}</p>}
    </section>
  );
}
