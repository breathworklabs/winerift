export type FirejailSettings = {
  enabled: boolean;
  privateDir?: string;
  network?: boolean;
};

export const dependencyNames = {
  dxvk: 'DXVK',
  reshade: 'ReShade',
  vcrun: 'Visual C++',
  d3dx9: 'DirectX 9 (D3DX9)',
} as const;
export type Dependency = keyof typeof dependencyNames;
export type DependencyReport = Record<Dependency, 'present' | 'missing' | 'unknown' | 'managed'>;
export type GameLaunchSettings = {
  runtimeKind?: 'wine' | 'proton';
  protonPath?: string;
  dependencies?: Dependency[];
  executable?: string;
  workingDir?: string;
  winePrefix?: string;
  wineBinary?: string;
  args?: string[];
  firejail?: FirejailSettings;
};

export type GameWithLaunchSettings = GameLaunchSettings & {
  id: string;
  name: string;
  launchScript?: string;
  profileBackup?: GameLaunchSettings;
};

export type LaunchProfile = {
  id: string;
  name: string;
  settings: GameLaunchSettings;
  createdAt: string;
  sourceGameName?: string;
  testedOnSource?: true;
};

function cleanOptionalPath(value: unknown, field: string): string | undefined {
  if (value === undefined || value === '') return undefined;
  if (typeof value !== 'string' || value.length > 4096 || value.includes('\0'))
    throw new Error(`Nieprawidłowa ścieżka w polu ${field}.`);
  return value;
}

export function validateProfileName(name: unknown): string {
  if (typeof name !== 'string') throw new Error('Nazwa profilu musi być tekstem.');
  const normalized = name.trim();
  if (!normalized || normalized.length > 80 || /[\u0000-\u001f]/.test(normalized))
    throw new Error('Nazwa profilu musi mieć od 1 do 80 znaków.');
  return normalized;
}

export function extractLaunchSettings(game: GameWithLaunchSettings): GameLaunchSettings {
  return validateLaunchSettings({
    runtimeKind: game.runtimeKind ?? 'wine',
    protonPath: game.protonPath,
    dependencies: game.dependencies ?? [],
    executable: game.executable,
    workingDir: game.workingDir,
    winePrefix: game.winePrefix,
    wineBinary: game.wineBinary,
    args: game.args,
    firejail: game.firejail,
  });
}

export function validateLaunchSettings(value: unknown): GameLaunchSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Nieprawidłowe ustawienia profilu.');
  const raw = value as Record<string, unknown>;
  if (raw.runtimeKind !== undefined && raw.runtimeKind !== 'wine' && raw.runtimeKind !== 'proton')
    throw new Error('Nieprawidłowe środowisko profilu.');
  if (
    raw.dependencies !== undefined &&
    (!Array.isArray(raw.dependencies) ||
      raw.dependencies.some((key) => typeof key !== 'string' || !Object.hasOwn(dependencyNames, key)))
  )
    throw new Error('Nieprawidłowe zależności profilu.');
  let args: string[] | undefined;
  if (raw.args !== undefined) {
    if (
      !Array.isArray(raw.args) ||
      raw.args.length > 128 ||
      raw.args.some((arg) => typeof arg !== 'string' || arg.length > 4096 || arg.includes('\0'))
    )
      throw new Error('Nieprawidłowa lista argumentów profilu.');
    args = [...raw.args] as string[];
  }
  let firejail: FirejailSettings | undefined;
  if (raw.firejail !== undefined) {
    if (!raw.firejail || typeof raw.firejail !== 'object' || Array.isArray(raw.firejail))
      throw new Error('Nieprawidłowe ustawienia Firejail.');
    const jail = raw.firejail as Record<string, unknown>;
    if (
      typeof jail.enabled !== 'boolean' ||
      (jail.network !== undefined && typeof jail.network !== 'boolean')
    )
      throw new Error('Nieprawidłowe przełączniki Firejail.');
    firejail = {
      enabled: jail.enabled,
      privateDir: cleanOptionalPath(jail.privateDir, 'privateDir'),
      network: jail.network as boolean | undefined,
    };
  }
  const wineBinary = cleanOptionalPath(raw.wineBinary, 'wineBinary');
  return {
    runtimeKind: raw.runtimeKind,
    protonPath: cleanOptionalPath(raw.protonPath, 'protonPath'),
    dependencies: raw.dependencies ? [...new Set(raw.dependencies as Dependency[])] : undefined,
    executable: cleanOptionalPath(raw.executable, 'executable'),
    workingDir: cleanOptionalPath(raw.workingDir, 'workingDir'),
    winePrefix: cleanOptionalPath(raw.winePrefix, 'winePrefix'),
    wineBinary,
    args,
    firejail,
  };
}

