import { Activity, Keyboard, Layers, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { localizeError, tr } from '../i18n';

import { DxvkDialog, type DxvkAction, type DxvkProgress } from './DxvkDialog';
type GraphicsReport = {
  dxvkPackage: string;
  version?: string;
  preset?: string;
  presetName?: string;
  overlay?: number;
  effects?: number;
  expected: string[];
  compiled: string[];
  errors: string[];
  logTime?: string;
  stale: boolean;
  installed: boolean;
  managed: boolean;
  backup: boolean;
  override: boolean;
  proxy?: string;
  runtime: 'wine' | 'proton' | 'script';
  dxvk: {
    level?: number;
    canUpdate?: boolean;
    detected: boolean;
    canInstall: boolean;
    backup: boolean;
    version?: string;
  };
};
type Action = 'shortcuts' | 'repair' | 'restore';
export type GraphicsApi = {
  checkDxvk(id: string): Promise<{ version: string; newer: boolean | null }>;
  report(id: string): Promise<GraphicsReport>;
  change(
    id: string,
    request: {
      exe: string;
      version?: string;
      action: Action | DxvkAction;
      confirmed: true;
      overlay?: number;
      effects?: number;
    },
    onProgress?: (progress: DxvkProgress) => void
  ): Promise<void>;
};
const keys = new Map<number, string>([
  [46, 'Delete'],
  [35, 'End'],
  [36, 'Home'],
  [45, 'Insert'],
]);
for (let i = 0; i < 12; i++) keys.set(112 + i, 'F' + (i + 1));
function shortcut(value?: number) {
  if (value === 0) return tr('Wyłączony');
  return value === undefined ? '—' : (keys.get(value) ?? 'VK ' + value);
}
export function GraphicsPanel({
  gameName,
  api,
  id,
  exe,
  revision,
  onPreset,
}: {
  gameName: string;
  onPreset: (name: string) => void;
  api: GraphicsApi;
  id: string;
  exe: string;
  revision: number;
}) {
  const [pending, setPending] = useState<DxvkAction>();
  const [data, setData] = useState<GraphicsReport>();
  const [release, setRelease] = useState<Awaited<ReturnType<GraphicsApi['checkDxvk']>>>();
  async function checkDxvk() {
    setBusy(true);
    setRelease(undefined);
    setError('');
    setMessage('');
    try {
      setRelease(await api.checkDxvk(id));
    } catch (reason) {
      setError(localizeError(reason));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => setRelease(undefined), [id, exe, revision]);
  const [draft, setDraft] = useState<{ overlay: number; effects: number }>();
  const overlay = draft?.overlay ?? data?.overlay ?? 46;
  const effects = draft?.effects ?? data?.effects ?? 0;
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let active = true;
    if (!reload) setError('');

    api
      .report(id)
      .then((result) => {
        if (!active) return;
        setData(result);
        onPreset(result.presetName || result.preset?.split('/').pop() || '');
      })
      .catch((reason) => {
        if (active) setError(localizeError(reason));
      });
    return () => {
      active = false;
    };
  }, [api, id, exe, revision, reload, onPreset]);
  async function change(action: Action) {
    const prompts = {
      shortcuts: tr('Zapisać wybrane skróty w ReShade.ini?'),
      repair: tr(
        'Zapisać kopię ReShade.ini, ustawić lokalne ścieżki shaderów i presetu oraz zastąpić skróty?'
      ),
      restore: tr('Przywrócić ReShade.ini z kopii sprzed naprawy?'),
    };
    const details =
      action === 'repair' || action === 'shortcuts'
        ? '\n' + shortcut(overlay) + ' / ' + shortcut(effects)
        : '';
    if (busy || !window.confirm(prompts[action] + details + '\n' + exe)) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await api.change(id, { exe, action, confirmed: true, overlay, effects, version: release?.version });
      setRelease(undefined);
      if (action === 'repair' || action === 'restore' || action === 'shortcuts') setDraft(undefined);
      setMessage(tr('Zapisano zmiany. Uruchom grę, aby sprawdzić wynik.'));
      setReload((n) => n + 1);
    } catch (reason) {
      setError(localizeError(reason));
      setReload((n) => n + 1);
    } finally {
      setBusy(false);
    }
  }
  const dxvkError =
    data &&
    !data.stale &&
    !data.compiled.length &&
    data.errors.some((line) => /DXGI_ERROR_UNSUPPORTED|Failed to create empty texture/i.test(line));
  const dirty = data && (overlay !== data.overlay || effects !== (data.effects ?? 0));
  const invalid = overlay === effects || !keys.has(overlay) || (effects !== 0 && !keys.has(effects));
  const summary = data?.errors.length
    ? tr('Błędy w logu') + ' · ' + data.errors.length
    : !data?.logTime
      ? tr('Brak logu')
      : data.stale
        ? tr('Starszy log')
        : data.expected.length
          ? tr('Shadery') + ' · ' + data.compiled.length + '/' + data.expected.length
          : tr('Ostatni log');
  return (
    <section className="graphics-report">
      {pending && data && (
        <DxvkDialog
          action={pending}
          name={gameName}
          exe={exe}
          version={pending === 'updateDxvk' ? release?.version : data.dxvkPackage}
          rollback={!!data.dxvk.level}
          execute={(progress) =>
            api.change(id, { exe, action: pending, confirmed: true, version: release?.version }, progress)
          }
          onFinish={() => {
            setRelease(undefined);
            setError('');
            setMessage('');
            setReload((n) => n + 1);
          }}
          onClose={() => setPending(undefined)}
        />
      )}
      {!data && !error && <p>{tr('Sprawdzanie konfiguracji…')}</p>}
      {data && (
        <>
          {data.installed && (
            <section className="rs-card">
              <div className="rs-title">
                <h3>
                  <Keyboard />
                  {tr('Skróty klawiszowe')}
                </h3>
                <button
                  className="rs-link"
                  disabled={busy}
                  onClick={() => setDraft({ overlay: 46, effects: 35 })}
                >
                  <RotateCcw />
                  {tr('Domyślne')} · Delete / End
                </button>
              </div>
              <fieldset disabled={busy} className="rs-shortcuts">
                <label>
                  {tr('Menu ReShade')}
                  <select
                    value={overlay}
                    onChange={(e) => setDraft({ overlay: Number(e.target.value), effects })}
                  >
                    {!keys.has(overlay) && <option value={overlay}>{shortcut(overlay)}</option>}
                    {[...keys].map(([code, name]) => (
                      <option key={code} value={code}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {tr('Włącz / wyłącz efekty')}
                  <select
                    value={effects}
                    onChange={(e) => setDraft({ overlay, effects: Number(e.target.value) })}
                  >
                    <option value={0}>{shortcut(0)}</option>
                    {effects !== 0 && !keys.has(effects) && (
                      <option value={effects}>{shortcut(effects)}</option>
                    )}
                    {[...keys].map(([code, name]) => (
                      <option key={code} value={code}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  className="rs-primary"
                  disabled={invalid || !dirty}
                  onClick={() => change('shortcuts')}
                >
                  {tr('Zapisz skróty')}
                </button>
              </fieldset>
              {invalid && (
                <p className="graphics-warning">
                  {overlay === effects ? tr('Wybierz różne skróty.') : tr('Wybierz obsługiwane klawisze.')}
                </p>
              )}
            </section>
          )}
          {data.installed && (
            <details className="rs-fold rs-diagnostics">
              <summary>
                <Activity />
                {tr('Diagnostyka grafiki')}
                <span className={data.errors.length || data.stale ? 'graphics-warning' : ''}>{summary}</span>
              </summary>
              <div className="rs-body">
                <button
                  className="rs-link"
                  disabled={busy}
                  onClick={() => {
                    setMessage('');
                    setReload((n) => n + 1);
                  }}
                >
                  {tr('Sprawdź logi')}
                </button>
                {data.installed && (
                  <div className="graphics-log">
                    {data.logTime ? (
                      <>
                        <b>
                          {tr('Ostatni log')} · {new Date(data.logTime).toLocaleString()}{' '}
                          {data.version && ' · ReShade ' + data.version}
                        </b>
                        {data.stale && (
                          <p className="graphics-warning">
                            {tr('Log może być nieaktualny. Uruchom grę i sprawdź ponownie.')}
                          </p>
                        )}
                        {!!data.expected.length && (
                          <p>
                            {tr('Kompilacja shaderów presetu')} · {data.compiled.length}/
                            {data.expected.length}
                          </p>
                        )}
                        <div className="graphics-effects">
                          {data.expected.map((effect) => (
                            <code key={effect}>
                              {data.compiled.includes(effect) ? '✓' : '?'} {effect}
                            </code>
                          ))}
                        </div>
                        {data.errors.length > 0 && (
                          <details>
                            <summary>
                              {tr('Błędy w logu')} ({data.errors.length})
                            </summary>
                            <pre>{data.errors.join('\n')}</pre>
                          </details>
                        )}
                      </>
                    ) : (
                      <p>{tr('Brak logu ReShade. Uruchom grę i sprawdź ponownie.')}</p>
                    )}
                    <small>{tr('Kompilacja nie potwierdza widocznego efektu. Porównaj obraz w grze.')}</small>
                  </div>
                )}
                <p>
                  {data.proxy === 'd3d9.dll' ? 'D3D9' : 'DXGI'} ·{' '}
                  {data.override ? tr('Przy starcie gry') + ' · n,b' : tr('Bez wymuszenia przez aplikację')}
                </p>
                {data.preset && <code>{data.preset}</code>}
              </div>
            </details>
          )}
          <details className="rs-fold">
            <summary>
              <Layers />
              DXVK
              <span>
                {data.dxvk.detected
                  ? '✓ ' + (data.dxvk.version || tr('Wykryto'))
                  : data.runtime === 'proton'
                    ? tr('Zarządzany przez Proton')
                    : data.dxvk.canInstall
                      ? tr('Dostępna instalacja')
                      : tr('Nie potwierdzono')}
              </span>
            </summary>
            <div className="rs-body">
              {data.runtime === 'wine' && !data.dxvk.detected && (
                <p className={dxvkError ? 'graphics-warning' : ''}>
                  {dxvkError
                    ? tr('Błąd DXGI w logu. Sprawdź DXVK w tym prefixie.')
                    : tr('Przy problemach z Direct3D 11 sprawdź DXVK. Nie każda gra go wymaga.')}
                </p>
              )}
              <p className="rs-path">
                <code>{exe}</code>
              </p>
              {data.dxvk.canInstall && !data.dxvk.detected && (
                <button disabled={busy} onClick={() => setPending('installDxvk')}>
                  {tr('Instaluj DXVK')}
                </button>
              )}
              {data.runtime === 'proton' && (
                <p>{tr('Wersję DXVK zmienisz razem z Protonem w ustawieniach gry.')}</p>
              )}
              {data.runtime === 'wine' && data.dxvk.detected && (
                <>
                  <button disabled={busy} onClick={checkDxvk}>
                    {tr('Sprawdź aktualizacje DXVK')}
                  </button>
                  {release && (
                    <p>
                      {tr('Najnowsze wydanie')} · DXVK {release.version} —{' '}
                      {release.newer === null
                        ? tr('Nie rozpoznano lokalnej wersji.')
                        : !release.newer
                          ? tr('Brak nowszej wersji.')
                          : data.dxvk.canUpdate
                            ? tr('Dostępna aktualizacja.')
                            : tr('Sprawdź wersje bibliotek i dostępność Winetricks.')}
                    </p>
                  )}
                  {release?.newer && data.dxvk.canUpdate && (
                    <button disabled={busy} onClick={() => setPending('updateDxvk')}>
                      {tr('Aktualizuj DXVK')} {release.version}
                    </button>
                  )}
                </>
              )}
              {data.dxvk.level ? (
                <button disabled={busy} onClick={() => setPending('restoreDxvk')}>
                  {tr('Cofnij aktualizację DXVK')}
                </button>
              ) : (
                data.dxvk.backup && (
                  <button disabled={busy} onClick={() => setPending('restoreDxvk')}>
                    {tr('Cofnij instalację DXVK')}
                  </button>
                )
              )}
            </div>
          </details>
          {(data.installed || data.backup) && (
            <details className="rs-fold rs-maintenance">
              <summary>
                <RotateCcw />
                {tr('Naprawa i kopia ustawień')}
              </summary>
              <div className="rs-body">
                <p>{tr('Naprawa ustawia lokalne ścieżki shaderów i presetu oraz wybrane powyżej skróty.')}</p>
                {data.installed && (
                  <button disabled={busy || invalid} onClick={() => change('repair')}>
                    {tr('Napraw konfigurację')}
                  </button>
                )}
                {data.backup && (
                  <button className="rs-restore" disabled={busy} onClick={() => change('restore')}>
                    {tr('Przywróć ReShade.ini')}
                  </button>
                )}
              </div>
            </details>
          )}
        </>
      )}
      {!data && error && (
        <button className="rs-link" onClick={() => setReload((n) => n + 1)}>
          {tr('Sprawdź ponownie')}
        </button>
      )}
      {busy && <p role="status">{tr('Trwa zmiana konfiguracji…')}</p>}
      {message && <p role="status">{message}</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
