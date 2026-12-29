// Synthetic accounts, executable and artwork. No child launcher or game runs.
const { app, ipcMain } = require('electron');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const root = app.getPath('userData');
assert.match(root, /^\/tmp\/wgm-library-[a-zA-Z0-9]+$/);
assert.equal(process.env.HOME, root);
const games = Array.from({ length: 80 }, (_, i) => ({
  id: 'g' + i,
  name: 'Local ' + String(i).padStart(2, '0'),
  installedVersion: '1',
  hltb: {},
  steam: {
    appId: i + 1,
    name: 'Test',
    headerImage: 'https://example.invalid/header/' + i,
    portraitImage: 'https://example.invalid/portrait/' + i,
    heroImage: 'https://example.invalid/hero/' + i,
  },
}));
games[0].executable = root + '/demo.exe';
games[0].launchScript = root + '/.local/bin/demo';
fs.mkdirSync(root + '/.local/bin', { recursive: true });
fs.writeFileSync(games[0].launchScript, 'wine ./demo.exe');
fs.writeFileSync(games[0].executable, 'fixture');
fs.mkdirSync(root + '/covers');
const pixel = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
fs.writeFileSync(root + '/covers/g1.logo.png', Buffer.from(pixel, 'base64'));
fs.writeFileSync(root + '/covers/g2.poster.png', Buffer.from(pixel, 'base64'));
fs.writeFileSync(root + '/library.json', JSON.stringify({ version: 1, games }));
fs.writeFileSync(
  root + '/integrations.json',
  JSON.stringify({ images: true, cache: true, news: false, hltb: false, metadata: false })
);
fs.writeFileSync(root + '/updates-disabled', '');
global.fetch = async () => {
  throw Error('offline');
};
const images = [],
  calls = {};
const handle = ipcMain.handle.bind(ipcMain);
ipcMain.handle = (name, fn) =>
  handle(name, async (event, ...args) => {
    calls[name] = (calls[name] || 0) + 1;
    if (name === 'image-cache:steam') {
      images.push(args);
      await delay(35);
      return 'data:image/png;base64,' + pixel;
    }
    if (name === 'steam-library:list')
      return args[0] === 1
        ? null
        : {
            revision: 1,
            account: { status: 'local', remembered: false, configured: false },
            offline: [],
            failed: 0,
            games: [{ name: 'Remote', appId: 5001, state: 'available' }],
          };
    if (name === 'steam-library:cover') return null;
    if (name === 'stream:receivers') return { name: '', status: 'unavailable', devices: null };
    if (name === 'retroid:status') return { usb: null, wifi: null, paired: false, issue: null };
    return fn(event, ...args);
  });