export function createLaunchProfile(
  name: string,
  game: GameWithLaunchSettings,
  now = new Date()
): LaunchProfile {
  return {
    id: `profile-${crypto.randomUUID()}`,
    name: validateProfileName(name),
    settings: extractLaunchSettings(game),
    createdAt: now.toISOString(),
    sourceGameName: game.name,
  };
}

// A profile may select a different runtime build, never another game's files or prefix.
export function applyLaunchProfile<T extends GameWithLaunchSettings>(game: T, profile: LaunchProfile): T {
  const settings = validateLaunchSettings(profile.settings);
  const kind = game.runtimeKind ?? 'wine';
  if ((settings.runtimeKind ?? 'wine') !== kind) throw new Error('Profil wymaga innego środowiska.');
  const result = { ...game };
  if (kind === 'wine' && settings.wineBinary) result.wineBinary = settings.wineBinary;
  if (kind === 'proton' && settings.protonPath) result.protonPath = settings.protonPath;
  if (settings.args !== undefined) result.args = settings.args;
  if (settings.dependencies !== undefined) result.dependencies = settings.dependencies;
  if (settings.firejail)
    result.firejail = {
      ...game.firejail,
      enabled: kind === 'proton' || settings.firejail.enabled,
      network: settings.firejail.network ?? game.firejail?.network,
    };
  return result;
}

export function restoreLaunchSettings<T extends GameWithLaunchSettings>(game: T): T {
  if (!game.profileBackup || game.launchScript) return game;
  const backup = validateLaunchSettings(game.profileBackup);
  return {
    ...game,
    firejail: backup.firejail,
    dependencies: backup.dependencies,
    args: backup.args,
    wineBinary: backup.wineBinary,
    protonPath: backup.protonPath,
  };
}

export function suggestedProfiles(kind: 'wine' | 'proton'): LaunchProfile[] {
  const options: [string, Dependency[]][] =
    kind === 'wine'
      ? [
          ['Wine · Offline', []],
          ['Wine · Direct3D 11', ['dxvk', 'vcrun']],
          ['Wine · ReShade', ['dxvk', 'reshade']],
          ['Wine · Direct3D 9', ['d3dx9']],
        ]
      : [
          ['Proton · Offline', []],
          ['Proton · ReShade', ['dxvk', 'reshade']],
        ];
  return options.map(([name, dependencies], i) => ({
    name,
    id: 'profile-default-' + kind + i,
    createdAt: new Date(0).toISOString(),
    settings: { runtimeKind: kind, dependencies, firejail: { enabled: true, network: false } },
  }));
}

export function validateLaunchProfile(value: unknown): LaunchProfile {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Nieprawidłowy profil.');
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== 'string' || !/^profile-[a-zA-Z0-9-]{1,100}$/.test(raw.id))
    throw new Error('Nieprawidłowy identyfikator profilu.');
  if (typeof raw.createdAt !== 'string' || !Number.isFinite(Date.parse(raw.createdAt)))
    throw new Error('Nieprawidłowa data profilu.');
  if (
    raw.sourceGameName !== undefined &&
    (typeof raw.sourceGameName !== 'string' || raw.sourceGameName.length > 300)
  )
    throw new Error('Nieprawidłowa nazwa gry źródłowej.');
  if (raw.testedOnSource !== undefined && (raw.testedOnSource !== true || !raw.sourceGameName))
    throw new Error('Nieprawidłowy profil.');
  return {
    ...(raw.testedOnSource === true ? { testedOnSource: true as const } : {}),
    id: raw.id,
    name: validateProfileName(raw.name),
    settings: validateLaunchSettings(raw.settings),
    createdAt: raw.createdAt,
    sourceGameName: raw.sourceGameName as string | undefined,
  };
}

export function saveProfileToList(profiles: LaunchProfile[], profile: LaunchProfile): LaunchProfile[] {
  const valid = validateLaunchProfile(profile);
  if (
    profiles.some(
      (item) => item.id === valid.id || item.name.toLocaleLowerCase() === valid.name.toLocaleLowerCase()
    )
  )
    throw new Error('Profil o tej nazwie już istnieje.');
  return [...profiles, valid];
}
