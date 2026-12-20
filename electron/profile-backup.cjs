const { isDeepStrictEqual } = require('node:util');
function launchSettings(game) {
  const { wineBinary, protonPath, args, firejail, dependencies } = game;
  return { wineBinary, protonPath, args, firejail, dependencies };
}
// Keep one rollback point in the same atomic write as the new configuration.
// A later metadata or playtime update must not replace it.
function withProfileBackup(previous, game) {
  if (!previous || previous.launchScript || game.launchScript) return game;
  const before = launchSettings(previous);
  const changed = !isDeepStrictEqual(before, launchSettings(game));
  return { ...game, profileBackup: changed ? before : previous.profileBackup };
}
module.exports = { withProfileBackup };
