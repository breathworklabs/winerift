// Use a temporary Electron profile and Xvfb. No games are launched.
const { app, ipcMain } = require('electron');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const dir = app.getPath('userData');
assert.match(dir, /^\/tmp\/wgm-sort-[a-zA-Z0-9]+$/);
const games = ['A', 'B', 'C'].map((name, i) => ({
  id: name,
  name,
  playtimeSeconds: [0, 120, 60][i],
  playSessions:
    i === 1
      ? Array.from({ length: 12 }, (_, index) => ({
          startedAt: new Date().setDate(new Date().getDate() - index),
          seconds: 10,
        }))
      : [],
  lastLaunchedAt: [0, 100, 300][i],
  favorite: i !== 1,
  installedVersion: '1.0.0',
  versionSource: 'manual',
  steam: { appId: i + 1, portraitImage: 'data:,', name },
  hltb: {},
}));
fs.writeFileSync(dir + '/library.json', JSON.stringify({ version: 1, games }));
fs.writeFileSync(
  dir + '/integrations.json',
  JSON.stringify({ metadata: false, images: false, news: true, hltb: false, cache: true })
);
global.fetch = async () => Response.json({ appnews: { newsitems: [] } });
app.once('browser-window-created', (_, win) => {
  const run = (code) => win.webContents.executeJavaScript(code);
  const wait = async (fn) => {
    for (let i = 0; i < 75; i++) {
      if (await fn()) return;
      await new Promise((r) => setTimeout(r, 80));
    }
    throw Error('Timeout ' + fn);
  };
  const order = () =>
    run("[...document.querySelectorAll('.grid .card > strong')].map(el=>el.textContent).join('')");
  const open = async () => {
    await run("document.querySelector('#library-sort').click()");
    await wait(() => run("!!document.querySelector('#library-sort-options')"));
  };
  const sort = async (mode) => {
    await open();
    await run(`document.querySelector('[data-sort="${mode}"]').click()`);
  };
  const key = (keyCode) => {
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode });
    if (keyCode === 'Enter') win.webContents.sendInputEvent({ type: 'char', keyCode: '\r' });
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode });
  };
  win.webContents.once('did-finish-load', async () => {
    try {
      await wait(async () => (await order()) === 'ABC');
      await run(
        `localStorage.setItem('steam-news-v2:2',JSON.stringify({checked:Date.now(),items:[{date:1,title:'Update',url:'',windowsVersion:'2.0.0'}]}))`
      );
      await open();
      await wait(() => run("document.activeElement.dataset.sort==='default'"));
      if (process.env.SORT_PREVIEW) {
        for (const theme of ['dark', 'light']) {
          await run(`document.documentElement.dataset.theme='${theme}'`);
          await new Promise((resolve) => setTimeout(resolve, 220));
          const rect = await run("document.querySelector('#library-sort').getBoundingClientRect().toJSON()");
          const image = await win.webContents.capturePage({
            x: Math.floor(rect.right) - 302,
            y: Math.floor(rect.top) - 16,
            width: 338,
            height: 295,
          });
          fs.writeFileSync(dir + '/' + theme + '.png', image.toPNG());
        }
      }
      key('Escape');
      await wait(() =>
        run("document.activeElement.id==='library-sort' && !document.querySelector('#library-sort-options')")
      );
      key('Down');
      await wait(() => run("document.activeElement.dataset.sort==='default'"));
      key('Down');
      key('Down');
      await wait(() => run("document.activeElement.dataset.sort==='recent'"));
      key('Enter');
      await wait(async () => (await order()) === 'CBA');
      await new Promise((resolve) => {
        win.webContents.once('did-finish-load', resolve);
        win.reload();
      });
      await wait(async () => (await order()) === 'CBA');
      await sort('playtime');
      await wait(async () => (await order()) === 'BCA');
      await sort('updates');
      await wait(async () => (await order()) === 'BAC');
      await run("document.querySelector('.catalog-grid [data-art=B]').focus()");
      await wait(() =>
        run("document.querySelector('.catalog-grid [data-art=B] .version-change')?.offsetHeight > 0")
      );
      assert.equal(
        await run("document.querySelector('.catalog-grid [data-art=B] .version-change').textContent"),
        '1.0.0 → 2.0.0'
      );
      await sort('recent');
      await run("document.querySelector('.nav-favorites').click()");
      await wait(async () => (await order()) === 'CA');
      await run(
        `{const input=document.querySelector('.sidebar-search');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'A'); input.dispatchEvent(new Event('input',{bubbles:true}));}`
      );
      await wait(async () => (await order()) === 'A');
      await run("document.querySelector('.nav-stats').click()");
      const rows = () => run("document.querySelectorAll('.stats-history tbody tr').length");
      await wait(async () => (await rows()) === 10);
      if (process.env.STATS_PREVIEW) {
        await new Promise((resolve) => setTimeout(resolve, 200));
        fs.writeFileSync(
          dir + '/stats.png',
          (await win.webContents.capturePage()).resize({ width: 800 }).toPNG()
        );
      }
      await run("document.querySelector('.stats-history .secondary').click()");
      await wait(async () => (await rows()) === 12);
      await run("document.querySelector('.stats-period button').click()");
      await wait(async () => (await rows()) === 7);
      await run("document.querySelector('.stats-rank').click()");
      await wait(() => run("!!document.querySelector('.detail-main .play-stats')"));
      assert.equal(await rows(), 10);
      await run("document.querySelector('.topbar button').click()");
      await wait(() => run("!!document.querySelector('.library-view .play-stats')"));
      await run("document.querySelector('.nav-all').click()");
      await wait(async () => (await order()) === 'A');
      console.log('PASS sort, reload, updates, favorites, search, statistics, history, navigation');
      app.exit(0);
    } catch (e) {
      console.error(e, await order());
      app.exit(1);
    }
  });
});
require('../electron/main.cjs');
ipcMain.removeHandler('image-cache:steam');
ipcMain.handle('image-cache:steam', () => 'data:,');
