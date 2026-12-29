// Run only in Xvfb with a fresh --user-data-dir=/tmp/wgm-privacy-XXXXXX.
const { app } = require('electron');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const dir = app.getPath('userData');
assert.match(dir, /^\/tmp\/wgm-privacy-[a-zA-Z0-9]+$/);
const games = ['Test', 'Other'].map((name, i) => ({
  id: name,
  name,
  installedVersion: '1.0',
  versionSource: 'manual',
  steam: { appId: i + 1, headerImage: 'https://cdn.akamai.steamstatic.com/header.jpg', name },
}));
fs.writeFileSync(dir + '/library.json', JSON.stringify({ version: 1, games }), { flag: 'wx' });
// A user who opted out of update checks must be able to start fully offline.
fs.writeFileSync(dir + '/updates-disabled', '', { flag: 'wx' });
const calls = [];
global.fetch = async (url) => {
  calls.push(String(url));
  const host = new URL(url).hostname;
  if (host === 'store.steampowered.com') {
    if (new URL(url).pathname === '/api/storesearch/')
      return Response.json({ items: [{ id: 987, name: 'Lookup' }] });
    if (new URL(url).pathname === '/api/appdetails')
      return Response.json({ 987: { success: true, data: { type: 'game', name: 'Lookup' } } });
    throw Error('Unexpected metadata request');
  }
  if (host === 'api.steampowered.com') {
    assert.equal(new URL(url).pathname, '/IStoreBrowseService/GetItems/v1/');
    const id = JSON.parse(new URL(url).searchParams.get('input_json')).ids[0].appid;
    return Response.json({
      response: {
        store_items: [
          {
            assets: {
              asset_url_format: 'steam/apps/' + id + '/${FILENAME}',
              library_capsule: 'portrait.jpg',
            },
          },
        ],
      },
    });
  }
  if (host.endsWith('.steamstatic.com'))
    return new Response(
      require('electron')
        .nativeImage.createFromPath(require('node:path').resolve('public/icon.png'))
        .resize({ width: 24 })
        .toPNG(),
      { headers: { 'content-type': 'image/png' } }
    );
  if (host !== 'howlongtobeat.com') throw Error('Unexpected request');
  return Response.json(
    String(url).includes('/init?')
      ? { token: 'mock' }
      : { data: [{ game_id: 7, game_name: 'Test', comp_main: 3600 }] }
  );
};
app.once('browser-window-created', (_, win) => {
  const run = (code) => win.webContents.executeJavaScript(code);
  const wait = async (code) => {
    for (let i = 0; i < 100; i++) {
      if (await run(code)) return;
      await new Promise((r) => setTimeout(r, 70));
    }
    throw Error('Timeout ' + code);
  };
  const click = async (selector) => {
    const el = 'document.querySelector(' + JSON.stringify(selector) + ')';
    await wait('!!' + el);
    await run(el + '.click()');
  };
  win.webContents.once('did-finish-load', async () => {
    try {
      await wait("document.querySelectorAll('.integration-options input').length===5");
      assert.equal(await run("document.querySelectorAll('.integration-options input:checked').length"), 0);
      await click('.grid .card[data-art=Test]');
      await wait("!!document.querySelector('.game-view')");
      assert.deepEqual(calls, []);
      await click('.integration-options label:nth-child(4) input');
      await click('.privacy-actions .updates-button');
      await wait('window.gameManager.getLibrary().then(l=>l.games.some(g=>g.hltb?.mainStoryHours===1))');
      assert.equal(calls.length, 2);
      await click('.settings-nav');
      await click('.privacy-actions .secondary');
      await wait('window.gameManager.privacy.get().then(p=>p.configured&&!p.hltb)');
      await run("document.querySelector('.game-row[data-art=Other]').click()");
      await wait("!!document.querySelector('.game-view')");
      await new Promise((r) => setTimeout(r, 500));
      assert.equal(calls.length, 2);
      await new Promise((resolve) => {
        win.webContents.once('did-finish-load', resolve);
        win.reload();
      });
      await wait("document.querySelectorAll('.grid .card').length===2");
      assert.equal(await run("!!document.querySelector('.first-choice')"), false);
      await run("document.querySelector('.grid .card[data-art=Other]').click()");
      await wait("!!document.querySelector('.game-view')");
      await new Promise((r) => setTimeout(r, 500));
      assert.equal(calls.length, 2);
      await click('.settings-nav');
      await click('.integration-options label:nth-child(2) input');
      await click('.privacy-actions .updates-button');
      await wait("document.querySelectorAll('.game-row img').length===2");
      await wait('window.gameManager.getLibrary().then(l=>l.games.every(g=>g.steam.portraitImage))');
      await wait("document.querySelector('.integrations').textContent.includes('Grafiki wczytane')");
      assert.ok(
        calls
          .slice(2)
          .every((u) => u.includes('steamstatic.com/') || u.includes('IStoreBrowseService/GetItems'))
      );
      assert.ok(!fs.existsSync(dir + '/image-cache'));
      assert.equal(calls.filter((url) => url.endsWith('/portrait.jpg')).length, 0);
      await click('.nav-all');
      await wait(
        "Array.from(document.querySelectorAll('.poster img')).filter(i=>i.naturalWidth>0).length===2"
      );
      assert.equal(calls.filter((url) => url.endsWith('/portrait.jpg')).length, 2);
      const options = { news: false, images: true, hltb: true, cache: true, metadata: true };
      const setPrefs = async (changes) =>
        run('window.gameManager.privacy.save(' + JSON.stringify({ ...options, ...changes }) + ')');
      await setPrefs({});
      const lookup = (title) =>
        run(
          'Promise.all([gameManager.searchSteamGames(' +
            JSON.stringify(title) +
            '),gameManager.searchHltb(' +
            JSON.stringify(title) +
            '),gameManager.getSteamGame(987),gameManager.getSteamArtwork(987)])'
        );
      const initial = await lookup('Lookup');
      assert.equal(initial[0][0].appId, 987);
      assert.equal(initial[1][0].mainStoryHours, 1);
      assert.equal(initial[2].portraitImage, initial[3].portraitImage);
      const previous = calls.length;
      assert.deepEqual(await lookup('  LOOKUP '), JSON.parse(JSON.stringify(initial)));
      assert.equal(calls.length, previous);
      assert.ok(fs.existsSync(dir + '/metadata-cache'));
      await setPrefs({ images: false });
      assert.equal((await run('gameManager.getSteamGame(987)')).portraitImage, undefined);
      assert.equal(calls.length, previous);
      await setPrefs({ cache: false });
      assert.ok(!fs.existsSync(dir + '/metadata-cache'));
      console.log(
        'PASS offline → HLTB only → offline → reload → covers only → cached search, details, artwork and opt-out'
      );
      app.exit(0);
    } catch (e) {
      console.error(e);
      app.exit(1);
    }
  });
});
require('../electron/main.cjs');
