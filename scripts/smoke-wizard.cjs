// Run with Node after building. Each phase starts a fresh Electron process.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

if (!process.versions.electron) {
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'wizard smoke '));
  try {
    for (const phase of ['install', 'interrupted', 'resume', 'profiles', 'verify']) {
      const sessions = path.join(root, 'wizard-installations.json');
      if (phase === 'interrupted') {
        fs.copyFileSync(sessions, sessions + '.ready');
        const snapshot = JSON.parse(fs.readFileSync(sessions, 'utf8'));
        snapshot.sessions[0].stage = 'running';
        fs.writeFileSync(sessions, JSON.stringify(snapshot));
      }
      if (phase === 'resume') fs.renameSync(sessions + '.ready', sessions);
      const result = require('node:child_process').spawnSync(
        require('electron'),
        ['--no-sandbox', '--disable-gpu', '--user-data-dir=' + root, __filename, phase],
        { stdio: 'inherit', timeout: 30000, env: { ...process.env, VITE_DEV_SERVER_URL: '' } }
      );
      if (result.error) throw result.error;
      assert.equal(result.status, 0, phase);
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
} else {
  const { app, ipcMain, dialog } = require('electron');
  const root = app.getPath('userData');
  assert.ok(path.basename(root).startsWith('wizard smoke '));
  const gameDir = path.join(root, 'example-game-wine');
  const winePrefix = path.join(gameDir, 'prefix');
  const exe = path.join(winePrefix, 'drive_c', 'Example.exe');
  const repairedExe = path.join(gameDir, 'Repaired', 'Repaired.exe');
  const phase = process.argv.at(-1);
  let unexpectedSpawnCount = 0;
  if (phase === 'resume') {
    const childProcess = require('node:child_process');
    childProcess.spawn = () => {
      unexpectedSpawnCount++;
      throw new Error('A game process must not launch while its executable is missing.');
    };
  }
  // Only the external installer and prefix creation are simulated.
  require('../electron/wizard-prefix.cjs').initializeWinePrefix = async () => {
    fs.mkdirSync(path.dirname(exe), { recursive: true });
    return { winePrefix };
  };
  require('../electron/wizard-installer.cjs').runWineInstaller = async () => {
    fs.writeFileSync(exe, 'fixture', { flag: 'wx' });
    const logFile = path.join(gameDir, '.wine-installer-example.log');
    fs.writeFileSync(logFile, 'fixture');
    return { logFile };
  };
  global.fetch = async () => {
    throw new Error('Offline test');
  };
  app.once('browser-window-created', (_, win) => {
    win.webContents.once('did-finish-load', async () => {
      const run = (script) =>
        win.webContents.executeJavaScript(script).catch((error) => {
          console.error(script);
          throw error;
        });
      async function waitFor(expression) {
        for (let i = 0; i < 100; i++) {
          if (await run('Boolean(' + expression + ')')) return;
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        throw new Error(expression + ' ' + (await run('document.body.innerText.slice(-600)')));
      }
      try {
        await waitFor('document.querySelector(".sidebar-heading button")');
        if (phase === 'install') {
          const sourcePath = path.join(root, 'Setup.exe');
          fs.writeFileSync(sourcePath, 'fixture');
          const runtimeId = await run(
            'gameManager.detectRuntimes().then(items=>items.find(x=>x.kind==="wine").path)'
          );
          await run('document.querySelector(".sidebar-heading button").click()');
          await waitFor('document.querySelector(".wizard-mode button")');
          const choices = await run(
            'Array.from(document.querySelectorAll(".add-wizard-fields select option"), option=>({label:option.textContent,path:option.value})).filter(option=>option.path)'
          );
          assert.equal(new Set(choices.map((item) => item.label)).size, choices.length);
          assert.ok(
            choices.every(
              (item) =>
                (!item.path.includes('/Gry Wine/') || item.path.includes('/Gry Wine/.runtimes/')) &&
                !item.label.includes(' · ')
            )
          );
          console.log('Runtime choices', choices.map((item) => item.label).join(', '));
          await run('document.querySelector(".wizard-mode button").click()');
          await run(`(() => {
            const fields = document.querySelectorAll('.add-wizard-fields input');
            const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
            ${JSON.stringify(['Example Game', sourcePath, root])}.forEach((value,index)=>{
              set.call(fields[index],value);
              fields[index].dispatchEvent(new Event('input',{bubbles:true}));
            });
            const runtime=document.querySelector('.add-wizard-fields select');
            runtime.value=${JSON.stringify(runtimeId)};
            runtime.dispatchEvent(new Event('change',{bubbles:true}));
          })()`);
          await waitFor('document.querySelector(".add-wizard-actions .primary:enabled")');
          assert.equal(
            await run('document.querySelector(".wizard-derived-paths code").textContent'),
            gameDir
          );
          await run('document.querySelector(".add-wizard-actions .primary").click()');
          await waitFor('document.querySelector(".wizard-installed-exe input")');
          assert.equal(await run('document.querySelector(".wizard-installed-exe input").value'), exe);
        } else if (phase === 'interrupted') {
          ipcMain.removeHandler('wizard:open-install-log');
          ipcMain.handle('wizard:open-install-log', () => new Promise(() => {}));
          await run('document.querySelector(".sidebar-heading button").click()');
          await waitFor('document.querySelector(".wizard-pending-actions .secondary")');
          await run('document.querySelectorAll(".wizard-pending-actions .secondary")[1].click()');
          await waitFor('document.querySelector(".wizard-pending-actions .secondary:disabled")');
          await run('document.querySelector(".wizard-pending-actions .secondary").click()');
          await waitFor('document.querySelector(".wizard-installed-exe .wizard-pending-error")');
          assert.equal(await run('document.querySelector(".wizard-installed-exe input").value'), '');
          await waitFor('document.querySelector(".wizard-installed-exe .primary:disabled")');
          await run(
            'const choice=document.querySelector(".wizard-installed-exe select");choice.selectedIndex=1;choice.dispatchEvent(new Event("change",{bubbles:true}))'
          );
          await waitFor('document.querySelector(".wizard-installed-exe .primary:enabled")');
          assert.equal(await run('document.querySelector(".wizard-installed-exe input").value'), exe);
        } else if (phase === 'resume') {
          fs.renameSync(gameDir, gameDir + '.offline');
          await run('document.querySelector(".sidebar-heading button").click()');
          await waitFor('document.querySelector(".wizard-pending-error")');
          assert.equal(await run('document.querySelector(".wizard-pending-actions .secondary")'), null);
          fs.renameSync(gameDir + '.offline', gameDir);
          await run('document.querySelector(".wizard-pending-heading button").click()');
          await waitFor('document.querySelector(".wizard-pending-actions .secondary")');
          await run('document.querySelector(".wizard-pending-actions .secondary").click()');
          await waitFor('document.querySelector(".wizard-installed-exe .primary:enabled")');
          assert.equal(await run('document.querySelector(".wizard-installed-exe input").value'), exe);
          // Fail only the post-commit refresh. Retrying must read, never reinstall.
          ipcMain.removeHandler('library:get');
          let failed = false;
          ipcMain.handle('library:get', () => {
            if (!failed) {
              failed = true;
              throw new Error('Simulated read failure');
            }
            return JSON.parse(fs.readFileSync(path.join(root, 'library.json'), 'utf8'));
          });
          await run('document.querySelector(".wizard-installed-exe .primary").click()');
          await waitFor('document.querySelector(".global-error button")');
          await run('document.querySelector(".global-error button").click()');
          await waitFor('document.querySelector(".hero h1")?.textContent==="Example Game"');
          await waitFor('document.querySelector(".play:enabled")');

          await waitFor('document.querySelector(".launch-check[data-status=ok]")');
          // Simulate a moved executable and verify the app offers a repair before launch.
          fs.mkdirSync(path.dirname(repairedExe), { recursive: true });
          fs.renameSync(exe, repairedExe);
          await run('document.querySelector(".play").click()');
          await waitFor('document.querySelector(".launch-check[data-status=error]")');
          assert.equal(unexpectedSpawnCount, 0);

          dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [repairedExe] });
          await waitFor('document.querySelector(".repair-exe")');
          await run('document.querySelector(".repair-exe").click()');
          await waitFor('document.querySelector(".launch-check[data-status=ok]")');
          assert.equal(unexpectedSpawnCount, 0);

          const repairedLibrary = JSON.parse(fs.readFileSync(path.join(root, 'library.json'), 'utf8'));
          assert.equal(repairedLibrary.games.length, 1);
          assert.equal(repairedLibrary.games[0].executable, repairedExe);
          assert.equal(repairedLibrary.games[0].workingDir, path.dirname(repairedExe));
          assert.equal(repairedLibrary.games[0].winePrefix, winePrefix);
        } else if (phase === 'profiles') {
          await waitFor('document.querySelector(".game-row")');
          await run('document.querySelector(".game-row").click()');
          await waitFor('document.querySelector(".game-toolbar .icon-button")');
          await run('document.querySelector(".game-toolbar .icon-button").click()');
          await waitFor('document.querySelector(".profile-choice")');
          assert.equal(await run('document.querySelector(".fps-setting input").checked'), false);
          assert.equal(await run('document.querySelector(".edit-savebar")'), null);
          await run('document.querySelector(".fps-setting input").click()');
          await waitFor('document.querySelector(".edit-savebar")');
          for (const top of [0, 400, 9999]) {
            await run('document.querySelector(".content").scrollTop=' + top);
            await waitFor(`(()=>{const b=document.querySelector(".edit-savebar .save"),r=b.getBoundingClientRect();
              return r.bottom<=innerHeight&&b.contains(document.elementFromPoint(r.x+30,r.y+12))})()`);
          }
          await run('document.querySelector(".topbar button").click()');
          await waitFor('document.querySelector(".leave-editor[open]")');
          await run('document.querySelector(".leave-editor button").click()');
          assert.equal(await run('document.querySelector(".fps-setting input").checked'), true);
          await run('document.querySelector(".edit-savebar button").click()');
          await waitFor('!document.querySelector(".edit-savebar")');
          assert.equal(await run('document.querySelector(".fps-setting input").checked'), false);
          await run('document.querySelector(".fps-setting input").click()');
          await waitFor('document.querySelector(".dependency-installer")');
          assert.equal(await run('document.querySelector(".dependency-installer").open'), false);
          assert.equal(await run('document.querySelector(".dependency-installer button").disabled'), true);
          for (const name of ['system32', 'syswow64'])
            fs.mkdirSync(path.join(winePrefix, 'drive_c/windows', name), { recursive: true });
          for (const name of ['system.reg', 'user.reg'])
            fs.writeFileSync(path.join(winePrefix, name), 'fixture');
          let prompted = false;
          dialog.showMessageBox = async (options) => {
            assert.equal(options.defaultId, 1);
            assert.ok(options.detail.includes(winePrefix));
            assert.ok(options.message.includes('D3DX9'));
            prompted = true;
            return { response: 1 };
          };
          await run(`const deps=document.querySelector('.dependency-installer');
            deps.open=true;
            const select=deps.querySelector('select');
            select.value='d3dx9';select.dispatchEvent(new Event('change',{bubbles:true}))`);
          await waitFor('document.querySelector(".dependency-installer button:enabled")');
          await run('document.querySelector(".dependency-installer button").click()');
          await waitFor('document.querySelector(".dependency-installer button:enabled")');
          assert.equal(prompted, true);
          assert.equal(await run('document.querySelector(".dependency-installer [role=alert]")'), null);
          assert.equal(fs.existsSync(path.join(winePrefix, 'winetricks.log')), false);
          await run('document.querySelector(".dependency-installer").open=false');
          await run(
            `Array.from(document.querySelectorAll('.profile-choice')).find(el=>el.textContent.includes('ReShade')).querySelector('.apply-profile').click()`
          );
          await waitFor('document.querySelectorAll(".profile-requirements input:checked").length===2');
          await run(`const nameField=document.querySelector('.profile-save-row input');
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(nameField,'Profile test');
            nameField.dispatchEvent(new Event('input',{bubbles:true}))`);
          await waitFor('document.querySelector(".profile-save-row button:enabled")');
          await run('document.querySelector(".profile-save-row button").click()');
          await waitFor('document.querySelector(".profile-list").textContent.includes("Profile test")');
          await run('document.querySelector(".edit-card .save").click()');
          await waitFor('document.querySelectorAll(".launch-dependencies label").length===2');
          const configured = await run('gameManager.getLibrary()');
          assert.equal(configured.games[0].showFps, true);
          assert.deepEqual(configured.games[0].dependencies, ['dxvk', 'reshade']);
          assert.equal(configured.games[0].profileBackup.firejail.privateDir, gameDir);
        } else {
          const library = await run('gameManager.getLibrary()');
          assert.equal(library.games.length, 1);
          assert.equal(library.games[0].winePrefix, winePrefix);
          assert.equal(library.games[0].executable, repairedExe);
          assert.equal(library.games[0].workingDir, path.dirname(repairedExe));
          await waitFor('document.querySelector(".game-row")');
          await run('document.querySelector(".game-row").click()');
          await waitFor('document.querySelector(".game-toolbar .icon-button")');
          await run('document.querySelector(".game-toolbar .icon-button").click()');
          await waitFor('document.querySelector(".restore-profile")');
          assert.ok(
            await run('document.querySelector(".profile-list").textContent.includes("Profile test")')
          );
          assert.equal(await run('document.querySelector(".fps-setting input").checked'), true);
          await run('document.querySelector(".fps-setting input").click()');
          await run('document.querySelector(".restore-profile").click()');
          await waitFor('document.querySelectorAll(".profile-requirements input:checked").length===0');
          await run('window.dispatchEvent(new KeyboardEvent("keydown",{ctrlKey:true,key:"s"}))');
          await waitFor('document.querySelector(".play")');
          const restored = await run('gameManager.getLibrary()');
          assert.equal(restored.games[0].showFps, false);
          assert.equal(restored.games[0].dependencies, undefined);
          assert.equal(restored.games[0].winePrefix, winePrefix);
          assert.equal(restored.games[0].executable, repairedExe);
          assert.deepEqual(await run('gameManager.listInstallations()'), []);
        }
        console.log('PASS', phase);
        app.exit(0);
      } catch (error) {
        console.error(error);
        app.exit(1);
      }
    });
  });
  require('../electron/main.cjs');
}
