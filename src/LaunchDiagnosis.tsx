import { useEffect, useState } from 'react';
import { Activity, TriangleAlert, RefreshCw } from 'lucide-react';
import { localizeError, tr } from './i18n';
import { DxvkDialog } from './components/DxvkDialog';
import type { GraphicsApi } from './components/GraphicsPanel';

function suggestions() {
  return {
    dxvk: [
      tr('ReShade nie utworzył tekstur'),
      tr(
        'Log zawiera błąd DXGI. W tym prefixie Wine nie wykryto DXVK. Jego instalacja może przywrócić panel i efekty.'
      ),
    ],
    graphics: [
      tr('ReShade nie utworzył tekstur'),
      tr('Sprawdź konfigurację grafiki i wersję środowiska uruchamiania.'),
    ],
    shader: [tr('Błąd kompilacji shaderów'), tr('Sprawdź pliki efektów i ścieżki w zakładce ReShade.')],
    vcrun2022: [
      'Visual C++ 2015–2022',
      tr('Wine nie znalazł biblioteki Visual C++. Sprawdź, czy gra zawiera wymagany pakiet.'),
    ],
    vcrun2013: [
      'Visual C++ 2013',
      tr('Wine nie znalazł biblioteki Visual C++. Sprawdź, czy gra zawiera wymagany pakiet.'),
    ],
    d3dx9: [
      'DirectX 9 (D3DX9)',
      tr('Wine nie znalazł biblioteki D3DX9. Może być potrzebny pakiet DirectX 9.'),
    ],
    d3dcompiler_43: [
      'DirectX 9 (D3DCompiler 43)',
      tr(
        'Gra wymaga kompilatora efektów DirectX 9. Sprawdź bibliotekę d3dcompiler_43.dll w tym środowisku Wine.'
      ),
    ],
    prefix: [
      tr('Problem z prefixem Wine'),
      tr('Sprawdź ścieżkę prefixu, uprawnienia i wybraną wersję Wine.'),
    ],
    vulkan: [
      tr('Błąd inicjalizacji Vulkan'),
      tr('Sprawdź sterownik karty graficznej i obsługę Vulkan w wybranym środowisku.'),
    ],
    overlay: [
      tr('Błąd Bubblewrap'),
      tr(
        'Sprawdź obsługę OverlayFS i uprawnienia do katalogu gry. W zakładce Mody możesz uruchomić grę bez modów.'
      ),
    ],
    exit: [
      tr('Gra szybko zakończyła pracę z błędem'),
      tr('Sprawdź końcowe wpisy w logu uruchamiania oraz ścieżkę EXE.'),
    ],
    'disk-full': [tr('Brak miejsca na dysku'), tr('Sprawdź wolne miejsce i limit dysku w katalogu gry.')],
    'steam-client-missing': [
      tr('Proton nie załadował klienta Steam'),
      tr('Sprawdź wymagania gry i wybraną wersję Protona.'),
    ],
  };
}
type Item = { key: keyof ReturnType<typeof suggestions>; source: string; evidence: string };
type Diagnosis = {
  items: Item[];
  state: 'issues' | 'clear' | 'changed' | 'running' | 'empty';
  time?: number;
  canInstall?: boolean;
  version?: string;
};
export type Diagnose = (id: string) => Promise<Diagnosis>;
type Props = {
  game: { id: string; name: string; executable?: string };
  api: {
    diagnose: Diagnose;
    reshade: GraphicsApi;
    installDependency: (id: string, key: string) => Promise<boolean>;
  };
  compact: boolean;
  running: boolean;
  revision: number;
  onDetails: () => void;
  onGraphics: () => void;
  onEdit: () => void;
  onRefresh: () => void;
};

