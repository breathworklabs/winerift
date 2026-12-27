// No user profile, credentials, external access, game launches or Steam client required.
const { app, shell, dialog } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { once } = require('node:events');
const dir = app.getPath('userData');
assert.match(dir, /^\/tmp\/wgm-steam-[a-zA-Z0-9]+$/);
assert.equal(dir, app.getPath('home'));
const steam = path.join(dir, '.local/share/Steam');
const apps = path.join(steam, 'steamapps');
const cache = path.join(steam, 'appcache/librarycache');
fs.mkdirSync(cache, { recursive: true });
fs.mkdirSync(path.join(apps, 'common'), { recursive: true });
const manifest = (id, flags, extra = '') => {
  const name = 'Game ' + id;
  if (flags === 4) fs.mkdirSync(path.join(apps, 'common', name), { recursive: true });
  fs.writeFileSync(
    path.join(apps, 'appmanifest_' + id + '.acf'),
    '"AppState" { "appid" "' +
      id +
      '" "name" "' +
      name +
      '" "installdir" "' +
      name +
      '" "StateFlags" "' +
      flags +
      '" "SizeOnDisk" "104857600" ' +
      extra +
      ' }'
  );
};
manifest(11, 4);
for (const id of [11, 12, 13]) {
  const p = path.join(cache, String(id));
  fs.mkdirSync(p);
  for (const kind of ['header', 'library_capsule', 'library_hero'])
    fs.copyFileSync('public/icon.png', path.join(p, kind + '.png'));
}
const games = [{ id: 'one', name: 'Local', steam: { name: 'Game 11', appId: 11 } }];
fs.writeFileSync(path.join(dir, 'library.json'), JSON.stringify({ version: 1, games }), { flag: 'wx' });
fs.writeFileSync(path.join(dir, 'updates-disabled'), '', { flag: 'wx' });
fs.writeFileSync(
  path.join(dir, 'integrations.json'),
  JSON.stringify({ metadata: false, images: false, cache: false, news: false, hltb: false }),
  { flag: 'wx' }
);
const remote = Array.from({ length: 5000 }, (_, i) => ({
  appId: i + 11,
  name: 'Game ' + (i + 11),
  minutes: 2 * i,
  lastPlayed: i,
}));
let privacy = false,
  started = false;
const external = [],
  calls = [];
