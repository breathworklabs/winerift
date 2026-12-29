import type { StorageAPI } from './StoragePanel';
import type { ModsApi } from './GameMods';
import type { SaveAPI } from './SaveBackups';
import type { RuntimeAPI } from './RuntimeManager';
import type { Language } from './i18n';
import type { PlaySession } from './playStatsData';
import type { Diagnose } from './LaunchDiagnosis';
import type { AddGameConfig, InstallerWindowState, PendingInstallation } from './AddGameWizard';
import type { NavigationDirection } from './mouse-back';
import type { SteamMatch } from './SteamSearch';
import type { GraphicsApi } from './components/GraphicsPanel';
import type { ReshadeApi } from './components/ReshadePresets';
import type { ReshadeInstallProps } from './components/ReshadeInstallPanel';
import type { InspectDependencies } from './ProfileRequirements';
import type { GameLaunchSettings } from './profileTemplates';
import type { HltbMatch } from './HowLongToBeat';
import type { SteamNewsItem } from './updates';
import type { ScriptProfile } from './ScriptProfilePreview';
import type { LaunchCheckItem } from './LaunchCheck';
export type Game = GameLaunchSettings & {
  store?: import('./catalog/stores').Product;
  showFps?: boolean;
  wizardManaged?: boolean;
  favorite?: boolean;
  hltb?: HltbMatch;
  installedVersion?: string;
  versionSource?: string;
  versionDate?: number;
  id: string;
  name: string;
  launchScript?: string;
  executable?: string;
  runtimeKind?: 'wine' | 'proton';
  protonPath?: string;
  protonCompatDataPath?: string;
  winePrefix?: string;
  wineBinary?: string;
  workingDir?: string;
  playtimeSeconds?: number;
  playSessions?: PlaySession[];
  steam?: SteamMatch;
  installDir?: string;
  firejail?: { enabled: boolean; privateDir?: string; network?: boolean };
};
import type { PrivacyAPI } from './Integrations';
export type LocalArtwork = { logo?: string | null; poster?: string | null; cover?: string | null };
export type API = {
  stores?: import('./catalog/stores').StoresAPI;
  steamLibrary?: import('./catalog/types').SteamAPI;
  sharing?: import('./StreamSharing').SharingApi;
  retroid?: import('./RetroidPanel').RetroidApi;
  tools: import('./DesktopTools').ToolsAPI;
  localArtwork(id: string): Promise<LocalArtwork>;
  getSteamArtwork(id: number): Promise<Pick<SteamMatch, 'portraitImage' | 'heroImage'>>;
  privacy: PrivacyAPI;
  runtimes: RuntimeAPI;
  mods: ModsApi;
  storage: StorageAPI;
  saves: SaveAPI;
  installDependency: (id: string, key: string) => Promise<boolean>;
  checkDependencies: InspectDependencies;
  inspectLaunch(id: string): Promise<LaunchCheckItem[]>;
  repairExe(id: string): Promise<{ games: Game[]; revision: string } | null>;
  listInstallations(): Promise<PendingInstallation[]>;
  discardInstallation(id: string): Promise<void>;
  openInstallLog(id: string): Promise<void>;
  portable?: { list(): Promise<{ root: string; files: string[] }>; add(file: string): Promise<void> };
  setLanguage(language: Language): void;
  onWindowVisibility(callback: (visible: boolean) => void): () => void;
  onMouseNavigation(callback: (direction: NavigationDirection) => void): () => void;
  chooseExecutable(): Promise<string | null>;
  chooseWizardDirectory(): Promise<string | null>;
  prepareExistingGame(
    config: AddGameConfig
  ): Promise<{ completed: boolean; gameId: string; copied: boolean }>;
  stopInstaller(): Promise<boolean>;
  showInstaller(): Promise<boolean>;
  prepareInstallerGame(config: AddGameConfig): Promise<{
    interrupted?: boolean;
    graphics?: { source?: string; error?: string };
    contextId: string;
    gameDir: string;
    executableCandidates: string[];
  }>;
  onInstallerStage(
    callback: (
      stage:
        | 'install'
        | 'prefix'
        | number
        | { helpers: boolean; processes: string }
        | { window: InstallerWindowState }
    ) => void
  ): () => void;
  finishInstallerGame(request: {
    contextId: string;
    executable: string;
  }): Promise<{ completed: boolean; gameId: string }>;
  detectRuntimes(): Promise<Array<{ kind: 'wine' | 'proton'; label: string; path: string }>>;
  cacheSteamImage(url: string, kind: 'header' | 'portrait' | 'hero'): Promise<string>;
  reshade: GraphicsApi &
    ReshadeApi &
    Pick<ReshadeInstallProps, 'chooseDll' | 'chooseShaderDirectory' | 'install' | 'remove'> & {
      sourceGames(id: string): Promise<Array<{ id: string; name: string }>>;
      copyFromGame(
        target: string,
        source: string,
        proxy?: 'dxgi.dll' | 'd3d9.dll'
      ): Promise<{ source: string }>;
    };
  detectGameVersions(ids: string[]): Promise<(string | null)[]>;
  detectGameVersion(
    id: string,
    refresh?: boolean
  ): Promise<{ version: string; source: string; loggedAt?: number } | null>;
  getLibrary(): Promise<{ games: Game[]; revision: string }>;
  saveLibrary(value: { games: Game[]; revision: string }): Promise<void>;
  importLegacyMenu(): Promise<{ games: Game[]; total: number }>;
  lastLaunches(): Promise<Record<string, number>>;
  runningGames(details: true): Promise<Array<{ id: string; timerStopped: boolean }>>;
  launchGame(
    game: Game & { withoutMods?: boolean }
  ): Promise<{ blocked?: boolean; fpsUnavailable?: boolean }>;
  deleteGame(request: {
    id: string;
    deleteInstall?: boolean;
    deletePrefix?: boolean;
  }): Promise<{ cancelled?: boolean; removed?: boolean }>;
  getSteamNews(appId: number): Promise<SteamNewsItem[]>;
  searchHltb(query: string): Promise<HltbMatch[]>;
  searchSteamGames(query: string): Promise<SteamMatch[]>;
  getSteamGame(appId: number): Promise<SteamMatch | null>;
  openExternalLink(url: string): Promise<void>;
  forceStop(id: string): Promise<boolean>;
  stopPlaytime(id: string): Promise<boolean>;
  setPlaytime(id: string, seconds: number): Promise<unknown>;
  diagnose: Diagnose;
  getDiagnostics(id: string): Promise<Array<{ source: string; text: string }>>;
  getScriptProfile(id: string): Promise<ScriptProfile>;
  inspectCatalog(requests: { id: string; offline: boolean }[]): Promise<import('./catalog/types').Fact[]>;
  onPlaytimeEnded(
    cb: (result: {
      id: string;
      seconds?: number;
      newSaves?: number;
      trackingReliable?: boolean;
      reason?: string;
    }) => void
  ): () => void;
  onLaunchError(cb: (e: { id: string; message: string }) => void): () => void;
};
declare global {
  interface Window {
    gameManager?: API;
  }
}