export function LaunchDiagnosis({
  game,
  api,
  compact,
  running,
  revision,
  onDetails,
  onGraphics,
  onEdit,
  onRefresh,
}: Props) {
  const [report, setReport] = useState<Diagnosis>();
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    let active = true;
    setReport(undefined);
    setError('');
    if (!running)
      api
        .diagnose(game.id)
        .then((r) => {
          if (active) setReport(r);
        })
        .catch((e) => {
          if (active) setError(localizeError(e));
        });
    return () => {
      active = false;
    };
  }, [game.id, api, revision, running, compact]);
  async function install(key: string) {
    setBusy(true);
    setMessage('');
    setError('');
    try {
      if (await api.installDependency(game.id, key)) {
        setMessage(tr('Winetricks potwierdził instalację. Sprawdź działanie gry.'));
        onRefresh();
      }
    } catch (e) {
      setError(localizeError(e));
    } finally {
      setBusy(false);
    }
  }
  const items = report?.items ?? [];
  const texts = suggestions();
  const statuses = {
    running: tr('Analiza będzie dostępna po zamknięciu gry.'),
    clear: tr('W dostępnych logach nie znaleziono znanych błędów.'),
    empty: tr('Brak logu do analizy. Uruchom grę z aplikacji.'),
    changed: tr('Konfiguracja gry zmieniła się. Uruchom grę ponownie, aby zebrać aktualne dane.'),
    issues: tr('Sprawdź poniższe wskazówki przed zmianą ustawień.'),
  };
  if (compact && !items.length && !confirm) return null;
  return (
    <section className="diagnostics-card diagnosis">
      {!compact && (
        <div className="diagnostics-card-heading">
          <span className="diagnostics-icon">
            <Activity size={18} />
          </span>
          <div>
            <h3>{tr('Analiza ostatniego uruchomienia')}</h3>
            <p>
              {running
                ? statuses.running
                : report
                  ? statuses[report.state]
                  : error
                    ? ''
                    : tr('Analizowanie logów…')}
            </p>
            {!!report?.time && <small>{new Date(report.time).toLocaleString()}</small>}
          </div>
          <button
            className="diagnostics-button"
            disabled={running || busy}
            onClick={() => {
              setMessage('');
              onRefresh();
            }}
          >
            <RefreshCw size={14} />
            {tr('Odśwież')}
          </button>
        </div>
      )}
      {items.slice(0, compact ? 1 : items.length).map(({ key, source, evidence }) => {
        const dependency = ['vcrun2013', 'vcrun2022', 'd3dx9', 'd3dcompiler_43'].includes(key);
        return (
          <article key={key}>
            <h3>
              <TriangleAlert size={16} />
              {texts[key][0]}
            </h3>
            <p>{texts[key][1]}</p>
            {!compact && (
              <details>
                <summary>
                  {source === 'launch'
                    ? tr('Fragment logu uruchamiania')
                    : source === 'process'
                      ? tr('Czas i kod zakończenia')
                      : source}
                </summary>
                <code>{evidence}</code>
              </details>
            )}
            <div>
              {key === 'dxvk' && (
                <button className="diagnostics-button" onClick={() => setConfirm(true)}>
                  {tr('Instaluj DXVK')}
                </button>
              )}
              {compact ? (
                <button className="diagnostics-button" onClick={onDetails}>
                  {tr('Diagnostyka')}
                  {items.length > 1 ? ' (' + items.length + ')' : ''}
                </button>
              ) : dependency && report?.canInstall ? (
                <button className="diagnostics-button" disabled={busy} onClick={() => install(key)}>
                  {busy ? tr('Instalowanie…') : tr('Zainstaluj') + ' · ' + texts[key][0]}
                </button>
              ) : ['graphics', 'shader'].includes(key) ? (
                <button className="diagnostics-button" onClick={onGraphics}>
                  ReShade
                </button>
              ) : (
                ['prefix', 'exit', 'steam-client-missing'].includes(key) && (
                  <button className="diagnostics-button" onClick={onEdit}>
                    {tr('Ustawienia gry')}
                  </button>
                )
              )}
            </div>
          </article>
        );
      })}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      {confirm && game.executable && (
        <div className="reshade-workflow">
          <DxvkDialog
            action="installDxvk"
            name={game.name}
            exe={game.executable}
            version={report?.version}
            rollback={false}
            execute={(progress) =>
              api.reshade.change(
                game.id,
                { exe: game.executable!, action: 'installDxvk', confirmed: true },
                progress
              )
            }
            onFinish={() => {}}
            onClose={() => {
              setConfirm(false);
              onRefresh();
            }}
          />
        </div>
      )}
    </section>
  );
}
