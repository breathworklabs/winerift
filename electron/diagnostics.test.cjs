const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { findScriptLog, readTail } = require('./diagnostics.cjs');
test('finds literal game log paths without evaluating shell expressions', () => {
  assert.equal(
    findScriptLog("game_home='/media/player/Gry Wine/Rayman'\n"),
    '/media/player/Gry Wine/Rayman/game.log'
  );
  assert.equal(findScriptLog('game_home="$HOME/game"'), null);
  assert.equal(findScriptLog("game_home='relative'"), null);
});
test('reads bounded tail of a log', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'wine-log-test-'));
  try {
    const file = path.join(dir, 'game.log');
    await fs.writeFile(file, '0123456789');
    assert.equal(await readTail(file, 4), '6789');
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('short Proton start failures are distinguished from normal or long sessions', () => {
  const { earlyLaunchFailure } = require('./diagnostics.cjs');
  const steam = "SteamAPI_Init(): Failed to load module 'C:\\Steam\\steamclient64.dll'";
  assert.equal(earlyLaunchFailure(steam, 2), 'steam-client-missing');
  assert.equal(earlyLaunchFailure(steam, 54), null);
  assert.equal(earlyLaunchFailure('OSError: [Errno 122] Disk quota exceeded: file', 3), 'disk-full');
  assert.equal(earlyLaunchFailure('OSError: [Errno 28] No space left on device', 4), 'disk-full');
  assert.equal(earlyLaunchFailure('Proton: Error while copying nvngx_update.exe', 3), null);
  assert.equal(earlyLaunchFailure('SteamAPI_Init(): OK', 2), null);
});
