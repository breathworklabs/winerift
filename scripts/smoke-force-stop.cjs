// xvfb-run -a node scripts/smoke-force-stop.cjs
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const cp = require('node:child_process');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
if (!process.versions.electron) {
  const flags = require('./smoke-display.cjs')();
  const dir = fs.mkdtempSync('/tmp/wgm-stop-');
  const data = path.join(dir, 'data'),
    root = path.join(dir, 'private');
  fs.mkdirSync(data);
  fs.mkdirSync(path.join(root, 'prefix'), { recursive: true });
  const workingDir = path.join(root, 'game', 'fixture');
  fs.mkdirSync(workingDir, { recursive: true });
  const executable = path.join(workingDir, 'fixture.exe');
  fs.writeFileSync(executable, 'exec /bin/sleep 35\n');
  const game = {
    id: 'fixture',
    name: 'Stop fixture',
    wizardManaged: true,
    executable,
    workingDir,
    wineBinary: '/bin/bash',
    winePrefix: path.join(root, 'prefix'),
    runtimeKind: 'wine',
    firejail: { enabled: true, privateDir: root, network: false },
    playtimeSeconds: 0,
    hltb: {},
  };
  fs.writeFileSync(path.join(data, 'library.json'), JSON.stringify({ version: 1, games: [game] }));
  try {
    cp.execFileSync(require('electron'), [...flags, '--user-data-dir=' + data, __filename], {
      env: { ...process.env, VITE_DEV_SERVER_URL: '' },
      timeout: 30000,
      stdio: 'inherit',
    });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
} else {
  const { app, dialog } = require('electron');
  const data = app.getPath('userData');
  assert.ok(data.startsWith('/tmp/wgm-stop-'));
  global.fetch = async () => {
    throw Error('offline');
  };
  let dialogs = 0;
  dialog.showMessageBox = async (parent, opts) => {
    assert.match(opts.message, /Stop fixture/);
    assert.equal(opts.defaultId, 1);
    return { response: ++dialogs === 1 ? 1 : 0 };
  };
  app.once('browser-window-created', (_, win) =>
    win.webContents.once('did-finish-load', async () => {
      const run = (code) => win.webContents.executeJavaScript(code);
      const until = async (code) => {
        for (let i = 0; i < 100; i++) {
          if (await run(code)) return;
          await sleep(120);
        }
        throw Error('Timeout ' + code);
      };
      try {
        for (const selector of ['.grid .card', '.game-toolbar .play', '.force-stop']) {
          await until('!!document.querySelector("' + selector + '")');
          await run('document.querySelector("' + selector + '").click()');
        }
        await until('!!document.querySelector(".force-stop:enabled")');
        assert.ok(await run('!!document.querySelector(".game-toolbar .remove-game:disabled")'));
        await run(
          'document.querySelector(".game-row").dispatchEvent(new MouseEvent("contextmenu",{bubbles:true}))'
        );
        await until('!!document.querySelector(".game-context .remove-game:disabled")');
        await run('document.querySelector(".game-context button:enabled").blur()');
        assert.equal(dialogs, 1);
        await sleep(2300);
        assert.deepEqual(await run('gameManager.runningGames()'), ['fixture']);
        await run('document.querySelector(".stop-timer").click()');
        await until(
          '!document.querySelector(".stop-timer") && !!document.querySelector(".force-stop:enabled")'
        );
        assert.deepEqual(await run('gameManager.runningGames(true)'), [
          { id: 'fixture', timerStopped: true },
        ]);
        const frozen = JSON.parse(
          fs.readFileSync(
            path.join(
              data,
              'logs',
              fs.readdirSync(path.join(data, 'logs')).find((name) => name.endsWith('.active'))
            )
          )
        );
        await assert.rejects(run('gameManager.launchGame({id:"fixture"})'));
        await sleep(1500);
        await run('document.querySelector(".force-stop").click()');
        await until('!!document.querySelector(".game-toolbar .play:enabled")');
        assert.ok(await run('!!document.querySelector(".game-toolbar .remove-game:enabled")'));
        assert.equal(dialogs, 2);
        assert.deepEqual(await run('gameManager.runningGames()'), []);
        const game = JSON.parse(fs.readFileSync(path.join(data, 'library.json'))).games[0];
        assert.equal(game.playSessions.length, 1);
        assert.equal(game.playtimeSeconds, Math.floor((frozen.stoppedAt - frozen.startedAt) / 1000));
        console.log('Cancel, force stop, return to Play and single session commit OK');
        app.exit(0);
      } catch (error) {
        console.error(error);
        app.exit(1);
      }
    })
  );
  require('../electron/main.cjs');
}
