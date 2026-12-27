// Disposable library, HOME and freedesktop trash. Never pass a real game to this test.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
if (!process.versions.electron) {
  const flags = require('./smoke-display.cjs')();
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'delete-smoke-'));
  const home = path.join(root, 'home');
  fs.mkdirSync(home);
  try {
    const result = require('node:child_process').spawnSync(
      require('electron'),
      [...flags, '--user-data-dir=' + path.join(root, 'library'), __filename],
      {
        stdio: 'inherit',
        timeout: 30000,
        env: {
          ...process.env,
          HOME: home,
          XDG_CONFIG_HOME: path.join(home, '.config'),
          XDG_CACHE_HOME: path.join(home, '.cache'),
          XDG_DATA_HOME: path.join(home, '.local/share'),
          VITE_DEV_SERVER_URL: '',
        },
      }
    );
    if (result.error) throw result.error;
    assert.equal(result.status, 0);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
} else {
  const { app, dialog, shell, ipcMain } = require('electron');
  const data = app.getPath('userData'),
    root = path.dirname(data);
  assert.ok(path.basename(root).startsWith('delete-smoke-'));
  assert.equal(app.getPath('home'), path.join(root, 'home'));
  const games = ['Alpha', 'Beta', 'Gamma'].map((name) => {
    const installDir = path.join(root, name),
      protonCompatDataPath = path.join(installDir, 'proton-prefix');
    fs.mkdirSync(protonCompatDataPath, { recursive: true });
    const executable = path.join(protonCompatDataPath, 'demo.exe');
    fs.writeFileSync(executable, name);
    return {
      id: name,
      name,
      installDir,
      protonCompatDataPath,
      executable,
      runtimeKind: 'proton',
      installedVersion: '1',
      hltb: {},
    };
  });
  const launcher = path.join(app.getPath('home'), '.local/bin/gamma');
  fs.mkdirSync(path.dirname(launcher), { recursive: true });
  fs.writeFileSync(
    launcher,
    '#!/bin/sh\ncat "$HOME/../Gamma/proton-prefix/demo.exe" > "$HOME/tmp" && mv "$HOME/tmp" "$HOME/started"\n',
    { mode: 0o700 }
  );
  games[2].launchScript = launcher;
  fs.mkdirSync(data, { recursive: true });
  fs.writeFileSync(path.join(data, 'library.json'), JSON.stringify({ version: 1, games }));
  fs.writeFileSync(
    path.join(data, 'integrations.json'),
    JSON.stringify({ metadata: false, images: false, news: false, hltb: false, cache: false })
  );
  if (!process.env.CHECK_WINEHQ)
    global.fetch = async () => {
      throw Error('Offline');
    };
  const save = path.join(games[0].protonCompatDataPath, 'slot.sav');
  fs.writeFileSync(save, 'level 1');
  let confirmations = 0,
    moves = 0;
  dialog.showMessageBox = async (options) => {
    assert.equal(options.defaultId, 1);
    if (options.message.startsWith('Alpha —')) return { response: 0 };
    assert.ok(options.message.endsWith(games[0].installDir));
    confirmations++;
    if (confirmations === 2) {
      fs.renameSync(games[0].installDir, games[0].installDir + '.original');
      fs.mkdirSync(games[0].protonCompatDataPath, { recursive: true });
    }
    return { response: confirmations === 1 ? 1 : 0 };
  };
  const trash = shell.trashItem.bind(shell);
  shell.trashItem = async (target) => {
    assert.equal(target, games[0].installDir);
    moves++;
    await trash(target);
  };
  app.once('browser-window-created', (_, win) =>
    win.webContents.once('did-finish-load', async () => {
      const run = (expr) => win.webContents.executeJavaScript(expr);
      async function until(expr) {
        for (let i = 0; i < 120; i++) {
          if (await run('Boolean(' + expr + ')')) return;
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        throw Error(expr + ' ' + (await run('document.body.innerText.slice(-650)')));
      }
      const submit = 'document.querySelector(".delete-dialog .delete-actions button:last-child:enabled")';
      async function openFromMenu(selector) {
        const target = 'document.querySelector("' + selector + '")';
        await until(target);
        await run(target + '.dispatchEvent(new MouseEvent("contextmenu",{bubbles:true}))');
        await until('document.querySelector(".game-context .remove-game:enabled")');
        await run('document.querySelector(".game-context .remove-game").click()');
        await until('document.querySelector(".delete-dialog:modal")');
        assert.equal(await run('document.querySelector("#delete-game-title").innerText'), 'Usuń Beta');
        assert.equal(await run('document.querySelectorAll(".delete-option input:checked").length'), 0);
      }
      try {
        await openFromMenu('.grid .card[data-art=Beta]');
        await run('document.querySelector(".delete-dialog .delete-actions button").click()');
        await until('!document.querySelector(".delete-dialog")');
        assert.equal(await run('document.querySelectorAll(".grid .card").length'), 3);
        await run('document.querySelector(".game-row[data-art=Alpha]").click()');
        await until('document.querySelector(".game-toolbar .remove-game:enabled")');
        assert.ok(
          await run(`(() => {
          const box = document.querySelector(".game-toolbar .remove-game").getBoundingClientRect();
          return box.width > 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight;
        })()`)
        );
        await run(
          '[...document.querySelectorAll(".detail-tabs button")].find(b=>b.textContent.trim()==="Zapisy").click()'
        );
        await until('document.querySelector(".save-create:enabled")');
        await run('document.querySelector(".save-create").click()');
        await until('document.querySelector(".save-history button:last-child:enabled")');
        fs.writeFileSync(save, 'level 2');
        await run('document.querySelector(".save-history button:last-child").click()');
        await until('document.querySelectorAll(".save-history").length===2');
        assert.equal(fs.readFileSync(save, 'utf8'), 'level 1');
        // Simulate the next launch reading its saved level from disk.
        const loadLevel = () => Number(fs.readFileSync(save, 'utf8').match(/^level (\d+)$/)[1]);
        assert.equal(loadLevel(), 1);
        await run('document.querySelector(".detail-tabs button").click()');
        await run('document.querySelector(".game-toolbar .remove-game").click()');
        await until('document.querySelector(".delete-dialog:modal")');
        assert.equal(await run('document.querySelector("#delete-game-title").innerText'), 'Usuń Alpha');
        assert.equal(await run('document.querySelectorAll(".delete-option input:checked").length'), 0);
        await run('document.querySelector(".delete-option input").click()');
        await until('document.querySelector(".delete-dialog .delete-actions button:last-child:disabled")');
        await run('document.querySelectorAll(".delete-option input")[1].click()');
        await until(submit);
        await run(submit + '.click()');
        await until(submit);
        assert.equal(confirmations, 1, await run('document.querySelector(".delete-dialog").innerText'));
        assert.equal(moves, 0);
        await run(submit + '.click()');
        await until('document.querySelector(".delete-dialog [role=alert]")');
        assert.equal(moves, 0);
        fs.renameSync(games[0].installDir, games[0].installDir + '.replacement');
        fs.renameSync(games[0].installDir + '.original', games[0].installDir);
        const fsp = require('node:fs/promises');
        const originalSpace = fsp.statfs;
        try {
          fsp.statfs = async () => ({ bavail: 0, bsize: 4096 });
          await run(submit + '.click()');
          await until(
            'document.querySelector(".delete-dialog [role=alert]")?.innerText.includes("Brak miejsca")'
          );
          assert.equal(moves, 0);
          assert.equal(fs.readFileSync(save, 'utf8'), 'level 1');
        } finally {
          fsp.statfs = originalSpace;
        }
        await run(submit + '.click()');
        await until('!document.querySelector(".delete-dialog")');
        assert.equal(moves, 1);
        const history = await run('gameManager.saves.history()');
        assert.deepEqual(
          history.map((x) => x.reason),
          ['delete', 'restore', 'manual']
        );
        assert.equal(history[0].gameName, 'Alpha');
        const archive = path.join(data, 'save-backups', history[0].id);
        assert.equal(fs.readFileSync(path.join(archive, '00000', 'slot.sav'), 'utf8'), 'level 1');
        await run('document.querySelector(".settings-nav").click()');
        await until('document.querySelectorAll(".runtime-panel .rt-row").length===5');
        await run('document.querySelectorAll(".runtime-panel .rt-row button")[1].click()');
        await until(
          process.env.CHECK_WINEHQ
            ? 'document.querySelector(".runtime-panel").innerText.includes("Wine stable")'
            : 'document.querySelector(".runtime-panel [role=alert]")'
        );
        await until('document.querySelectorAll(".settings-view .save-history").length===3');
        assert.equal(
          await run('document.querySelector(".settings-view .save-history strong").textContent'),
          'Alpha'
        );
        assert.ok(!fs.existsSync(games[0].installDir));
        const trashed = path.join(process.env.XDG_DATA_HOME, 'Trash/files/Alpha');
        assert.ok(fs.existsSync(trashed), 'Expected Alpha in the isolated trash');
        fs.renameSync(trashed, games[0].installDir);
        assert.equal(fs.readFileSync(games[0].executable, 'utf8'), 'Alpha');
        await run('document.querySelector(".game-row[data-art=Gamma]").click()');
        await until('document.querySelector(".hero h1")?.innerText === "Gamma"');
        await openFromMenu('.game-row[data-art=Beta]');
        await run(submit + '.click()');
        await until('!document.querySelector(".game-row[data-art=Beta]")');
        assert.equal(await run('document.querySelector(".hero h1").innerText'), 'Gamma');
        assert.deepEqual(await run('gameManager.getLibrary().then(x=>x.games.map(g=>g.id))'), ['Gamma']);
        for (const game of games.slice(1)) assert.equal(fs.readFileSync(game.executable, 'utf8'), game.name);
        await run('gameManager.launchGame({id:"Gamma"})');
        const marker = path.join(app.getPath('home'), 'started');
        for (let i = 0; i < 50 && !fs.existsSync(marker); i++)
          await new Promise((resolve) => setTimeout(resolve, 50));
        assert.equal(fs.readFileSync(marker, 'utf8'), 'Gamma');
        console.log(
          'PASS save restore, low space, archive after removal, remaining launcher, cancellation, nested Proton trash, file recovery and entry-only removal'
        );
        app.exit(0);
      } catch (error) {
        console.error(error);
        app.exit(1);
      }
    })
  );
  require('../electron/main.cjs');
  ipcMain.removeHandler('metadata:steam-search');
  ipcMain.handle('metadata:steam-search', () => []);
}
