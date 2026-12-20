// Run with xvfb-run -a node scripts/smoke-saves.cjs. Uses a disposable Wine prefix.
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { createSaveStore } = require('../electron/save-backups.cjs');
const { initializeWinePrefix } = require('../electron/wizard-prefix.cjs');

async function testProgress() {
  const root = await fs.mkdtemp('/tmp/wgm-backup-');
  try {
    const gameDir = path.join(root, 'test game');
    await fs.mkdir(gameDir);
    const home = process.env.HOME;
    const runtime = { kind: 'wine', path: '/usr/local/bin/wine' };
    const sandbox = { enabled: true, firejailPath: '/usr/bin/firejail', network: false };
    const { winePrefix } = await initializeWinePrefix({ gameDir, home, runtime, sandbox });
    const game = { id: 'demo', name: 'Progress reader', winePrefix };
    const store = createSaveStore(path.join(root, 'app'), home);
    const dir = path.join(
      winePrefix,
      'drive_c/users',
      require('node:os').userInfo().username,
      'Documents/TestGame/Saves'
    );
    await fs.mkdir(dir, { recursive: true });
    const slot = path.join(dir, 'slot.sav');
    await fs.writeFile(slot, '7\r\n');
    const id = await store.backup(game, 'manual');
    await fs.writeFile(slot, '12\r\n');
    await store.restore(game, id);
    const result = spawnSync(
      sandbox.firejailPath,
      ['--noprofile', '--net=none', '--private=' + gameDir, runtime.path, 'cmd.exe', '/c', 'type slot.sav'],
      {
        cwd: dir,
        env: { ...process.env, WINEPREFIX: path.join(home, 'prefix'), WINEDEBUG: '-all' },
        encoding: 'utf8',
        timeout: 45000,
      }
    );
    assert.equal(result.status, 0, result.stderr);
    assert.equal(Number(result.stdout.trim()), 7);
    const recovery = (await store.history(game.id)).find((item) => item.reason === 'restore');
    await store.restore(game, recovery.id);
    assert.equal(Number(await fs.readFile(slot, 'utf8')), 12);
    console.log('PASS Wine read restored level 7, recovery preserved level 12');
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
}
testProgress().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
