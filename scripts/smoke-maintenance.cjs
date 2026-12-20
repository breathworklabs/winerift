// Use Xvfb and a fresh temporary --user-data-dir=/tmp/wgm-maint-XXXXXX.
const { app, ipcMain, dialog } = require('electron');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const dir = app.getPath('userData');
assert.match(dir, /^\/tmp\/wgm-maint-[a-zA-Z0-9]+$/);
const games = Array.from({ length: 200 }, (_, i) => ({
  id: 'g' + i,
  name: 'Game ' + i,
  installedVersion: '1',
  hltb: {},
}));
const file = dir + '/library.json';
fs.mkdirSync(dir + '/test-prefix');
games[0].winePrefix = dir + '/test-prefix';
fs.writeFileSync(file, JSON.stringify({ version: 1, games }), { flag: 'wx' });
fs.writeFileSync(
  dir + '/integrations.json',
  JSON.stringify({ metadata: false, images: false, news: false, hltb: false, cache: false }),
  { flag: 'wx' }
);
const requested = new Set();
const handle = ipcMain.handle.bind(ipcMain);
ipcMain.handle = (channel, fn) =>
  handle(
    channel,
    channel === 'artwork:local'
      ? (event, id, ...args) => {
          requested.add(id);
          return fn(event, id, ...args);
        }
      : fn
  );
global.fetch = async () => {
  throw Error('offline');
};
let promptCount = 0;
dialog.showMessageBoxSync = () => promptCount++;
dialog.showMessageBox = async () => ({ response: 0 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
app.once('browser-window-created', (_, win) =>
  win.webContents.once('did-finish-load', async () => {
    const run = (code) => win.webContents.executeJavaScript(code, true);
    const wait = async (fn) => {
      for (let i = 0; i < 100; i++) {
        if (await fn()) return;
        await sleep(70);
      }
      throw Error('Timeout ' + fn);
    };
    const click = async (selector) => {
      const el = 'document.querySelector(' + JSON.stringify(selector) + ')';
      await wait(() => run('!!' + el));
      await run(el + '.click()');
    };
    try {
      await wait(() => requested.size > 0);
      await sleep(400);
      assert.ok(requested.size < 100 && !requested.has('g199'));
      await run('document.querySelector(".grid [data-art=g199]").scrollIntoView()');
      await wait(() => requested.has('g199'));
      await run('gameManager.getLibrary().then(l=>gameManager.saveLibrary({...l,games:l.games.slice(0,2)}))');
      await click('.settings-nav');
      await click('.storage > button');
      await wait(() => run('!!document.querySelector(".storage-list .storage-row")'));
      assert.equal(await run('document.querySelectorAll(".storage-list button").length'), 0);
      await click('.storage > .storage-row button');
      await wait(() => JSON.parse(fs.readFileSync(file)).games.length === 200);
      await click('.nav-all');
      await click('.grid .card');
      await click('.game-toolbar .icon-button');
      await wait(() => run('!!document.querySelector(".edit-view input")'));
      await run(
        `(()=>{const el=document.querySelector('.edit-view input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'Changed');el.dispatchEvent(new Event('input',{bubbles:true}))})()`
      );
      await wait(() => run('!!document.querySelector(".edit-savebar")'));
      await sleep(150);
      win.close();
      await wait(() => promptCount === 1);
      assert.ok(!win.isDestroyed());
      assert.equal(await run('document.querySelector(".edit-view input").value'), 'Changed');
      win.on('closed', () => {
        assert.equal(promptCount, 2);
        assert.equal(JSON.parse(fs.readFileSync(file)).games[0].name, 'Game 0');
        console.log('PASS lazy artwork, disk usage, library restore, unsaved edits');
      });
      win.close();
    } catch (e) {
      console.error(e);
      app.exit(1);
    }
  })
);
require('../electron/main.cjs');
