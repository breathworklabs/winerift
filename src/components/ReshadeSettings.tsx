import './reshade-workflow.css';
import { Folder, Package, Download, SlidersHorizontal } from 'lucide-react';
import { useEffect, useState } from 'react';
import { tr, localizeError } from '../i18n';
import { ReshadePresets, type ReshadeApi } from './ReshadePresets';
import { ReshadeInstallPanel, type ReshadeInstallProps } from './ReshadeInstallPanel';

import { GraphicsPanel, type GraphicsApi } from './GraphicsPanel';
type Api = GraphicsApi &
  ReshadeApi &
  Pick<ReshadeInstallProps, 'chooseDll' | 'chooseShaderDirectory' | 'install' | 'remove'> & {
    sourceGames(id: string): Promise<Array<{ id: string; name: string }>>;
    copyFromGame(
      target: string,
      source: string,
      proxy?: 'dxgi.dll' | 'd3d9.dll'
    ): Promise<{ source: string }>;
  };
type Game = { id: string; name: string; executable?: string; launchScript?: string };
export function ReshadeSettings({
  game,
  api,
  getScriptProfile,
  openEdit,
  steam,
}: {
  game: Game;
  api: Api;
  getScriptProfile: (id: string) => Promise<{ executablePathHint?: string }>;
  openEdit: () => void;
  steam?: { preset?: string; onChange: () => void };
}) {
  const [checked, setChecked] = useState<{
    id: string;
    exe?: string;
    installed?: boolean;
    managed?: boolean;
    verifiedFormat?: boolean;
    inferred?: boolean;
  }>({ id: game.id });
  const [proxy, setProxy] = useState<'dxgi.dll' | 'd3d9.dll'>('dxgi.dll');
  const [activePreset, setActivePreset] = useState('');
  const [reportVersion, setReportVersion] = useState(0);
  const [revision, setRevision] = useState(0);
  const [sources, setSources] = useState<Array<{ id: string; name: string }> | null>(null),
    [sourceId, setSourceId] = useState(''),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState('');
  useEffect(() => {
    let active = true;
    setSources(null);
    void api
      .sourceGames(game.id)
      .then((items) => {
        if (active) {
          setSources(items);
          setSourceId(items[0]?.id || '');
        }
      })
      .catch(() => {
        if (active) setSources([]);
      });
    return () => {
      active = false;
    };
  }, [game.id, revision]);
  async function enable() {
    if (!sourceId || busy) return;
    if (
      steam &&
      !window.confirm(
        game.name +
          '\n' +
          game.executable +
          '\n\n' +
          tr('Zainstalować ReShade i preset z wybranej gry? WineRift utworzy kopię poprzednich plików.')
      )
    )
      return;
    setBusy(true);
    setMessage('');
    try {
      const result = await api.copyFromGame(game.id, sourceId, proxy);
      setMessage(
        `${tr('Skopiowano ReShade i aktywny preset z gry')}: ${result.source}. ${tr('Uruchom grę, aby sprawdzić działanie.')}`
      );
      setRevision((n) => n + 1);
      steam?.onChange();
    } catch (error) {
      setMessage(localizeError(error));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    let active = true;
    setChecked({ id: game.id });
    void (async () => {
      try {
        const hint =
          !game.executable && game.launchScript
            ? (await getScriptProfile(game.id)).executablePathHint
            : undefined;
        const exe = game.executable || hint;
        if (!exe) {
          if (active) setChecked({ id: game.id });
          return;
        }
        const result = await api.inspect(exe);
        if (active)
          setChecked({
            id: game.id,
            exe,
            installed: result.installed,
            managed: result.managed,
            verifiedFormat: result.verifiedFormat,
            inferred: !!hint,
          });
      } catch {
        if (active) setChecked({ id: game.id });
      }
    })();
    return () => {
      active = false;
    };
  }, [game.id, game.executable, game.launchScript, revision]);
  const current = checked.id === game.id ? checked : { id: game.id };
  const exe = current.exe;
  const presets = exe && (
    <ReshadePresets
      game={{ ...game, executable: exe }}
      api={api}
      activePreset={steam?.preset || activePreset}
      onApplied={() => {
        setReportVersion((n) => n + 1);
        steam?.onChange();
      }}
    />
  );
  return (
    <div className="reshade-workflow">
      {!steam && (
        <header className="rs-heading">
          <h2>ReShade</h2>
          {exe && (
            <span className={current.installed ? 'rs-ready' : 'rs-inactive'}>
              {current.installed ? tr('Wykryto') : tr('Nie wykryto')}
            </span>
          )}
        </header>
      )}
      {current.managed && !current.installed && (
        <p role="alert">{tr('Brakuje DLL. Przywróć kopię w sekcji instalacji i ponownie włącz ReShade.')}</p>
      )}
      {message && <p role="status">{message}</p>}
      {!exe ? (
        <div className="rs-card">
          <p>{tr('Wskaż plik EXE gry w ustawieniach, aby zarządzać ReShade.')}</p>
          <button onClick={openEdit}>{tr('Wskaż plik EXE gry')}</button>
        </div>
      ) : (
        <>
          {!current.installed && !current.managed && (
            <label className="rs-line">
              Direct3D
              <select
                value={proxy}
                disabled={busy}
                onChange={(e) => setProxy(e.target.value === 'd3d9.dll' ? 'd3d9.dll' : 'dxgi.dll')}
              >
                <option value="dxgi.dll">10 / 11 / 12 · dxgi.dll</option>
                <option value="d3d9.dll">9 · d3d9.dll</option>
              </select>
            </label>
          )}
          {current.installed
            ? presets
            : !current.managed &&
              !game.launchScript && (
                <section className="rs-card">
                  <h3>
                    <Download />
                    {tr('Włącz ReShade')}
                  </h3>
                  <p>{tr('Skopiuj ReShade, shadery i aktywny preset z innej gry.')}</p>
                  <div className="rs-line">
                    <select
                      aria-label={tr('Gra źródłowa')}
                      value={sourceId}
                      onChange={(event) => setSourceId(event.target.value)}
                      disabled={busy || !sources?.length}
                    >
                      {sources?.length ? (
                        sources.map((source) => (
                          <option key={source.id} value={source.id}>
                            {source.name}
                          </option>
                        ))
                      ) : (
                        <option value="">
                          {sources === null ? tr('Wyszukiwanie…') : tr('Brak dostępnych gier z ReShade')}
                        </option>
                      )}
                    </select>
                    <button className="rs-primary" disabled={busy || !sourceId} onClick={enable}>
                      {busy ? tr('Instalowanie…') : tr('Włącz ReShade')}
                    </button>
                  </div>
                </section>
              )}
          {!current.inferred && !steam && (
            <GraphicsPanel
              gameName={game.name}
              api={api}
              id={game.id}
              exe={exe}
              revision={revision + reportVersion}
              onPreset={setActivePreset}
            />
          )}
          {!current.installed && (
            <details className="rs-fold">
              <summary>
                <SlidersHorizontal />
                {tr('Biblioteka presetów')}
              </summary>
              {presets}
            </details>
          )}
          <details className="rs-fold">
            <summary>
              <Package />
              {current.installed || current.managed ? tr('Instalacja i usuwanie') : tr('Instalacja ręczna')}
            </summary>
            <div className="rs-body">
              <p className="rs-path">
                <Folder /> <code>{exe}</code>
                {current.inferred && tr('wykryto ze skryptu')}
              </p>
              <ReshadeInstallPanel
                gameExe={exe}
                {...api}
                proxy={proxy}
                managed={current.managed}
                verifiedFormat={current.verifiedFormat}
                installed={current.installed}
                onChanged={() => {
                  setRevision((n) => n + 1);
                  steam?.onChange();
                }}
              />
            </div>
          </details>
        </>
      )}
    </div>
  );
}
