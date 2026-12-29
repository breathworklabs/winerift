const fs = require('node:fs/promises');
const path = require('node:path');

// Read a literal game_home assignment only; never execute or interpolate a script.
function findScriptLog(script) {
  const match = script.match(/^game_home=(['"])([^\n'"]+)\1\s*$/m);
  if (!match || !path.isAbsolute(match[2]) || /[$`]/.test(match[2])) return null;
  return path.join(match[2], 'game.log');
}
async function readTail(file, maxBytes = 65536) {
  const handle = await fs.open(file, 'r');
  try {
    const stat = await handle.stat();
    if (!stat.isFile()) throw new Error('Log nie jest zwykłym plikiem.');
    const size = Math.min(stat.size, maxBytes);
    const buffer = Buffer.alloc(size);
    const { bytesRead } = await handle.read(buffer, 0, size, Math.max(0, stat.size - size));
    return buffer.subarray(0, bytesRead).toString('utf8');
  } finally {
    await handle.close();
  }
}
function failedDx9Effects(text) {
  return /E5017: [^\r\n]*fx_2_0/i.test(text) && /Failed shader setup\.\s+Exiting the game\.\s*$/i.test(text);
}
// A wrapper may exit successfully even when the game fails to initialize.
// Restrict this heuristic to a short launch and explicit terminal errors.
function earlyLaunchFailure(text, seconds) {
  if (seconds > 15) return null;
  if (/OSError: \[Errno (?:122|28)\] (?:Disk quota exceeded|No space left on device)/i.test(text))
    return 'disk-full';
  if (/SteamAPI_Init\(\): Failed to load module [^\n]*steamclient(?:64)?\.dll/i.test(text))
    return 'steam-client-missing';
  return null;
}
module.exports = { findScriptLog, readTail, earlyLaunchFailure, failedDx9Effects };
