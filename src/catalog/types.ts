import type { Game } from '../desktop';
import type { PlaySession } from '../playStatsData';
import type { Usage } from '../StoragePanel';
import type { LibrarySort } from '../librarySort';

export type SteamState = 'available' | 'installed' | 'update' | 'installing' | 'updating' | 'unavailable';
export type NativePlatform = 'linux' | 'windows';
export type SteamSizes = Partial<Record<NativePlatform, { disk: number; download?: number }>>;
export type NativeOptions = {
  install: string;
  free: number;
  resume?: NativePlatform;
  proton: boolean;
  client: boolean;
};
export type NativeProgress = {
  phase: 'tool' | 'connecting' | 'qr' | 'preparing' | 'downloading' | 'finishing' | 'removing';
  percent?: number;
  depot?: number;
  part?: number;
  count?: number;
  received?: number;
  total?: number;
  speed?: number;
  eta?: number;
  rows?: string[];
};
export type SteamGame = {
  appId: number;
  name: string;
  state: SteamState;
  transfer?: { scheduled?: number; paused: boolean; total?: number; received?: number };
  library?: string;
  runtime?: 'proton' | 'linux';
  bytes?: number;
  previousInstall?: { bytes: number; checked: number };
  installSizes?: SteamSizes;
  lastPlayed?: number;
  lastUpdated?: number;
  buildId?: number;
  playtimeSeconds?: number;
  playing?: boolean;
  playSessions?: PlaySession[];
  direct?: boolean;
  canNative?: boolean;
  native?: NativePlatform;
  withSteam?: boolean;
  needsSetup?: boolean;
  streaming?: boolean;
  reshade?: boolean;
  tracking?: 'starting' | 'running' | 'saving';
  sessionStartedAt?: number;
  sessionLastSeen?: number;
  timerIssue?: 'unconfirmed' | 'tracking' | 'write';
};
export type SteamResult = {
  clientAvailable?: boolean;
  downloadLogin?: 'single' | 'ready' | 'saved' | 'locked' | 'failed';
  nativeJob?: number;
  games: SteamGame[];
  revision: number;
  offline: string[];
  failed: number;
  account: {
    configured: boolean;
    id?: string;
    remembered: boolean;
    status: 'public' | 'private' | 'cached' | 'local' | 'offline' | 'expired';
    syncedAt?: number;
  };
  issue?: 'invalid' | 'offline' | 'browser' | 'limit' | 'cancelled' | 'expired' | 'keyring' | 'blocked';
};
export type SteamAction = 'play' | 'install' | 'uninstall' | 'folder' | 'details' | 'update' | 'downloads';
export type SteamCommand = [id: number, action: SteamAction] | [id: null, action: 'downloads'];
export type AccountAction = 'connect' | 'cancel' | 'sync' | 'disconnect' | 'forget-download';
export type SteamLaunch = {
  mode: 'steam' | 'direct';
  withSteam?: boolean;
  exe: string;
  proton: string;
  configureStream?: boolean;
};
export type LaunchOptions = SteamLaunch & { runtimes: { path: string; label: string }[] };
export type SteamEffects = {
  installed: boolean;
  managed?: boolean;
  key?: string;
  relative?: string;
  proxy?: 'dxgi.dll' | 'd3d9.dll';
  preset?: string;
  overlay?: number;
  compiled?: number;
  expected?: number;
  errors?: number;
  stale?: boolean;
  direct?: boolean;
};
export type SteamAPI = {
  effects(id: number, action: 'info' | 'choose'): Promise<SteamEffects | null>;
  list(revision?: number): Promise<SteamResult | null>;
  account(action: AccountAction): Promise<SteamResult>;
  cover(id: number, kind: 'header' | 'portrait' | 'hero'): Promise<string | null>;
  usage(id: number, mode: boolean | 'cached'): Promise<Usage | null>;
  estimate(id: number): Promise<boolean>;
  action(
    ...command: SteamCommand
  ): Promise<boolean | 'direct' | 'linux' | 'native-steam' | 'removed' | 'background' | 'client'>;
  installOptions(id: number, pick: boolean): Promise<NativeOptions>;
  installNative(id: number, platform: NativePlatform, remember?: boolean): Promise<{ outcome: string }>;
  installStatus(id: number): Promise<NativeProgress | undefined>;
  cancelInstall(id: number): Promise<void>;
  discardInstall(id: number): Promise<boolean>;
  onChange(callback: () => void): () => void;
  launchOptions(id: number): Promise<LaunchOptions>;
  chooseProgram(id: number): Promise<string | null>;
  saveLaunch(id: number, value: SteamLaunch): Promise<SteamResult>;
};
export const colors = ['#63e3da', '#79b5ff', '#c79bff', '#ff98bb', '#ffbe65', '#92d887'] as const;
export const symbols = ['folder', 'target', 'check', 'heart', 'swords', 'rocket'] as const;
export type Collection = {
  id: string;
  name: string;
  color: (typeof colors)[number];
  symbol: (typeof symbols)[number];
  ids: string[];
};
export type Shelves = { collections: Collection[]; stars: number[]; storeStars?: string[] };
export type Page =
  'all' | 'favorites' | 'recent' | 'wine' | 'steam' | 'gog' | 'epic' | `collection-${string}`;
export type Quick = 'all' | 'installed' | 'available' | 'updates';
export type Group = 'collection' | 'source' | 'status' | 'time' | 'feature' | 'runtime' | 'drive';
export type Filters = Partial<Record<Group, string[]>>;
export type ViewState = {
  page: Page;
  quick: Quick;
  filters: Filters;
  query: string;
  mode: 'grid' | 'list';
  size: number;
  sort: LibrarySort;
};
export type Fact = {
  incomplete?: boolean;
  mods?: boolean;
  reshade?: boolean;
  runtime?: 'wine' | 'proton' | 'unknown';
  directory?: string;
};
export type Entry = {
  product?: import('./stores').Product;
  remote?: boolean;
  versionChange?: string;
  id: string;
  name: string;
  favorite: boolean;
  shared: boolean;
  state: SteamState;
  playing: boolean;
  playtimeSeconds?: number;
  lastPlayed: number;
  bytes?: number;
  drive?: string;
  runtime?: string;
  mods?: boolean;
  reshade?: boolean;
} & ({ game: Game; steam?: never } | { game?: never; steam: SteamGame });
