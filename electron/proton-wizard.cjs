const path = require('node:path');

// Proton is a Steam compatibility tool, but launching a local Windows program
// does not imply Steam ownership. Do not invent/set an app id unless the caller
// explicitly asks for one; the usual standalone path needs compat data and a
// Steam client install path, then `proton run <exe>` creates pfx on first run.
function buildProtonLaunchSpec({
  protonPath,
  compatDataPath,
  steamClientPath,
  executable,
  args = [],
  appId,
} = {}) {
  for (const [label, value] of Object.entries({ protonPath, compatDataPath, steamClientPath, executable })) {
    if (typeof value !== 'string' || !path.isAbsolute(value) || value.includes('\0')) {
      throw new Error(`${label} musi być bezwzględną ścieżką.`);
    }
  }
  if (!Array.isArray(args) || args.some((arg) => typeof arg !== 'string' || arg.includes('\0'))) {
    throw new Error('Argumenty Protona muszą być listą tekstów bez znaków NUL.');
  }
  if (appId !== undefined && (!Number.isSafeInteger(appId) || appId <= 0)) {
    throw new Error('AppID musi być dodatnią liczbą całkowitą.');
  }

  const env = {
    STEAM_COMPAT_DATA_PATH: compatDataPath,
    STEAM_COMPAT_CLIENT_INSTALL_PATH: steamClientPath,
  };
  if (appId !== undefined) {
    // This is an optional compatibility hint, not an assertion of ownership.
    env.STEAM_COMPAT_APP_ID = String(appId);
    env.SteamAppId = String(appId);
    env.SteamGameId = String(appId);
  }
  return { command: protonPath, args: ['run', executable, ...args], env };
}

function buildProtonSandboxArgs({ protonPath, steamClientPath, privateDir, home, network = false } = {}) {
  for (const [label, value] of Object.entries({ protonPath, steamClientPath, privateDir, home })) {
    if (typeof value !== 'string' || !path.isAbsolute(value) || value.includes('\0'))
      throw new Error(`${label} musi być bezwzględną ścieżką.`);
  }
  if (typeof network !== 'boolean') throw new Error('Ustawienie sieci musi być wartością logiczną.');
  const args = ['--noprofile', `--private=${privateDir}`];
  if (!network) args.push('--net=none');
  // Paths outside HOME stay visible with --private. Whitelisting a runtime on
  // /media masks sibling game/install directories, so whitelist only when the
  // selected runtime would otherwise be hidden inside HOME. Firejail does not
  // reliably expose Steam Proton from HOME even with --whitelist, so reject it.
  const relativeRuntime = path.relative(home, protonPath);
  if (
    !relativeRuntime ||
    (!path.isAbsolute(relativeRuntime) &&
      relativeRuntime !== '..' &&
      !relativeRuntime.startsWith(`..${path.sep}`))
  )
    throw new Error('Proton znajduje się w katalogu HOME ukrytym przez Firejail. Użyj runtime poza HOME.');
  return args;
}

module.exports = { buildProtonLaunchSpec, buildProtonSandboxArgs };
