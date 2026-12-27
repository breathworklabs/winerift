import { Space } from './DesktopTools';
import { inPrivateTemp } from './firejailPaths';
import { tr, localizeError } from './i18n';
import { FirejailHelp } from './FirejailHelp';
import { suggestGameTitle } from './gameTitle';
import { useEffect, useRef, useState } from 'react';
import { AppWindow, LoaderCircle } from 'lucide-react';
import './AddGameWizard.css';

export type AddGameMode = 'installer' | 'existing';
export type InstallerWindowState = 'waiting' | 'ready' | 'unsupported' | 'closing';
export type WizardRuntime = {
  id: string;
  name: string;
  kind: 'wine' | 'proton';
  /** True only when the caller can actually create and launch with this runtime. */
  supported: boolean;
  path?: string;
  note?: string;
};
export type AddGameConfig = {
  mode: AddGameMode;
  name: string;
  sourcePath: string;
  installDir: string;
  winePrefix?: string;
  runtimeKind: 'wine' | 'proton';
  protonCompatDataPath?: string;
  runtimeId: string;
  network: boolean;
};
export type AddGameStageId = 'prefix' | 'install' | 'configure' | 'firejail';
export type AddGameStageStatus = 'running' | 'done' | 'skipped' | 'error';
export type AddGameStageReport = (
  stage: AddGameStageId,
  status: AddGameStageStatus,
  message?: string
) => void;
export type AddGameCreateResult =
  { completed: true; message?: string } | { completed: false; message?: string };
export type AddGameInstallContext = {
  contextId: string;
  gameDir: string;
  executableCandidates: string[];
  recommendedExe?: string;
  logFile?: string;
  interrupted?: boolean;
  graphics?: { source?: string; error?: string };
};
export type PendingInstallation = {
  contextId: string;
  name: string;
  gameDir: string;
  stage: 'ready' | 'interrupted' | 'running' | 'saved';
  unavailable?: boolean;
  gameId?: string;
  logFile?: string;
  executableCandidates: string[];
  recommendedExe?: string;
  error?: string;
};

type Props = {
  defaultRoot: string;
  runtimeOptions: WizardRuntime[];
  onClose: () => void;
  /** Must return an explicit completion result; resolving without one is not treated as success. */
  onCreate: (config: AddGameConfig, reportStage: AddGameStageReport) => Promise<AddGameCreateResult>;
  onStopInstaller?: () => Promise<boolean>;
  onShowInstaller?: () => Promise<boolean>;
  onInstall?: (
    config: AddGameConfig,
    reportStage: AddGameStageReport,
    reportWindow: (state: InstallerWindowState) => void
  ) => Promise<AddGameInstallContext>;
  /** Registers the installed game after the user selects its main executable. */
  onFinishInstall?: (
    context: AddGameInstallContext,
    executablePath: string,
    reportStage: AddGameStageReport
  ) => Promise<AddGameCreateResult>;
  onChooseExecutable?: (mode: AddGameMode) => Promise<string | undefined>;
  onChooseDirectory?: (kind: 'location') => Promise<string | undefined>;
  onListInstallations: () => Promise<PendingInstallation[]>;
  onDiscardInstallation: (contextId: string) => Promise<void>;
  onOpenInstallLog: (contextId: string) => Promise<void>;
};

const stageTitles: Record<AddGameStageId, string> = {
  prefix: 'Przygotowanie środowiska',
  install: 'Instalacja gry',
  configure: 'Konfiguracja uruchamiania',
  firejail: 'Konfiguracja Firejail',
};