global.fetch = async (url) => {
  calls.push(String(url));
  throw Error('No network');
};
shell.openExternal = async (url) => {
  external.push(url);
};
dialog.showMessageBox = async () => ({ response: 1 });
const bridge = require('../electron/steam-ipc.cjs');
const real = bridge.registerSteam;
bridge.registerSteam = (options) =>
  real({
    ...options,
    resolveHandler: () => true,
    sessionOptions: { find: async () => null, timeout: 10 },
    playClient: async (_id, uri, open) => {
      await open(uri);
      return 'client';
    },
    account: require('../electron/steam-auth.cjs').accountStore({
      dir,
      address: 'https://example.org',
      policy: options.policy,
      login: async () => {
        started = true;
        return new URLSearchParams({
          'openid.claimed_id': 'https://steamcommunity.com/openid/id/76561198000000001',
        });
      },
      request: async (url) => {
        assert.ok(started);
        if (url.endsWith('/v1/session')) return Response.json({ id: '76561198000000001', token: 'fixture' });
        return Response.json(
          privacy ? { visibility: 'private', games: [] } : { visibility: 'public', games: remote }
        );
      },
    }),
  });
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
app.once('browser-window-created', (_, win) => {
  const run = (code) => win.webContents.executeJavaScript(code, true);
  const el = (selector) => 'document.querySelector(' + JSON.stringify(selector) + ')';
  async function wait(code) {
    for (let i = 0; i < 110; i++) {
      if (await (typeof code === 'function' ? code() : run('!!(' + code + ')'))) return;
      await delay(50);
    }
    throw Error('Timeout ' + String(code));
  }
  async function click(selector) {
    await wait(el(selector) + ' && !' + el(selector) + '.disabled');
    await run(el(selector) + '.click()');
    await delay(40);
  }
  async function input(selector, value) {
    await wait(el(selector));
    await run(
      '(()=>{const e=' +
        el(selector) +
        ';Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(e,' +
        JSON.stringify(value) +
        ');e.dispatchEvent(new Event("input",{bubbles:true}));})()'
    );
    await delay(60);
  }
  async function checkSteamLogo(selector, minimum) {
    const logo = el(selector + ' .steam-logo');
    await wait(logo + '?.naturalWidth>0');
    const [width, height] = await run('[' + logo + '.width,' + logo + '.height]');
    assert.equal(width, height, 'Distorted Steam logo in ' + selector);
    assert.ok(width >= minimum, 'Small Steam logo in ' + selector);
  }
  async function count(n) {
    await wait(el('.catalog-grid,.catalog-list') + '?.dataset.total===' + JSON.stringify(String(n)));
  }
  const steamCard = (id) => '.catalog-grid [data-steam="' + id + '"]';
  const first = '.steam-account-actions button:first-child';
  const available = '[data-quick="available"]';
  const all = '[data-quick="all"]';
  const back = '.topbar button';
  const refresh = '.steam-account-actions button[aria-label="Odśwież bibliotekę"]';
  const focus = () => run('window.dispatchEvent(new Event("focus"))');
  async function checkUpdates() {
    const updateTab = '[data-quick="updates"]';
    const primary = '.steam-stripe .primary';
    const updateButton = '.steam-update-view .catalog-tile .card-primary';
    const trigger = async (flags, fields = '') => {
      manifest(11, flags, fields);
      await focus();
    };
    const scheduled = Math.ceil(Date.now() / 1000) + 86400;
    await trigger(
      6,
      '"ScheduledAutoUpdate" "' + scheduled + '" "BytesToDownload" "4194304" "BytesDownloaded" "0"'
    );
    await wait(el(updateTab + ' span') + '?.innerText==="1"');
    await click(updateTab);
    await count(1);
    await wait(el(updateButton) + '?.innerText==="Aktualizuj w Steam"');
    await wait('getComputedStyle(' + el(updateButton) + ').opacity==="1"');
    assert.match(await run(el('.transfer-summary') + '.title'), /Zaplanowano w Steam.*4,00 MiB/);
    await click('[aria-label="Lista"]');
    await wait(el('.catalog-line .line-time') + '?.innerText==="4,00 MiB"');
    assert.equal(await run(el('.catalog-line .line-size') + '.innerText'), '100,00 MiB');
    await click('[aria-label="Siatka"]');
    await click(updateButton);
    await wait(() => external.length === 1);
    assert.equal(await run(el(updateButton) + '.innerText'), 'Aktualizuj w Steam');
    await click('.library-actions .steam-downloads');
    await click(steamCard(11));
    await wait(el(primary) + '?.innerText==="Aktualizuj w Steam"');
    assert.match(await run(el('.steam-transfer') + '.innerText'), /Zaplanowano w Steam/);
    await click(primary);
    await wait(() => external.length === 3);
    await trigger(262, '"BytesToDownload" "4000" "BytesDownloaded" "1000"');
    await wait(el('.steam-transfer progress') + '?.value===25');
    assert.equal(await run(el(primary) + '.innerText'), 'Pobieranie');
    await click(primary);
    await click(back);
    await count(1);
    await wait(el('.transfer-summary progress') + '?.value===25');
    await trigger(518, '"BytesToDownload" "4000" "BytesDownloaded" "2000"');
    await wait(el('.transfer-summary progress') + '?.value===50');
    assert.match(await run(el('.transfer-summary') + '.title'), /wstrzymane/);
    await trigger(4);
    await count(0);
    await click('.updates-empty button');
    await count(1);
    assert.equal(await run(el('.catalog-tile .card-primary') + '.innerText'), 'Graj');
    assert.deepEqual(external.splice(0), [
      'steam://nav/games/details/11',
      'steam://open/downloads',
      'steam://nav/games/details/11',
      'steam://open/downloads',
    ]);
    assert.equal(started, false);
    console.log(
      'PASS Steam updates: schedule, handoff, queue, progress, pause, complete, no login or game launch'
    );
  }
  win.webContents.once('did-finish-load', async () => {
    try {
      win.setSize(1250, 900);
      await count(2);
      const badgeStyle = async (selector) =>
        run(
          '(()=>{const style=getComputedStyle(' +
            el(selector) +
            ');return [style.width,style.height,style.borderRadius]})()'
        );
      const steamBadge = steamCard(11) + ' .card-platform';
      await checkSteamLogo(steamBadge, 20);
      const tile = await badgeStyle('.card[data-art="one"] .card-platform');
      assert.deepEqual(tile, ['24px', '24px', '6px']);
      assert.deepEqual(await badgeStyle(steamBadge), tile);
      assert.deepEqual(await badgeStyle(steamBadge + ' .steam-logo'), tile);
      assert.match(
        await run('getComputedStyle(' + el(steamBadge + ' .steam-logo') + ').backgroundImage'),
        /linear-gradient/
      );
      assert.equal(started, false);
      await click('[data-page="steam"]');
      await count(1);
      await checkUpdates();
      await click(first);
      await count(5000);
      await wait(el(steamCard(12) + ' .steam-art > img') + '?.naturalWidth>0');
      await checkSteamLogo('.steam-heading', 32);
      await checkSteamLogo('[data-page="steam"]', 18);
      await checkSteamLogo(steamCard(12) + ' .card-platform', 20);
      assert.match(
        await run('getComputedStyle(' + el(steamCard(12) + ' .steam-art') + ').filter'),
        /grayscale/
      );
      assert.equal(await run('getComputedStyle(' + el(steamCard(11) + ' .steam-art') + ').filter'), 'none');
      for (const selector of ['.catalog-grid', '.game-list']) {
        assert.ok(await run('Number(' + el(selector) + '.dataset.rendered)<100'));
      }
      await click(available);
      await count(4999);
      await click(steamCard(12));
      await click('.steam-stripe .primary');
      await wait(() => external[0] === 'steam://install/12');
      assert.equal(await run(el('.steam-stripe .primary') + '.innerText'), 'Zainstaluj');
      manifest(12, 514);
      await focus();
      await wait(el('.steam-stripe .primary') + '.innerText==="Pobieranie"');
      await click('.steam-stripe .primary');
      await wait(() => external[1] === 'steam://open/downloads');
      manifest(12, 4);
      await focus();
      await wait(el('.steam-stripe .primary') + '.innerText==="Graj"');
      await click('.steam-stripe .primary');
      await wait(() => external[2] === 'steam://rungameid/12');
      await click('.steam-stripe button[aria-label="Ulubione"]');
      await click('.steam-stripe .collection-button');
      await input('.collection-name input', 'Na weekend');
      await click('.cat-dialog button[type=submit]');
      await click(back);
      await count(4998);
      await click(all);
      await click('.nav-favorites');
      await count(1);
      assert.ok(await run('!!' + el('.state-installed .card[data-steam="12"]')));
      await click('.collection-row .cat-side-link');
      await count(1);
      await click('[data-page="steam"]');
      await count(5000);
      await click('.filter-trigger');
      await click('.filters-drawer [value=favorite]');
      await click('.filters-drawer [value^="collection-"]');
      await click('.filters-drawer [type=submit]');
      await count(1);
      await click('.filter-chips .reset-tags');
      await count(5000);
      await click('.nav-stats');
      await wait(el('.stats-rank b') + '?.innerText.includes("Game 5010")');
      await click('.stats-rank');
      await wait(el('.steam-detail h1') + '?.innerText==="Game 5010"');
      await click(back);
      await wait(el('.stats-rank'));
      await click(back);
      await count(5000);
      await run('window.dispatchEvent(new KeyboardEvent("keydown",{ctrlKey:true,key:"f"}))');
      assert.equal(await run('document.activeElement.matches(".catalog-search input")'), true);
      await input('.catalog-search input', 'Game 5010');
      await count(1);
      await input('.catalog-search input', '');
      await count(5000);
      for (const [width, height] of [
        [640, 500],
        [800, 600],
        [1280, 800],
        [2560, 1440],
        [1250, 900],
      ]) {
        win.setSize(width, height);
        await delay(155);
        const bounds = await run(
          '[innerWidth,innerHeight,document.body.scrollWidth,document.querySelector(".content").clientWidth,document.querySelector(".content").scrollWidth]'
        );
        assert.ok(bounds[2] <= bounds[0] && bounds[4] <= bounds[3] + 1, 'overflow ' + bounds);
      }
      for (const layout of ['grid', 'list']) {
        if (layout === 'list') await click('[aria-label="Lista"]');
        await run(
          'for(const e of document.querySelectorAll(".content,.game-list"))e.scrollTo(0,e.scrollHeight);'
        );
        const last = layout === 'grid' ? steamCard(5010) : '.catalog-line[data-steam="5010"] .line-info';
        await wait(el(last));
        await wait(el('.game-list [data-steam="5010"]'));
        await checkSteamLogo('.game-list [data-steam="5010"] .steam-placeholder', 16);
        await checkSteamLogo(last + ' .steam-placeholder', layout === 'grid' ? 25 : 16);
        await delay(150);
        const scroll = await run(el('.content') + '.scrollTop');
        assert.ok(scroll > 50000);
        await click(last);
        await wait(el('.steam-detail h1') + '?.innerText==="Game 5010"');
        await click(back);
        await wait(el(last));
        await wait('Math.abs(' + el('.content') + '.scrollTop-' + scroll + ')<5');
        await run('document.querySelector(".content").scrollTo(0,0)');
        await delay(130);
      }
      await click('[aria-label="Siatka"]');
      await wait(el(steamCard(12)));
      await run(
        el(steamCard(12)) +
          '.dispatchEvent(new MouseEvent("contextmenu",{bubbles:true,clientX:100,clientY:200}))'
      );
      await click('.game-context .remove-game');
      assert.equal(external.length, 3);
      privacy = true;
      await click(refresh);
      await count(2);
      assert.match(await run(el('.steam-account') + '.innerText'), /Szczegółów gier/);
      await click('.steam-account-actions [aria-label="Rozłącz konto"]');
      await click('.disconnect-confirm button');
      await wait(el(first) + '.innerText.includes("Połącz ze Steam")');
      await click('.nav-all');
      await count(3);
      await run(
        'localStorage.setItem("wine-library-language","en");localStorage.setItem("wine-library-theme","light");'
      );
      const loaded = once(win.webContents, 'did-finish-load');
      win.reload();
      await loaded;
      await count(3);
      assert.equal(await run('document.documentElement.lang'), 'en');
      assert.equal(await run('document.documentElement.dataset.theme'), 'light');
      await click('.collection-row .cat-side-link');
      await count(1);
      assert.ok(await run('!!' + el(steamCard(12) + '.card-favorite')));
      await click('[data-page="steam"]');
      assert.match(await run(el(first) + '.innerText'), /Steam/);
      assert.deepEqual(calls, []);
      assert.deepEqual(external, ['steam://install/12', 'steam://open/downloads', 'steam://rungameid/12']);
      assert.equal(await run('document.querySelector(".global-error")?.innerText||""'), '');
      console.log(
        'PASS Steam 5000, install → downloading → play, multiple sources, private fallback, collections, filters, scroll and history, PL/EN, 640–2560'
      );
      app.exit(0);
    } catch (error) {
      console.error(error);
      console.error(await run('document.body.innerText.slice(0,620)'));
      app.exit(1);
    }
  });
});
require('../electron/main.cjs');