app.once('browser-window-created', (_, win) =>
  win.webContents.once('did-finish-load', async () => {
    const run = (s) => win.webContents.executeJavaScript(s, true);
    const wait = async (fn) => {
      for (let i = 0; i < 120; i++) {
        if (await fn()) return;
        await delay(40);
      }
      throw Error('Timeout ' + fn);
    };
    const el = (s) => 'document.querySelector(' + JSON.stringify(s) + ')';
    const click = async (s) => {
      await wait(() => run('!!' + el(s)));
      await run(el(s) + '.click()');
    };
    const query = (value) =>
      run(
        '(()=>{const x=document.querySelector(".catalog-search input");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(x,' +
          JSON.stringify(value) +
          ');x.dispatchEvent(new Event("input",{bubbles:true}))})()'
      );
    const first = '.grid [data-art=g0]';
    const overlay = el(first) + '?.querySelector(".game-cover-overlay")?.textContent';
    const focus = () => run(el(first) + '.focus()');
    const key = (keyCode) => {
      win.webContents.sendInputEvent({ type: 'keyDown', keyCode });
      win.webContents.sendInputEvent({ type: 'keyUp', keyCode });
    };
    const focused = (selector) =>
      wait(() => run('document.activeElement.matches(' + JSON.stringify(selector) + ')'));
    const filters = async () => {
      await click('.filter-trigger');
      await wait(() => run(el('.filters-drawer .primary') + '?.textContent.includes("81")'));
      await click('.filters-drawer header button');
      await wait(() => run('!' + el('.filters-drawer')));
    };
    const polls = ['retroid:status', 'stream:receivers', 'steam-library:list'];
    const counts = () => polls.map((k) => calls[k]);
    try {
      win.setContentSize(1280, 720);
      win.webContents.sendInputEvent({ type: 'mouseMove', x: 12, y: 12 });
      await wait(() => run(el('.catalog-grid') + '?.dataset.total==="81"'));
      for (const s of ['.catalog-grid', '.game-list'])
        assert.ok(await run('Number(' + el(s) + '.dataset.rendered)<81'));
      await query('Local');
      await wait(() => run(el('.catalog-grid') + '?.dataset.rendered==="80"'));
      assert.equal(await run(el('.nav-all .source-count') + '.textContent'), '80 / 81');
      assert.equal(await run(el('.library-counts') + '.textContent'), 'Wszystkie 81·Zainstalowane 80');
      await query('no-result');
      await wait(() => run('!' + el(first)));
      await query('');
      await wait(() => run(el('.catalog-grid') + '?.dataset.total==="81"'));
      await wait(() => images.some(([, kind]) => kind === 'portrait'));
      await wait(() => run(el('.grid [data-art=g1] img.local-logo') + '?.naturalWidth===1'));
      await wait(() => run(el('.grid [data-art=g2] img') + '?.naturalWidth===1'));
      assert.ok(!images.some(([url]) => /\/(header|portrait)\/1$|\/portrait\/2$/.test(url)));
      await focus();
      await wait(() => run(overlay + '?.includes("Nie wykryto")'));
      assert.ok(await run(overlay + '.includes("Wine")'));
      const checked = calls['library:catalog-facts'];
      await filters();
      await filters();
      await focus();
      assert.equal(calls['library:catalog-facts'], checked);
      assert.equal(images.filter(([, k]) => k === 'hero').length, 0);
      await click(first);
      await wait(() => run(el('.hero') + '?.style.backgroundImage.includes("data:image")'));
      assert.deepEqual(
        images.filter(([, k]) => k === 'hero'),
        [['https://example.invalid/hero/0', 'hero']]
      );
      fs.writeFileSync(root + '/dxgi.dll', 'test');
      fs.writeFileSync(root + '/ReShade.ini', 'ReShade');
      await click('.topbar button');
      await wait(() => run('!!' + el(first)));
      await focus();
      await wait(() => run(overlay + '?.includes("Pliki wykryte")'));
      win.hide();
      await delay(300);
      const idle = counts();
      win.webContents.send('steam-library:changed');
      await delay(15500);
      assert.deepEqual(counts(), idle);
      win.show();
      win.focus();
      await wait(() => counts().every((n, i) => n > idle[i]));
      await delay(450);
      assert.deepEqual(
        counts(),
        idle.map((n) => n + 1)
      );
      await focus();
      key('End');
      await focused('.grid [data-steam="5001"]');
      key('Home');
      await focused(first);
      key('Right');
      await focused('.grid [data-art=g1]');
      key('Left');
      await focused(first);
      const point = await run(
        '(() => {const r=document.querySelector(".grid [data-art=g2] .poster").getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)}})()'
      );
      const preview = (id) =>
        wait(() =>
          run(
            'document.querySelectorAll(".grid .game-hover-target.is-active").length===1 && ' +
              'document.querySelector(".grid .game-hover-target.is-active .card")?.dataset.art===' +
              JSON.stringify(id)
          )
        );
      win.webContents.sendInputEvent({ type: 'mouseMove', ...point });
      await preview('g2');
      key('Right');
      await focused('.grid [data-art=g1]');
      await preview('g1');
      await click('[aria-label="Lista"]');
      await run(el('.catalog-list .line-info') + '.focus()');
      key('End');
      await focused('.catalog-line[data-steam="5001"] .line-info');
      key('Home');
      await focused('.catalog-line[data-art=g0] .line-info');
      await run(el('.game-row[data-art=g0]') + '.focus()');
      key('End');
      await focused('.game-row[data-steam="5001"]');
      key('Home');
      await focused('.game-row[data-art=g0]');
      await run(el('.catalog-search input') + '.focus()');
      key('Down');
      await focused('.catalog-line[data-art=g0] .line-info');
      await click('[aria-label="Siatka"]');
      await wait(() => run('!!' + el(first)));
      await focus();
      key('End');
      await focused('.grid [data-steam="5001"]');
      // A smaller window wraps the last games onto different rows. A raw
      // scroll offset would return the keyboard user to a different game.
      key('Left');
      const nearEnd = '.grid [data-art=g79]';
      await focused(nearEnd);
      await click(nearEnd);
      await wait(() => run('!!' + el('.hero h1')));
      win.setContentSize(830, 620);
      await wait(() => run('innerWidth === 830 && innerHeight === 620'));
      await click('.topbar button');
      await focused(nearEnd);
      await wait(() =>
        run(`(() => {
          const bounds = document.querySelector('.content').getBoundingClientRect();
          const card = document.activeElement.closest('.catalog-tile')?.getBoundingClientRect();
          return card && card.top >= bounds.top - 1 && card.bottom <= bounds.bottom + 1;
        })()`)
      );
      console.log(
        'PASS library 80/81, counters, search, keyboard jumps and return after resize, local artwork, shared filter and hover hints, deferred artwork, ReShade changes, native hide and restore'
      );
      app.exit(0);
    } catch (e) {
      console.error(e, calls);
      app.exit(1);
    }
  })
);
require('../electron/main.cjs');
