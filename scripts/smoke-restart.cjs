// Run via xvfb-run -a node scripts/smoke-restart.cjs. Only the disposable
// manager is killed. The WineMine window lives on the private X display.
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const assert = require('node:assert/strict');
const wine = '/usr/local/bin/wine';
const gameId = 'restart-test';
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
if (!process.versions.electron) {
  assert.ok(process.env.XAUTHORITY?.includes('xvfb-run.'), 'Use a separate xvfb-run display');
  const tmp = fs.mkdtempSync('/tmp/wgm-crash-');
  const data = path.join(tmp, 'manager'),
    dir = path.join(tmp, 'game'),
    prefix = path.join(dir, 'prefix');
  fs.mkdirSync(data);
  fs.mkdirSync(dir);
  const env = {
    ...process.env,
    WINEDLLOVERRIDES: 'mscoree,mshtml=',
    WINEDEBUG: '-all',
    VITE_DEV_SERVER_URL: '',
  };
  const modTest = process.env.WGM_TEST_MODS === '1';
  const root = modTest ? path.join(dir, 'game') : dir;
  if (modTest) fs.mkdirSync(root);
  const executable = path.join(root, 'winemine.exe');
  try {
    fs.copyFileSync(
      path.resolve(fs.realpathSync(wine), '../../lib/wine/x86_64-windows/winemine.exe'),
      executable
    );
    // A nested Firejail can ignore --private and --env. Require our disposable
    // marker inside the mounted home before Wine may initialize any files.
    const marker = '.wgm-' + require('node:crypto').randomUUID();
    fs.writeFileSync(path.join(dir, marker), '', { flag: 'wx' });
    cp.execFileSync(
      'firejail',
      [
        '--noprofile',
        '--net=none',
        '--private=' + dir,
        '/bin/sh',
        '-ec',
        'test -f "$HOME/$1" || exit 71; export WINEPREFIX="$HOME/prefix"; exec "$2" wineboot -i',
        'init-test-prefix',
        marker,
        wine,
      ],
      { cwd: dir, env: { ...env, WINEPREFIX: prefix }, timeout: 90000, stdio: 'ignore' }
    );
    assert.equal(fs.realpathSync(prefix), prefix);
    const game = {
      id: gameId,
      name: 'WineMine',
      wizardManaged: true,
      wineBinary: wine,
      executable,
      workingDir: root,
      winePrefix: prefix,
      runtimeKind: 'wine',
      firejail: { enabled: true, privateDir: dir, network: false },
      playtimeSeconds: 60,
      installedVersion: '1',
      hltb: {},
    };
    if (modTest) {
      fs.mkdirSync(path.join(tmp, 'pack'));
      fs.writeFileSync(path.join(tmp, 'pack', 'theme.txt'), 'blue');
      fs.writeFileSync(path.join(root, 'theme.txt'), 'original');
    }
    fs.writeFileSync(path.join(data, 'library.json'), JSON.stringify({ version: 1, games: [game] }));
    for (const phase of ['crash', 'recover', 'relaunch']) {
      const result = cp.spawnSync(
        require('electron'),
        ['--no-sandbox', '--disable-gpu', '--user-data-dir=' + data, __filename, phase],
        { env, timeout: 55000, stdio: 'inherit' }
      );
      if (result.error) throw result.error;
      if (phase === 'crash') assert.equal(result.signal, 'SIGKILL');
      else assert.equal(result.status, 0);
      const saved = read(path.join(data, 'library.json'));
      assert.equal(saved.games.length, 1);
      console.log(phase, saved.games[0].playtimeSeconds);
    }
  } finally {
    if (fs.existsSync(path.join(data, 'pid'))) {
      const pid = Number(fs.readFileSync(path.join(data, 'pid'), 'utf8'));
      try {
        if (fs.readFileSync('/proc/' + pid + '/cmdline', 'utf8').includes(dir)) process.kill(pid, 'SIGTERM');
      } catch (e) {
        if (!['ENOENT', 'ESRCH'].includes(e.code)) {
          console.error(e);
          process.exitCode = 1;
        }
      }
    }
    fs.rmSync(tmp, { recursive: true, force: true });
  }
} else {
  const { app } = require('electron');
  const data = app.getPath('userData');
  assert.ok(data.startsWith('/tmp/wgm-crash-'));
  global.fetch = async () => {
    throw Error('offline');
  };
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const phase = process.argv.at(-1);
  const modTest = process.env.WGM_TEST_MODS === '1';
  const freeze = process.env.WGM_TEST_STOP_TIMER === '1' && phase !== 'relaunch';
  if (modTest)
    require('electron').dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [path.join(data, '../pack')],
    });
  app.once('browser-window-created', (_, win) =>
    win.webContents.once('did-finish-load', async () => {
      const run = (code) => win.webContents.executeJavaScript(code);
      const until = async (fn) => {
        for (let i = 0; i < 125; i++) {
          if (await fn()) return;
          await sleep(250);
        }
        throw Error('Timeout ' + fn);
      };
      const file = path.join(data, 'library.json');
      const time = () => read(file).games[0].playtimeSeconds;
      const launch = () => run('gameManager.launchGame({id:"restart-test"})');
      const windowId = () =>
        cp
          .spawnSync('xdotool', ['search', '--onlyvisible', '--class', 'winemine'], { encoding: 'utf8' })
          .stdout.trim()
          .split('\n')[0];
      try {
        if (phase !== 'recover') {
          if (modTest && phase === 'crash') {
            await until(() => run('!!document.querySelector(".grid .card")'));
            await run('document.querySelector(".grid .card").click()');
            await until(() =>
              run(
                '!!Array.from(document.querySelectorAll(".detail-tabs button")).find(b=>/Mods|Mody/.test(b.textContent))'
              )
            );
            await run(
              'Array.from(document.querySelectorAll(".detail-tabs button")).find(b=>/Mods|Mody/.test(b.textContent)).click()'
            );
            await until(() => run('!!document.querySelector(".mod-drop")'));
            // Wineboot may return while the temporary Wine services are still shutting down.
            const guard = require('../electron/reshade-process-guard.cjs');
            await until(async () => !(await guard.inspectWineActivity()).active);
            await run('document.querySelector(".mod-drop button:last-child").click()');
            await until(() => run('!!document.querySelector(".mod-preview")'));
            await run('document.querySelector(".mod-preview input[type=checkbox]").click()');
            await run('document.querySelector(".mod-preview .primary").click()');
            await until(() => run('!!document.querySelector(".mod-row input:checked")'));
          }
          const result =
            modTest && phase === 'relaunch'
              ? await run('gameManager.launchGame({id:"restart-test",withoutMods:true})')
              : await launch();
          assert.ok(result.pid);
          fs.writeFileSync(path.join(data, 'pid'), String(result.pid));
          fs.writeFileSync(path.join(data, 'start'), String(result.startedAt));
          await until(windowId);
          await sleep(3200);
          if (freeze) {
            assert.ok(await run('gameManager.stopPlaytime("restart-test")'));
            const active = read(
              path.join(
                data,
                'logs',
                fs.readdirSync(path.join(data, 'logs')).find((name) => name.endsWith('.active'))
              )
            );
            fs.writeFileSync(
              path.join(data, 'elapsed'),
              String(Math.floor((active.stoppedAt - active.startedAt) / 1000))
            );
            await sleep(1200);
          }
          if (phase === 'crash') process.kill(process.pid, 'SIGKILL');
        } else {
          assert.equal(time(), 60);
          if (freeze)
            assert.deepEqual(await run('gameManager.runningGames(true)'), [
              { id: gameId, timerStopped: true },
            ]);
          await until(() => run('document.querySelector(".poster .launch-status")!==null'));
          assert.ok(windowId());
          if (modTest) {
            const state = await run('gameManager.mods.list("restart-test")');
            assert.equal(state.sessions.length, 1);
            assert.equal(state.mods[0].replaced, 1);
            await assert.rejects(
              run('gameManager.mods.change("restart-test","toggle",{id:"' + state.mods[0].id + '"})')
            );
          }
          assert.equal((await run('gameManager.diagnose("restart-test")')).state, 'running');
          await assert.rejects(launch(), /śledzona/);
        }
        const before = time();
        const winId = windowId();
        cp.execFileSync('xdotool', ['windowfocus', winId, 'key', '--delay', '120', 'alt+F4']);
        await until(() => !windowId());
        await until(() => time() > before);
        const duration = (Date.now() - Number(fs.readFileSync(path.join(data, 'start')))) / 1000;
        const report = read(
          path.join(
            data,
            'logs',
            fs.readdirSync(path.join(data, 'logs')).find((name) => name.endsWith('.log.json'))
          )
        );
        const sessions = read(file).games[0].playSessions;
        assert.equal(sessions.length, phase === 'recover' ? 1 : 2);
        const seconds = freeze ? Number(fs.readFileSync(path.join(data, 'elapsed'))) : report.seconds;
        if (freeze) assert.ok(seconds < report.seconds);
        assert.deepEqual(sessions.at(-1), { startedAt: report.startedAt, seconds });
        assert.equal(
          sessions.reduce((sum, s) => sum + s.seconds, 60),
          time()
        );
        if (modTest) {
          const state = await run('gameManager.mods.list("restart-test")');
          assert.equal(state.sessions.length, 0);
          assert.equal(state.mods[0].enabled, true);
          assert.equal(fs.readFileSync(path.join(data, '../game/game/theme.txt'), 'utf8'), 'original');
        }
        assert.equal(time() - before, seconds);
        assert.ok(time() - before >= 2 && time() - before <= duration);
        assert.ok(duration - report.seconds < 10);
        app.exit(0);
      } catch (e) {
        console.error(e);
        app.exit(1);
      }
    })
  );
  require('../electron/main.cjs');
}
