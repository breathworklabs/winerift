export type ReShadeInspection = { installed: boolean };
export type ReShadeBadgeState = 'checking' | 'detected' | 'absent' | 'unknown';
export type ReShadeBadgeResult = { state: Exclude<ReShadeBadgeState, 'checking'>; inferredPath: boolean };

export type ReShadeStatusBadgeProps = {
  gameId: string;
  executable?: string;
  hasLaunchScript?: boolean;
  inspect: (exe: string) => Promise<ReShadeInspection>;
  getScriptProfile?: (gameId: string) => Promise<unknown>;
};

/** Inspect known EXEs, or use only a narrowly derived static script hint. */
export async function inspectReShadeBadge({
  gameId,
  executable,
  hasLaunchScript,
  inspect,
  getScriptProfile,
}: ReShadeStatusBadgeProps): Promise<ReShadeBadgeResult> {
  let exe = executable;
  let inferredPath = false;
  if (!exe && hasLaunchScript && getScriptProfile) {
    try {
      const profile = await getScriptProfile(gameId);
      if (
        profile &&
        typeof profile === 'object' &&
        'executablePathHint' in profile &&
        typeof profile.executablePathHint === 'string'
      ) {
        exe = profile.executablePathHint;
      }
      inferredPath = !!exe;
    } catch {
      return { state: 'unknown', inferredPath: false };
    }
  }
  if (!exe) return { state: 'unknown', inferredPath: false };
  try {
    const result = await inspect(exe);
    if (typeof result?.installed !== 'boolean') return { state: 'unknown', inferredPath };
    return { state: result.installed ? 'detected' : 'absent', inferredPath };
  } catch {
    return { state: 'unknown', inferredPath };
  }
}
