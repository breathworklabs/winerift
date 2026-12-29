// Real Electron, synthetic files and API responses. No network, client or user profile.
const { app, shell } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const dir = app.getPath('userData');
assert.match(dir, /^\/tmp\/wgm-steam-detail-[a-zA-Z0-9]+$/);
assert.equal(dir, app.getPath('home'));
const client = path.join(dir, '.local/share/Steam');
const apps = path.join(client, 'steamapps');
function write(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
}
const names = ['Exact™: Test', 'Multiple', 'No Data', 'Slow', 'Unavailable', 'With Manual'];
function manifest(id, build = 1234) {
  const name = names[id - 101];
  write(
    path.join(apps, 'appmanifest_' + id + '.acf'),
    '"AppState" { "appid" "' +
      id +
      '" "name" "' +
      name +
      '" "installdir" "' +
      name +
      '" "StateFlags" "4" "buildid" "' +
      build +
      '" "LastUpdated" "1600000000" "LastPlayed" "1690000000" "SizeOnDisk" "1048576" }'
  );
}
for (const [i, name] of names.entries()) {
  write(path.join(apps, 'common', name, 'test'), Buffer.alloc(1024 * 1024, 1));
  manifest(i + 101);
}
for (const folder of ['compatdata', 'shadercache', 'workshop/content'])
  write(path.join(apps, folder, '101/test'), Buffer.alloc(16384, 1));
write(
  path.join(client, 'userdata/400/config/localconfig.vdf'),
  '"UserLocalConfigStore" { "Software" { "Valve" { "Steam" { "apps" { "101" { "Playtime" "72" } } } } } }'
);
const data = JSON.stringify({
  version: 1,
  games: [{ id: 'wine', name: 'Test', steam: { name: 'Steam game', appId: 101 } }],
});
write(path.join(dir, 'library.json'), data);
write(path.join(dir, 'updates-disabled'), '');
write(
  path.join(dir, 'integrations.json'),
  JSON.stringify({ metadata: false, images: false, cache: false, news: false, hltb: true })
);
const external = [],
  folders = [],
  queries = [],
  news = [],
  unexpected = [];
