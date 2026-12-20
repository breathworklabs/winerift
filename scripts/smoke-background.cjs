// xvfb-run -a node scripts/smoke-background.cjs
// Real Electron and Firejail, temporary library and a sleep process in place of Wine.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
if (!process.versions.electron) {
  assert.ok(process.env.XAUTHORITY?.includes('xvfb-run.'));
  const dir = fs.mkdtempSync('/tmp/wgm-background-');
  try {
    const data = dir + '/data',
      priv = dir + '/private',
      workingDir = priv + '/game';
    fs.mkdirSync(data);
    fs.mkdirSync(workingDir, { recursive: true });
    fs.mkdirSync(priv + '/prefix');
    const game = {
      id: 'demo',
      name: 'Background fixture',
      wizardManaged: true,
      executable: workingDir + '/Demo.exe',
      workingDir,
      wineBinary: '/bin/bash',
      winePrefix: priv + '/prefix',
      runtimeKind: 'wine',
      firejail: { enabled: true, privateDir: priv, network: false },
      playtimeSeconds: 0,
      hltb: {},
    };
    fs.writeFileSync(game.executable, 'exec /bin/sleep 6\n');
    fs.writeFileSync(data + '/library.json', JSON.stringify({ version: 1, games: [game] }));
    fs.writeFileSync(data + '/tray-enabled', '');
    const shortcut = require('../electron/desktop-tools.cjs').shortcut(game, ['winerift']);
    const arg = shortcut.match(/--winerift-game=[a-f0-9]{64}/)[0];
    execFileSync(
      require('electron'),
      ['--no-sandbox', '--disable-gpu', '--user-data-dir=' + data, __filename, arg],
      { env: { ...process.env, VITE_DEV_SERVER_URL: '' }, timeout: 40000, stdio: 'inherit' }
    );
    assert.ok(fs.existsSync(data + '/verified'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
} else {
  const { app, dialog } = require('electron');
  const data = app.getPath('userData');
  assert.match(data, /^\/tmp\/wgm-background-[a-zA-Z0-9]+\/data$/);
  global.fetch = async () => {
    throw Error('offline');
  };
  const sessions = require('../electron/active-session.cjs');
  const playtime = require('../electron/playtime.cjs');
  const save = playtime.addPlaytime;
  let blocked = true,
    opened = 0,
    warnings = 0;
  async function full() {
    throw Object.assign(Error('fixture full'), { code: 'ENOSPC' });
  }
  sessions.markCompleted = full;
  playtime.addPlaytime = (...args) => (blocked ? full() : save(...args));
  dialog.showMessageBoxSync = () => {
    warnings++;
    return 0;
  };
  app.on('browser-window-created', (_, win) => {
    const first = ++opened === 1;
    win.webContents.once('did-finish-load', async () => {
      const run = (code) => win.webContents.executeJavaScript(code);
      const until = async (code) => {
        for (let i = 0; i < 100; i++) {
          if (await run(code)) return;
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        throw Error('Timeout ' + code);
      };
      try {
        if (first) {
          await until('!!document.querySelector(".force-stop:enabled")');
          assert.deepEqual(await run('gameManager.runningGames()'), ['demo']);
          win.close();
          return;
        }
        await until('!!document.querySelector(".session-warning button")');
        const [item] = await run('gameManager.tools.status().then(s=>s.pending)');
        assert.equal(item.volatile, true);
        await assert.rejects(run("gameManager.deleteGame({id:'demo'})"), /czasu gry|playtime/);
        assert.equal(JSON.parse(fs.readFileSync(path.join(data, 'library.json'))).games.length, 1);
        assert.ok(item.seconds >= 2);
        win.close();
        assert.equal(warnings, 1);
        assert.ok(!win.isDestroyed());
        blocked = false;
        await run('document.querySelector(".session-warning button").click()');
        await until('!document.querySelector(".session-warning button")');
        const [game] = JSON.parse(fs.readFileSync(path.join(data, 'library.json'))).games;
        assert.equal(game.playSessions.length, 1);
        assert.equal(game.playtimeSeconds, item.seconds);
        fs.writeFileSync(data + '/verified', 'ok');
        console.log('PASS shortcut, background exit, volatile time, close warning, single retry');
        app.exit(0);
      } catch (e) {
        console.error(e);
        app.exit(1);
      }
    });
  });
  require('../electron/main.cjs');
}
