// Run in Xvfb with a new --user-data-dir=/tmp/winerift-demo-XXXXXX.
const { app, ipcMain, nativeImage } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const dir = app.getPath('userData');
assert.match(dir, /^\/tmp\/winerift-demo-[a-zA-Z0-9]+$/);
const { covers, readCover } = require('./demo-covers.cjs');
const recording = process.env.WINERIFT_RECORD === '1';
const language = process.env.WINERIFT_RECORD_LANG || 'en';
assert.ok(['en', 'pl'].includes(language));
const titles = covers.map((c) => c.title);
const images = covers.map((cover) => {
  const mime = cover.url.endsWith('.png') ? 'image/png' : 'image/jpeg';
  const bytes = readCover(cover);
  const { width, height } = nativeImage.createFromBuffer(bytes).getSize();
  const verticalScale = Math.max(1, (width * 1.5) / height) * 1.12;
  const source = 'data:' + mime + ';base64,' + bytes.toString('base64');
  // Fit different print formats inside the launcher's portrait slots.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="360" height="540">
 <defs><filter id="blur"><feGaussianBlur stdDeviation="9"/></filter>
 <image id="original" xlink:href="${source}" width="360" height="540" preserveAspectRatio="xMidYMid meet"/></defs>
 <rect width="360" height="540" fill="#0e1923"/>
 <use xlink:href="#original" transform="translate(180 270) scale(1.12 ${verticalScale}) translate(-180 -270)" filter="url(#blur)" opacity=".74"/>
 <use xlink:href="#original"/></svg>`;
  return 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
});
const games = titles.map((name, i) => {
  const playSessions = Array.from({ length: 17 - i }, (_, k) => ({
    startedAt: Date.now() - ((k * 3 + i * 5) % 28) * 86400000 - (i * 4 + 8) * 600000,
    seconds: 900 + ((i * 131 + k * 478) % 5400),
  }));
  return {
    id: 'demo-' + i,
    name,
    playSessions,
    playtimeSeconds: playSessions.reduce((n, x) => n + x.seconds, 0),
    favorite: i === 0 || i === 4,
    steam: { appId: i + 1, name, portraitImage: 'cover:' + i, headerImage: 'small:' + i },
  };
});
const local = require('../demo-output/library.cjs')(games, images);
fs.writeFileSync(dir + '/library.json', JSON.stringify({ version: 1, games: local }), { flag: 'wx' });
fs.writeFileSync(dir + '/updates-disabled', '');
fs.writeFileSync(
  dir + '/integrations.json',
  JSON.stringify({ metadata: false, images: true, news: false, hltb: false, cache: false })
);
global.fetch = async () => {
  throw Error('Network disabled for demo');
};
app.once('browser-window-created', (_, win) => {
  win.setContentSize(1390, 1040);
  const run = (code) => win.webContents.executeJavaScript(code);
  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  async function wait(code) {
    for (let n = 0; n < 100; n++) {
      if (await run(code)) return;
      await delay(60);
    }
    throw Error(code);
  }
  async function click(selector) {
    const target = 'document.querySelector(' + JSON.stringify(selector) + ')';
    await wait(target + '?.checkVisibility() && !' + target + '.disabled');
    await run(target + '.click();true');
    await delay(150);
  }
  async function shot(name) {
    await delay(450);
    fs.writeFileSync(
      path.join(__dirname, '../docs/screenshots', name + '.png'),
      (await win.webContents.capturePage()).toPNG()
    );
  }
  win.webContents.once('did-finish-load', async () => {
    try {
      await wait("!!document.querySelector('.poster img')");
      await delay(350);
      for (const lang of recording ? [language] : ['en', 'pl']) {
        await run("localStorage.setItem('wine-library-language','" + lang + "')");
        await new Promise((resolve) => {
          win.webContents.once('did-finish-load', resolve);
          win.reload();
        });
        await wait(
          "Array.from(document.querySelectorAll('.poster img')).filter(i=>i.naturalWidth).length===" +
            covers.length
        );
        assert.equal(await run('document.documentElement.lang'), lang);
        if (recording) {
          await require('../demo-output/record.cjs')(win, run, delay, lang);
          break;
        }
        await shot('library-' + lang);
        await click('.nav-stats');
        await wait("!!document.querySelector('.stats-source')");
        await shot('stats-' + lang);
        await click('[data-page=steam]');
        await click('.view-switch button:last-child');
        await wait("document.querySelectorAll('.catalog-line .steam-art img').length===3");
        await shot('steam-' + lang);
        await click('.view-switch button:first-child');
        await click('[data-page=gog]');
        await click('.card[data-entry-id="demo-0"]');
        await click('.store-panel label:has(input[type=checkbox]):last-of-type input');
        await wait("!!document.querySelector('.store-panel input:checked')");
        await shot('gog-' + lang);
        await click('.store-panel header button');
        await click('[data-page=epic]');
        await click('.card[data-entry-id="demo-2"]');
        await click('.store-confirm');
        await wait("document.querySelector('.store-job progress')?.value >= 40");
        await shot('epic-' + lang);
        await click('.store-panel header button');
        await click('.nav-all');
        await wait("document.querySelectorAll('.card').length === 12");
      }
      app.exit(0);
    } catch (e) {
      console.error(e);
      app.exit(1);
    }
  });
});
require('../electron/main.cjs');
ipcMain.removeHandler('image-cache:steam');
ipcMain.handle('image-cache:steam', (_, url) => images[Number(url.split(':')[1])]);