let releaseSlow, releaseManual;
shell.openExternal = async (url) => {
  external.push(url);
};
shell.openPath = async (target) => {
  folders.push(target);
  return '';
};
global.fetch = async (url, init) => {
  const target = new URL(url);
  if (target.hostname === 'api.steampowered.com' && target.pathname === '/ISteamNews/GetNewsForApp/v2/') {
    news.push(target.searchParams.get('appid'));
    return Response.json({
      appnews: {
        newsitems: [
          {
            title: 'Update for our test',
            url: 'https://store.steampowered.com/news/app/101',
            date: 1710000000,
            contents: 'Latest note',
          },
        ],
      },
    });
  }
  if (target.hostname !== 'howlongtobeat.com') {
    unexpected.push(target.hostname);
    throw Error('No other services allowed');
  }
  if (target.pathname === '/api/search/site/init') return Response.json({ token: 'mock' });
  assert.equal(target.pathname, '/api/search/site');
  assert.equal(init.method, 'POST');
  const q = JSON.parse(init.body).searchTerms.join(' ');
  queries.push(q);
  assert.ok(!init.body.includes(dir));
  const row = (id, title, hours) => ({
    game_id: id,
    game_name: title,
    comp_main: hours * 3600,
    comp_plus: 72000,
    comp_100: 108000,
    release_world: 2000 + id,
  });
  if (q === 'Unavailable')
    return new Response('<html><title>Client Challenge</title></html>', {
      headers: { 'content-type': 'text/html' },
    });
  if (q === 'Slow')
    await new Promise((resolve) => {
      releaseSlow = resolve;
    });
  if (q === 'With Manual')
    await new Promise((resolve) => {
      releaseManual = resolve;
    });
  const data =
    q === 'Multiple'
      ? [row(3, 'Multiple', 3), row(4, 'Multiple', 4)]
      : q === 'No Data'
        ? []
        : [row(7, q, 10)];
  return Response.json({ data });
};
app.once('browser-window-created', (_, win) => {
  const run = (code) => win.webContents.executeJavaScript(code, true);
  const el = (selector) => 'document.querySelector(' + JSON.stringify(selector) + ')';
  const content = (selector) => run(el(selector) + '.innerText');
  async function wait(condition) {
    for (let i = 0; i < 115; i++) {
      if (await (typeof condition === 'function' ? condition() : run('!!(' + condition + ')'))) return;
      await delay(55);
    }
    throw Error('Timeout ' + String(condition));
  }
  async function click(selector) {
    await wait(el(selector) + ' && !' + el(selector) + '.disabled');
    await run(el(selector) + '.click()');
    await delay(45);
  }
  async function input(selector, value) {
    await run(
      '(()=>{const e=' +
        el(selector) +
        ';Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(e,' +
        JSON.stringify(value) +
        ');e.dispatchEvent(new Event("input",{bubbles:true}));})()'
    );
    await delay(45);
  }
  const entry = (id) => click('.game-row[data-steam="' + id + '"]');
  const saved = (id) => run('JSON.parse(localStorage.getItem("winerift-steam-hltb-v1:' + id + '"))');
  const overview = '#steam-tab-overview';
  const completion = '#steam-tab-completion';
  const updates = '#steam-tab-updates';
  const focus = () => run('window.dispatchEvent(new Event("focus"))');
  async function fit() {
    for (const [w, h] of [
      [640, 480],
      [800, 600],
      [1024, 720],
      [1210, 822],
      [1440, 980],
    ]) {
      win.setSize(w, h);
      await delay(80);
      const overflow = await run(
        'Array.from(document.querySelectorAll(".content,.steam-detail,.steam-detail *")).filter(e=>e.clientWidth && e.scrollWidth>e.clientWidth+2 && !e.matches("input")).map(e=>[String(e.className), e.scrollWidth-e.clientWidth])'
      );
      assert.deepEqual(overflow, [], 'overflow ' + w + ': ' + JSON.stringify(overflow));
    }
  }
  win.webContents.once('did-finish-load', async () => {
    try {
      win.setSize(1440, 980);
      await wait(el('.catalog-grid') + '?.dataset.total==="7"');
      await click('[data-page="steam"]');
      assert.deepEqual(queries, []);
      await entry(101);
      await wait(el('.completion-card strong') + '?.innerText.includes("10 godz.")');
      await wait('document.querySelectorAll(".game-usage li").length === 4');
      assert.equal((await saved(101)).id, '7');
      assert.match(await content('.steam-stripe'), /1 h 12 min/);
      assert.match(await content('.steam-version'), /1234/);
      assert.match(await content('.steam-files'), /1,00 MiB/);
      assert.match(await content('.game-usage'), /Warsztat Steam/);
      await fit();
      await click('.steam-files');
      assert.deepEqual(folders, [path.join(apps, 'common', names[0])]);
      const size = await content('.game-usage strong');
      write(path.join(apps, 'common', names[0], 'added'), Buffer.alloc(2 * 1024 * 1024, 4));
      await click('.game-usage button');
      await wait(async () => (await content('.game-usage strong')) !== size);
      await click('.completion-card');
      await wait(el('.hltb-match'));
      assert.match(await content('.hltb-times'), /30 godz/);
      await click('.hltb-match button');
      assert.equal(await run('document.activeElement.id'), 'hltb-search-input');
      assert.equal(await run('!!' + el('.hltb-no-results')), false);
      await fit();
      await click('.topbar > button:first-child');
      await wait(el('.completion-card'));
      await click('.topbar > button:nth-child(2)');
      await wait(el('.hltb-match'));
      await click('.breadcrumb-game');
      await wait(el('.steam-version'));
      await click('.steam-version');
      assert.match(await content('.version-grid'), /1234/);
      assert.equal(await run('!!' + el('.version-grid input')), false);
      assert.match(await content('.updates-section'), /wyłączone/);
      assert.deepEqual(news, []);
      manifest(101, 7654321);
      await focus();
      await wait(el('.version-grid') + '.innerText.includes("7654321")');
      await fit();
      assert.deepEqual(queries, ['Exact: Test']);
      await entry(102);
      await click(completion);
      await wait('document.querySelectorAll(".hltb-result").length===2');
      assert.equal(await saved(102), null);
      assert.match(await content('.hltb-results'), /2003[\s\S]*2004/);
      await click('.hltb-result:last-child');
      await wait(el('.hltb-match'));
      assert.equal((await saved(102)).id, '4');
      await entry(103);
      await click(completion);
      await wait(el('.hltb-no-results'));
      await input('#hltb-search-input', 'Alternative');
      await click('.hltb-search-row button');
      await wait(el('.hltb-result'));
      await click('.hltb-result');
      assert.equal((await saved(103)).name, 'Alternative');
      await entry(104);
      await wait(() => !!releaseSlow);
      await entry(101);
      releaseSlow();
      await wait(el('.completion-card strong') + '?.innerText.includes("10 godz.")');
      assert.equal(await saved(104), null);
      await entry(105);
      await click(completion);
      await wait(el('.hltb-section [role="alert"]'));
      assert.match(await content('.hltb-section'), /przeglądarce/);
      assert.doesNotMatch(await content('.hltb-section'), /Unexpected token|Client Challenge|Error invoking/);
      await click('.hltb-footer button');
      assert.deepEqual(external, ['https://howlongtobeat.com/?q=Unavailable']);
      await click('.manual-times summary');
      await click('.manual-times button');
      await wait(el('.manual-times [role="alert"]'));
      await input('[name="mainStoryHours"]', '12,5');
      await input('[name="completionistHours"]', '20');
      await click('.manual-times button');
      await wait(el('.hltb-times .hltb-time-card'));
      assert.equal((await saved(105)).mainStoryHours, 12.5);
      assert.equal((await saved(105)).id, 'manual');
      assert.equal(await run('!!' + el('.hltb-section [role="alert"]')), false);
      await click(overview);
      assert.match(await content('.completion-card'), /12[,.]5/);
      await entry(106);
      await wait(() => !!releaseManual);
      await click(completion);
      await click('.manual-times summary');
      await input('[name="mainExtraHours"]', '15');
      await click('.manual-times button');
      releaseManual();
      await delay(180);
      assert.equal((await saved(106)).id, 'manual');
      await click(overview);
      assert.match(await content('.completion-card'), /15 godz/);
      const expected = [
        'Exact: Test',
        'Multiple',
        'No Data',
        'Alternative',
        'Slow',
        'Unavailable',
        'With Manual',
      ];
      assert.deepEqual(queries, expected);
      await run(
        "localStorage.setItem('wine-library-language','en');localStorage.setItem('wine-library-theme','light');"
      );
      const loaded = once(win.webContents, 'did-finish-load');
      win.reload();
      await loaded;
      await entry(102);
      await wait(el('.completion-card strong') + '?.innerText.includes("4 hrs")');
      await entry(105);
      assert.match(await content('.completion-card'), /12.5 hrs/);
      await entry(101);
      assert.match(await content('.steam-detail'), /Steam library/i);
      await run(el('.game-usage') + '.scrollIntoView()');
      await wait(el('.game-usage') + '.innerText.includes("Shader cache")');
      await click('.settings-nav');
      await click('.integration-options label:nth-child(3) input');
      await click('.integration-options label:nth-child(4) input');
      await click('.integration-options label:nth-child(5) input');
      await click('.privacy-actions .updates-button');
      await wait('window.gameManager.privacy.get().then(p=>p.news && !p.hltb && p.cache)');
      await entry(104);
      await click(completion);
      assert.equal(await run('!!' + el('#hltb-search-input')), false);
      assert.match(await content('.hltb-section'), /Settings/);
      await entry(101);
      await click(completion);
      assert.match(await content('.hltb-times'), /10 hrs/);
      await click(updates);
      await wait(el('.update-entry'));
      assert.match(await content('.update-entry'), /Latest note/);
      assert.deepEqual(news, ['101']);
      await click(overview);
      await click(updates);
      await wait(el('.update-entry'));
      assert.deepEqual(news, ['101']);
      await click('.updates-feed-head .updates-button');
      await wait(() => news.length === 2);
      assert.deepEqual(news, ['101', '101']);
      assert.deepEqual(queries, expected);
      assert.deepEqual(unexpected, []);
      assert.equal(fs.readFileSync(path.join(dir, 'library.json'), 'utf8'), data);
      assert.equal(await run('document.querySelector(".global-error")?.innerText||""'), '');
      console.log(
        'PASS Steam detail, playtime, automatic and manual HLTB, choices, races, reload, privacy, disk refresh, version, news, tabs, history, PL/EN, 640-1440'
      );
      app.exit(0);
    } catch (e) {
      console.error(e, { queries, news });
      console.error(await run('document.body.innerText.slice(-1250)'));
      app.exit(1);
    }
  });
});
require('../electron/main.cjs');