export function AddGameWizard({
  defaultRoot,
  runtimeOptions,
  onClose,
  onCreate,
  onStopInstaller,
  onShowInstaller,
  onInstall,
  onFinishInstall,
  onChooseExecutable,
  onChooseDirectory,
  onListInstallations,
  onDiscardInstallation,
  onOpenInstallLog,
}: Props) {
  const [mode, setMode] = useState<AddGameMode>('existing');
  const [sourcePath, setSourcePath] = useState('');
  const [customName, setCustomName] = useState<string>();
  const suggestedName = suggestGameTitle(sourcePath);
  const name = customName ?? suggestedName;
  const [locationRoot, setLocationRoot] = useState(defaultRoot);
  const [installDirOverride, setInstallDirOverride] = useState('');
  const [runtimeId, setRuntimeId] = useState(runtimeOptions.find((option) => option.supported)?.id ?? '');
  const [network, setNetwork] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [installerWindow, setInstallerWindow] = useState<InstallerWindowState>('waiting');
  const [busy, setBusy] = useState(false);
  const [finished, setFinished] = useState(false);
  const [completionMessage, setCompletionMessage] = useState(
    tr('Backend potwierdził wykonanie żądanej konfiguracji.')
  );
  const [error, setError] = useState('');
  const [stages, setStages] = useState<
    Partial<Record<AddGameStageId, { status: AddGameStageStatus; message?: string }>>
  >({});
  const [installContext, setInstallContext] = useState<AddGameInstallContext>();
  const [installedExecutable, setInstalledExecutable] = useState('');
  const [resumedInstallation, setResumedInstallation] = useState(false);
  const [pendingInstallations, setPendingInstallations] = useState<PendingInstallation[]>([]);
  const [pendingLoading, setPendingLoading] = useState(true);
  const [pendingError, setPendingError] = useState('');
  const [openingLog, setOpeningLog] = useState('');
  const [logError, setLogError] = useState<{ id: string; message: string }>();
  const [pendingAction, setPendingAction] = useState('');
  const actionLock = useRef(false);

  async function refreshPendingInstallations() {
    setPendingLoading(true);
    setPendingError('');
    try {
      setPendingInstallations(await onListInstallations());
    } catch (reason) {
      setPendingError(localizeError(reason));
    } finally {
      setPendingLoading(false);
    }
  }

  useEffect(() => {
    void refreshPendingInstallations();
  }, []);

  async function resumeInstallation(item: PendingInstallation) {
    if (actionLock.current || item.stage === 'running' || item.stage === 'saved') return;
    actionLock.current = true;
    setPendingAction(item.contextId);
    setPendingError('');
    try {
      setCustomName(item.name);
      setMode('installer');
      setInstallContext({
        contextId: item.contextId,
        gameDir: item.gameDir,
        executableCandidates: item.executableCandidates,
        logFile: item.logFile,
        interrupted: item.stage === 'interrupted',
      });
      setResumedInstallation(true);
      setInstalledExecutable(
        item.stage === 'ready'
          ? (item.recommendedExe ??
              (item.executableCandidates.length === 1 ? item.executableCandidates[0] : ''))
          : ''
      );
      setError(item.error ? localizeError(item.error) : '');
    } finally {
      actionLock.current = false;
      setPendingAction('');
    }
  }

  async function discardInstallation(item: PendingInstallation) {
    if (actionLock.current || item.stage === 'running') return;
    if (
      !window.confirm(
        tr('Porzucić tę instalację? Usunięty zostanie zapis sesji. Pliki gry i prefix pozostaną na dysku.')
      )
    )
      return;
    actionLock.current = true;
    setPendingAction(item.contextId);
    setPendingError('');
    try {
      await onDiscardInstallation(item.contextId);
      await refreshPendingInstallations();
    } catch (reason) {
      await refreshPendingInstallations();
      setPendingError(localizeError(reason));
    } finally {
      actionLock.current = false;
      setPendingAction('');
    }
  }

  async function openInstallLog(item: AddGameInstallContext) {
    if (actionLock.current || openingLog || !item.logFile) return;
    // The desktop may keep the open request pending while the viewer is running.
    setOpeningLog(item.contextId);
    setLogError(undefined);
    try {
      await onOpenInstallLog(item.contextId);
    } catch (reason) {
      setLogError({ id: item.contextId, message: localizeError(reason) });
    } finally {
      setOpeningLog('');
    }
  }

  const selectedRuntime = runtimeOptions.find((option) => option.id === runtimeId);
  const runtimeSuffix = `-${selectedRuntime?.kind ?? 'wine'}`;
  const gameSlug = slug(name).replace(/-(?:wine|proton)$/, '');
  const gameDir = installDirOverride.trim() || joinPath(locationRoot.trim(), `${gameSlug}${runtimeSuffix}`);
  const winePrefix = joinPath(gameDir, 'prefix');
  const protonCompatDataPath = joinPath(gameDir, 'proton-prefix');
  const valid =
    name.trim().length > 0 &&
    isAbsolutePath(sourcePath.trim()) &&
    isAbsolutePath(gameDir) &&
    isAbsolutePath(winePrefix) &&
    !!selectedRuntime?.supported;

  function changeSource(path: string) {
    setSourcePath(path);
    setCustomName((value) => (value?.trim() ? value : undefined));
    setError('');
  }

  async function pickExecutable() {
    if (!onChooseExecutable) return;
    try {
      const path = await onChooseExecutable(mode);
      if (path) changeSource(path);
    } catch (reason) {
      setError(localizeError(reason));
    }
  }

  async function pickDirectory() {
    if (!onChooseDirectory) return;
    try {
      const path = await onChooseDirectory('location');
      if (path) setLocationRoot(path);
    } catch (reason) {
      setError(localizeError(reason));
    }
  }

  async function pickInstalledExecutable() {
    if (!onChooseExecutable) return;
    try {
      const path = await onChooseExecutable('existing');
      if (path) {
        setInstalledExecutable(path);
        setError('');
      }
    } catch (reason) {
      setError(localizeError(reason));
    }
  }

  async function submit() {
    if (actionLock.current) return;
    actionLock.current = true;
    setError('');
    if (!valid || !selectedRuntime) {
      setError(
        tr('Podaj nazwę, bezwzględną ścieżkę do pliku EXE i katalogu oraz wybierz obsługiwany runtime.')
      );
      actionLock.current = false;
      return;
    }
    setBusy(true);
    setStages({});
    let reportedStageError = false;
    const reportStage: AddGameStageReport = (stage, status, message) => {
      if (status === 'error') reportedStageError = true;
      setStages((current) => ({ ...current, [stage]: { status, message } }));
    };
    try {
      const config: AddGameConfig = {
        mode,
        name: name.trim(),
        sourcePath: sourcePath.trim(),
        installDir: gameDir,
        runtimeId,
        runtimeKind: selectedRuntime.kind,
        ...(selectedRuntime.kind === 'proton' ? { protonCompatDataPath } : { winePrefix }),
        network,
      };
      if (mode === 'installer') {
        if (!onInstall) throw new Error(tr('Instalacja EXE nie jest jeszcze dostępna.'));
        setStopping(false);
        setInstallerWindow('waiting');
        const context = await onInstall(config, reportStage, setInstallerWindow);
        setInstallContext(context);
        setResumedInstallation(!!context.interrupted);
        setInstalledExecutable(
          context.interrupted
            ? ''
            : (context.recommendedExe ??
                (context.executableCandidates.length === 1 ? context.executableCandidates[0] : ''))
        );
        setError('');
        return;
      }
      const result = await onCreate(config, reportStage);
      if (!result || typeof result.completed !== 'boolean') {
        throw new Error(
          tr('Backend nie zwrócił potwierdzenia zakończenia. Konfiguracja może być niekompletna.')
        );
      }
      if (!result.completed) {
        throw new Error(
          result.message ||
            tr('Backend nie zakończył konfiguracji. Sprawdź zgłoszone kroki i spróbuj ponownie.')
        );
      }
      if (reportedStageError) {
        throw new Error(
          tr(
            'Backend zgłosił błąd jednego z kroków, mimo potwierdzenia zakończenia. Sprawdź statusy poniżej.'
          )
        );
      }
      setCompletionMessage(result.message || tr('Backend potwierdził wykonanie żądanej konfiguracji.'));
      setFinished(true);
    } catch (reason) {
      setError(localizeError(reason));
      if (mode === 'installer') await refreshPendingInstallations();
    } finally {
      setBusy(false);
      actionLock.current = false;
    }
  }

  async function finishInstall() {
    if (actionLock.current) return;
    actionLock.current = true;
    if (!onFinishInstall || installContext === undefined || !isAbsolutePath(installedExecutable)) {
      setError(tr('Wskaż plik EXE zainstalowanej gry.'));
      actionLock.current = false;
      return;
    }
    setError('');
    setBusy(true);
    let reportedStageError = false;
    const reportStage: AddGameStageReport = (stage, status, message) => {
      if (status === 'error') reportedStageError = true;
      setStages((current) => ({ ...current, [stage]: { status, message } }));
    };
    try {
      const result = await onFinishInstall(installContext, installedExecutable.trim(), reportStage);
      if (!result || typeof result.completed !== 'boolean')
        throw new Error(tr('Backend nie potwierdził konfiguracji zainstalowanej gry.'));
      if (!result.completed)
        throw new Error(result.message || tr('Nie udało się dokończyć konfiguracji gry.'));
      if (reportedStageError)
        throw new Error(tr('Backend zgłosił błąd jednego z kroków. Sprawdź statusy poniżej.'));
      setCompletionMessage(result.message || tr('Gra została zainstalowana i dodana do biblioteki.'));
      setFinished(true);
    } catch (reason) {
      setError(localizeError(reason));
      await refreshPendingInstallations();
    } finally {
      setBusy(false);
      actionLock.current = false;
    }
  }

  const installing = busy && mode === 'installer' && !installContext;
  const started = stages.install?.status === 'running';
  const folderName = name
    .replace(/[<>:"/\\|?*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '');
  const installerFolder = (
    <code className="wizard-destination">C:\Games\{folderName || tr('Nazwa gry')}</code>
  );

  return (
    <div className="add-wizard-backdrop" role="presentation">
      <section className="add-wizard" role="dialog" aria-modal="true" aria-labelledby="add-wizard-title">
        <header className="add-wizard-header">
          <div>
            <div className="eyebrow">{tr('BIBLIOTEKA GIER')}</div>
            <h2 id="add-wizard-title">
              {installing ? name : installContext !== undefined ? tr('Wskaż plik gry') : tr('Dodaj grę')}
            </h2>
            <p>
              {installing ? (
                <>
                  {tr('Proponowany folder w instalatorze')} {installerFolder}
                </>
              ) : installContext !== undefined ? (
                resumedInstallation ? (
                  tr('Wznawiasz niedokończoną sesję. Sprawdź katalog instalacji i wskaż główny plik EXE gry.')
                ) : (
                  tr(
                    'Proces instalatora zakończył działanie. Wybierz główny plik EXE, który będzie uruchamiał grę.'
                  )
                )
              ) : mode === 'installer' ? (
                tr('Uruchom instalator Windows w osobnym środowisku.')
              ) : (
                tr('Skonfiguruj uruchamianie istniejącej gry w osobnym środowisku.')
              )}
            </p>
          </div>
          <button
            type="button"
            className="add-wizard-close"
            onClick={onClose}
            disabled={busy}
            aria-label={tr('Zamknij')}
          >
            ×
          </button>
        </header>

        {installing ? (
          <div className="wizard-installing">
            <InstallerWindow
              state={started ? installerWindow : 'prefix'}
              stopping={stopping}
              onShow={onShowInstaller}
            />
            <div className="wizard-progress">
              <StageList stages={stages} />
            </div>
            {started && onStopInstaller && (
              <footer className="add-wizard-actions">
                <button
                  type="button"
                  className="secondary"
                  disabled={stopping}
                  onClick={async () => {
                    if (
                      !window.confirm(
                        tr('Zatrzymać instalator? Pliki pozostaną na dysku, ale mogą być niekompletne.')
                      )
                    )
                      return;
                    setStopping(true);
                    try {
                      if (!(await onStopInstaller())) setStopping(false);
                    } catch (e) {
                      setError(localizeError(e));
                      setStopping(false);
                    }
                  }}
                >
                  {stopping ? tr('Zatrzymywanie…') : tr('Zakończ instalator i przejdź do wyboru EXE')}
                </button>
              </footer>
            )}
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
          </div>
        ) : finished ? (
          <div className="wizard-result" role="status">
            <span className="wizard-result-icon">✓</span>
            <h3>{tr('Operacja zakończona')}</h3>
            <p>
              {completionMessage} {tr('Szczegóły kroków poniżej pochodzą z jego raportów.')}
            </p>
            <StageList stages={stages} />
            <div className="add-wizard-actions">
              <button type="button" className="primary" onClick={onClose}>
                {tr('Zamknij')}
              </button>
            </div>
          </div>
        ) : (
          <>
            {installContext === undefined && (
              <section className="wizard-pending" aria-labelledby="wizard-pending-title">
                <div className="wizard-pending-heading">
                  <h3 id="wizard-pending-title">{tr('Niedokończone instalacje')}</h3>
                  <button
                    type="button"
                    className="wizard-pick-link"
                    onClick={() => void refreshPendingInstallations()}
                    disabled={pendingLoading || busy || !!pendingAction}
                  >
                    {tr('Odśwież')}
                  </button>
                </div>
                {pendingLoading ? (
                  <p>{tr('Wczytywanie zapisanych instalacji…')}</p>
                ) : pendingInstallations.length === 0 ? (
                  <p>{tr('Brak instalacji do wznowienia.')}</p>
                ) : (
                  <ul className="wizard-pending-list">
                    {pendingInstallations.map((item) => (
                      <li key={item.contextId}>
                        <div className="wizard-pending-info">
                          <strong>{item.name}</strong>
                          <code>{item.gameDir}</code>
                          <small>
                            {item.unavailable
                              ? ''
                              : item.stage === 'ready'
                                ? tr('Gotowa do dokończenia')
                                : item.stage === 'interrupted'
                                  ? tr('Przerwana. Możesz kontynuować od wyboru pliku gry.')
                                  : item.stage === 'running'
                                    ? tr('Proces instalacji jest oznaczony jako aktywny.')
                                    : tr('Gra została już zapisana w bibliotece.')}
                          </small>
                          {logError?.id === item.contextId && (
                            <small role="alert" className="wizard-pending-error">
                              {logError.message}
                            </small>
                          )}
                          {item.error && (
                            <small className="wizard-pending-error">{localizeError(item.error)}</small>
                          )}
                        </div>
                        <div className="wizard-pending-actions">
                          {!item.unavailable && (item.stage === 'ready' || item.stage === 'interrupted') && (
                            <button
                              type="button"
                              className="secondary"
                              onClick={() => void resumeInstallation(item)}
                              disabled={busy || !!pendingAction}
                            >
                              {pendingAction === item.contextId ? tr('Otwieranie…') : tr('Wznów')}
                            </button>
                          )}
                          {item.logFile && (
                            <button
                              type="button"
                              className="secondary"
                              onClick={() => void openInstallLog(item)}
                              disabled={busy || !!pendingAction || !!openingLog}
                            >
                              {openingLog === item.contextId ? tr('Otwieranie…') : tr('Otwórz log')}
                            </button>
                          )}
                          {item.stage !== 'running' && item.stage !== 'saved' && (
                            <button
                              type="button"
                              className="wizard-danger-link"
                              onClick={() => void discardInstallation(item)}
                              disabled={busy || !!pendingAction}
                            >
                              {pendingAction === item.contextId ? tr('Usuwanie…') : tr('Porzuć')}
                            </button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                {pendingError && (
                  <p className="error" role="alert">
                    {pendingError}
                  </p>
                )}
              </section>
            )}
            <div className="wizard-mode" role="radiogroup" aria-label={tr('Sposób dodania gry')}>
              <button
                type="button"
                role="radio"
                aria-checked={mode === 'installer'}
                className={mode === 'installer' ? 'selected' : ''}
                disabled={busy || installContext !== undefined || !onInstall}
                onClick={() => {
                  if (mode !== 'installer') changeSource('');
                  setMode('installer');
                }}
              >
                <strong>{tr('Instalator EXE')}</strong>
                <small>{tr('Utwórz środowisko i uruchom instalator.')}</small>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={mode === 'existing'}
                className={mode === 'existing' ? 'selected' : ''}
                disabled={busy || installContext !== undefined}
                onClick={() => {
                  if (mode !== 'existing') changeSource('');
                  setMode('existing');
                }}
              >
                <strong>{tr('Istniejąca gra')}</strong>
                <small>{tr('Wskaż jej EXE. Pliki gry pozostaną w obecnym miejscu.')}</small>
              </button>
            </div>

            {installContext !== undefined ? (
              <div className="wizard-installed-exe">
                {(inPrivateTemp(installedExecutable) || inPrivateTemp(installContext.gameDir)) && (
                  <p className="wizard-temp-warning" role="alert">
                    {tr(
                      'Firejail może ukryć /var/tmp. Umieść plik EXE i katalog gry poza /var/tmp, inaczej uruchomienie może się nie udać.'
                    )}
                  </p>
                )}
                <div className="wizard-derived-paths">
                  <small>{tr('KATALOG INSTALACJI')}</small>
                  <code>{installContext.gameDir}</code>
                </div>
                {pendingError && (
                  <p className="error" role="alert">
                    {pendingError}
                  </p>
                )}
                {logError?.id === installContext.contextId && (
                  <p className="error" role="alert">
                    {logError.message}
                  </p>
                )}
                {installContext.graphics && (
                  <small>
                    {installContext.graphics.source
                      ? 'DXVK + VKD3D-Proton · ' + installContext.graphics.source
                      : tr('Nie skonfigurowano DXVK i VKD3D-Proton. Sprawdź log instalatora.')}
                  </small>
                )}
                {installContext.interrupted && (
                  <p className="wizard-pending-error" role="alert">
                    {tr(
                      'Instalacja została przerwana. Pliki mogą być niekompletne. Sprawdź log i wybierz EXE ręcznie, jeśli gra została zainstalowana.'
                    )}
                  </p>
                )}
                {installContext.logFile && (
                  <button
                    type="button"
                    className="wizard-pick-link"
                    onClick={() => void openInstallLog(installContext)}
                    disabled={busy || !!pendingAction || !!openingLog}
                  >
                    {openingLog === installContext.contextId
                      ? tr('Otwieranie…')
                      : tr('Otwórz log instalacji')}
                  </button>
                )}
                {installContext.executableCandidates.length > 0 && (
                  <label>
                    {tr('Znalezione pliki EXE')}
                    <select
                      value={installedExecutable}
                      onChange={(event) => {
                        setInstalledExecutable(event.target.value);
                        setError('');
                      }}
                      disabled={busy}
                    >
                      <option value="">{tr('Wybierz plik gry…')}</option>
                      {installContext.executableCandidates.map((candidate) => (
                        <option key={candidate} value={candidate}>
                          {candidate}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label>
                  {installContext.executableCandidates.length
                    ? tr('Lub wskaż inny plik EXE')
                    : tr('Plik EXE zainstalowanej gry')}
                  <div className="wizard-path">
                    <input
                      aria-label={tr('Plik EXE zainstalowanej gry')}
                      value={installedExecutable}
                      onChange={(event) => {
                        setInstalledExecutable(event.target.value);
                        setError('');
                      }}
                      placeholder="/path/to/game/Game.exe"
                      disabled={busy}
                    />
                    <button
                      type="button"
                      className="secondary"
                      disabled={busy || !onChooseExecutable}
                      onClick={pickInstalledExecutable}
                    >
                      {tr('Wybierz…')}
                    </button>
                  </div>
                </label>
                <p>
                  {tr(
                    'Wskaż główny plik gry, a nie deinstalator lub narzędzie konfiguracyjne. Plik powinien znajdować się w katalogu instalacji.'
                  )}
                </p>
                {busy && (
                  <div className="wizard-progress" role="status">
                    <strong>{tr('Kończenie konfiguracji')}</strong>
                    <StageList stages={stages} />
                  </div>
                )}
                {error && (
                  <p className="error" role="alert">
                    {error}
                  </p>
                )}
                <footer className="add-wizard-actions">
                  <button type="button" className="secondary" onClick={onClose} disabled={busy}>
                    {tr('Anuluj')}
                  </button>
                  <button
                    type="button"
                    className="primary"
                    onClick={finishInstall}
                    disabled={busy || !isAbsolutePath(installedExecutable.trim())}
                  >
                    {busy ? tr('Zapisywanie…') : tr('Dodaj grę')}
                  </button>
                </footer>
              </div>
            ) : (
              <>
                <div className="add-wizard-fields">
                  <label>
                    {mode === 'installer' ? tr('Instalator Windows (.exe)') : tr('Plik EXE istniejącej gry')}
                    <div className="wizard-path">
                      <input
                        aria-label={
                          mode === 'installer' ? tr('Ścieżka instalatora EXE') : tr('Ścieżka EXE gry')
                        }
                        value={sourcePath}
                        onChange={(event) => changeSource(event.target.value)}
                        autoFocus
                        placeholder="/path/to/file.exe"
                        disabled={busy}
                      />
                      <button
                        type="button"
                        className="secondary"
                        disabled={busy || !onChooseExecutable}
                        onClick={pickExecutable}
                      >
                        {tr('Wybierz…')}
                      </button>
                    </div>
                  </label>
                  <div className="wizard-name">
                    <div className="wizard-name-heading">
                      <label htmlFor="wizard-game-name">{tr('Nazwa gry')}</label>
                      {suggestedName &&
                        (customName === undefined ? (
                          <span>{tr('Wykryto automatycznie')}</span>
                        ) : (
                          <button
                            type="button"
                            className="wizard-pick-link"
                            title={suggestedName}
                            disabled={busy}
                            onClick={() => {
                              setCustomName(undefined);
                              setError('');
                            }}
                          >
                            {tr('Użyj wykrytej nazwy')}
                          </button>
                        ))}
                    </div>
                    <input
                      id="wizard-game-name"
                      value={name}
                      onChange={(event) => {
                        setCustomName(event.target.value);
                        setError('');
                      }}
                      placeholder={
                        sourcePath ? tr('np. Rayman Legends') : tr('Nazwa pojawi się po wybraniu EXE')
                      }
                      disabled={busy}
                    />
                  </div>
                  <label>
                    {mode === 'installer' ? tr('Lokalizacja instalacji') : tr('Lokalizacja konfiguracji')}
                    <input
                      aria-label={
                        mode === 'installer' ? tr('Lokalizacja instalacji') : tr('Lokalizacja konfiguracji')
                      }
                      value={locationRoot}
                      onChange={(event) => {
                        setLocationRoot(event.target.value);
                        setInstallDirOverride('');
                        setError('');
                      }}
                      disabled={busy}
                    />
                    {onChooseDirectory && (
                      <button
                        type="button"
                        className="wizard-pick-link"
                        disabled={busy}
                        onClick={pickDirectory}
                      >
                        {tr('Wybierz katalog bazowy…')}
                      </button>
                    )}
                  </label>
                  {(inPrivateTemp(sourcePath) || inPrivateTemp(gameDir)) && (
                    <p className="wizard-temp-warning" role="alert">
                      {tr(
                        'Firejail może ukryć /var/tmp. Umieść plik EXE i katalog gry poza /var/tmp, inaczej uruchomienie może się nie udać.'
                      )}
                    </p>
                  )}
                  <div className="wizard-derived-paths">
                    <small>
                      {mode === 'installer' ? tr('KATALOG INSTALACJI') : tr('KATALOG KONFIGURACJI')}
                    </small>
                    <code>{gameDir || tr('Podaj nazwę gry')}</code>
                    {mode === 'existing' && (
                      <small className="wizard-path-note">
                        {tr(
                          'Gry z katalogu domowego wymagają osobnej kopii poza nim. Kreator poprosi o wybór folderu i potwierdzenie. Pozostałe gry uruchamia z obecnej lokalizacji.'
                        )}
                      </small>
                    )}
                    <small>
                      {selectedRuntime?.kind === 'proton'
                        ? tr('KATALOG COMPATDATA PROTON')
                        : tr('PREFIX WINE (TWORZONY AUTOMATYCZNIE)')}
                    </small>
                    <code>
                      {gameDir
                        ? selectedRuntime?.kind === 'proton'
                          ? protonCompatDataPath
                          : winePrefix
                        : '—'}
                    </code>
                    <button
                      type="button"
                      className="wizard-pick-link"
                      disabled={busy}
                      onClick={() => setInstallDirOverride(installDirOverride ? '' : gameDir)}
                    >
                      {installDirOverride ? tr('Użyj ścieżki wyliczanej z nazwy') : tr('Zmień katalog…')}
                    </button>
                    <Space folder={gameDir} />
                    {installDirOverride && (
                      <input
                        aria-label={tr('Katalog gry')}
                        value={installDirOverride}
                        onChange={(event) => {
                          setInstallDirOverride(event.target.value);
                          setError('');
                        }}
                        disabled={busy}
                      />
                    )}
                  </div>
                  <label>
                    {tr('Środowisko uruchamiania')}
                    <select
                      value={runtimeId}
                      onChange={(event) => setRuntimeId(event.target.value)}
                      disabled={busy}
                    >
                      <option value="" disabled>
                        {tr('Wybierz runtime')}
                      </option>
                      {runtimeOptions.map((option) => (
                        <option key={option.id} value={option.id} disabled={!option.supported}>
                          {option.name}
                          {!option.supported ? ` — ${option.note ?? tr('niedostępny w kreatorze')}` : ''}
                        </option>
                      ))}
                    </select>
                    {selectedRuntime?.note && (
                      <small className="wizard-runtime-note">{selectedRuntime.note}</small>
                    )}
                  </label>
                </div>

                <section className="wizard-sandbox">
                  <h3>
                    {tr('Ustawienia Firejail')} <FirejailHelp />
                  </h3>
                  <label className="wizard-network">
                    <input
                      type="checkbox"
                      checked={network}
                      onChange={(event) => setNetwork(event.target.checked)}
                      disabled={busy}
                    />
                    <span>
                      <strong>{tr('Dostęp do sieci dla gry')}</strong>
                      <small>
                        {network
                          ? tr('Zezwól grze na połączenia sieciowe.')
                          : tr('Domyślnie odłączona sieć; możesz ją włączyć, gdy gra tego wymaga.')}
                      </small>
                    </span>
                  </label>
                </section>

                {mode === 'installer' && (
                  <div className="wizard-install-tips">
                    <strong>{tr('W oknie instalatora')}</strong>
                    <ul>
                      <li>
                        {tr('Wybierz lokalizację na dysku')} <b>C:</b> ({tr('np.')} {installerFolder}
                        {tr('), zamiast dysku Z:.')}
                      </li>
                      <li>
                        {tr(
                          'Odznacz opcjonalne pakiety do pobrania, np. DirectX, Visual C++ i aktualizacje. Można je dodać później, jeśli gra będzie ich potrzebować.'
                        )}
                      </li>
                      <li>
                        {tr('Poczekaj na zakończenie instalatora; czas pozostały jest tylko szacunkiem.')}
                      </li>
                    </ul>
                  </div>
                )}
                <p className="wizard-runtime-note">
                  {selectedRuntime?.kind === 'proton'
                    ? tr('Proton zarządza własnym prefixem Windows w katalogu compatdata.')
                    : tr(
                        'Podczas tworzenia prefixu instalacja Wine Mono i Gecko jest pomijana. Gry wymagające tych składników mogą potrzebować dodatkowej konfiguracji.'
                      )}
                </p>

                {busy && (
                  <div className="wizard-progress" role="status">
                    <strong>{tr('Konfiguracja w toku')}</strong>
                    <p>{tr('Pokazane statusy zmieniają się tylko po otrzymaniu raportu z backendu.')}</p>
                    <StageList stages={stages} />
                  </div>
                )}
                {error && (
                  <p className="error" role="alert">
                    {error}
                  </p>
                )}
                <footer className="add-wizard-actions">
                  <button type="button" className="secondary" onClick={onClose} disabled={busy}>
                    {tr('Anuluj')}
                  </button>
                  <button type="button" className="primary" onClick={submit} disabled={busy || !valid}>
                    {busy
                      ? tr('Przygotowywanie…')
                      : mode === 'installer'
                        ? tr('Uruchom instalator')
                        : tr('Przygotuj grę')}
                  </button>
                </footer>
              </>
            )}
          </>
        )}
      </section>
    </div>
  );
}

function InstallerWindow({
  state,
  stopping,
  onShow,
}: {
  state: InstallerWindowState | 'prefix';
  stopping: boolean;
  onShow?: () => Promise<boolean>;
}) {
  const [opening, setOpening] = useState(false);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    setMissing(false);
  }, [state]);
  const ready = state === 'ready' && !stopping;
  const lines = {
    prefix: [
      tr('Przygotowuję środowisko gry…'),
      tr('WineRift otworzy instalator po zakończeniu tego etapu.'),
    ],
    waiting: [tr('Czekam na okno instalatora…'), tr('Gdy okno będzie gotowe, pojawi się nad WineRift.')],
    ready: [tr('Instalator jest otwarty'), tr('Dokończ instalację, a potem wybierz plik gry.')],
    unsupported: [tr('Instalator działa w osobnym oknie'), tr('Jeśli okno jest zasłonięte, użyj Alt + Tab.')],
    closing: [tr('Zamykam środowisko instalatora…'), tr('Za chwilę wybierzesz plik uruchamiający grę.')],
  };
  const [heading, hint] = lines[state];
  return (
    <div className="wizard-window" data-state={state}>
      {ready || state === 'unsupported' ? (
        <AppWindow size={24} aria-hidden />
      ) : (
        <LoaderCircle size={23} aria-hidden className="wizard-window-spinner" />
      )}
      <div role="status" className="wizard-window-status">
        <strong>{stopping ? tr('Zatrzymywanie…') : heading}</strong>
        {!stopping && (
          <p>{ready && missing ? tr('Okno jest chwilowo niedostępne. Spróbuj ponownie.') : hint}</p>
        )}
      </div>
      {ready && onShow && (
        <button
          type="button"
          className="primary wizard-show-installer"
          disabled={opening}
          onClick={async () => {
            setOpening(true);
            try {
              setMissing(!(await onShow()));
            } catch {
              setMissing(true);
            } finally {
              setOpening(false);
            }
          }}
        >
          {tr('Pokaż instalator')}
        </button>
      )}
    </div>
  );
}

function StageList({
  stages,
}: {
  stages: Partial<Record<AddGameStageId, { status: AddGameStageStatus; message?: string }>>;
}) {
  return (
    <ol className="wizard-stages">
      {(Object.keys(stageTitles) as AddGameStageId[]).map((id) => {
        const stage = stages[id];
        const label = stage
          ? (
              {
                running: tr('W toku'),
                done: tr('Gotowe'),
                skipped: tr('Pominięto'),
                error: tr('Błąd'),
              } as const
            )[stage.status]
          : tr('Oczekuje na raport');
        return (
          <li key={id} className={stage ? `stage-${stage.status}` : ''}>
            <span className="wizard-stage-mark">
              {stage?.status === 'done'
                ? '✓'
                : stage?.status === 'error'
                  ? '!'
                  : stage?.status === 'running'
                    ? ''
                    : ''}
            </span>
            <span className="wizard-stage-text">
              <strong>{tr(stageTitles[id])}</strong>
              {stage?.message && <small>{stage.message}</small>}
            </span>
            <span className="wizard-stage-status">{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

function joinPath(base: string, child: string) {
  const cleanBase = base.replace(/\/+$/, '');
  const cleanChild = child.replace(/^\/+/, '');
  return `${cleanBase || '/'}${cleanBase ? '/' : ''}${cleanChild}`;
}

function isAbsolutePath(value: string) {
  return value.startsWith('/') && !value.includes('\0');
}

function slug(value: string) {
  const normalized = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return normalized.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'nowa-gra';
}
