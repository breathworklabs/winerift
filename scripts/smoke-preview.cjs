// Exercise the actual preview payload in Xvfb without credentials or external browser windows.
const { app, shell } = require('electron');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { setTimeout: delay } = require('node:timers/promises');
const dir = app.getPath('userData');
assert.match(dir, /^\/tmp\/wgm-preview-[a-zA-Z0-9]+$/);
assert.equal(dir, app.getPath('home'));
assert.equal(process.env.WINERIFT_STEAM_SERVICE, undefined);
const root = path.join(dir, 'package/opt/wine-library/resources/app');
fs.writeFileSync(path.join(dir, 'updates-disabled'), '');
const origin = 'https://steam.breathworklabs.com';
const opened = [];
shell.openExternal = async (url) => opened.push(url);
const requests = [];
const ticket = 'a'.repeat(64);
global.fetch = async (url, opts) => {
  requests.push(String(url));
  assert.ok(opts.headers['X-WineRift-Signature']);
  if (url === origin + '/v1/login/start') return Response.json({ ticket });
  if (url === origin + '/v1/login/poll') return Response.json({ id: '76561198000000001', token: 'fixture' });
  if (url === origin + '/v1/games')
    return Response.json({ visibility: 'public', games: [{ appId: 42, name: 'Example' }] });
  throw Error('Unexpected request');
};
const tools = require(path.join(root, 'electron/store-tools.cjs'));
const checked = [];
tools.provider = (_, store) => ({
  restore: async () => {},
  clearCache: async () => {},
  run: async (args) => {
    assert.deepEqual(args, ['--version']);
    checked.push(store);
  },
});
app.once('browser-window-created', (_, win) => {
  const run = (code) => win.webContents.executeJavaScript(code, true);
  async function wait(code) {
    for (let i = 0; i < 100; i++) {
      if (await run(code)) return;
      await delay(100);
    }
    throw Error('Timeout: ' + code);
  }
  win.webContents.once('did-finish-load', async () => {
    try {
      await wait('!!document.querySelector(".settings-nav")');
      const version = require(path.join(root, 'package.json')).previewVersion;
      await wait('document.querySelector(".brand strong small")?.title === ' + JSON.stringify(version));
      assert.equal(
        await run('document.querySelector(".brand strong small").textContent'),
        version.split('-')[1].toUpperCase()
      );
      await run('document.querySelector(".settings-nav").click()');
      await wait('document.querySelectorAll(".settings-view .account-link:enabled").length === 3');
      assert.equal(await run('document.querySelectorAll(".integrations input").length'), 1);
      assert.equal(await run('gameManager.privacy.get().then(p => p.cache)'), false);
      await run('document.querySelector(".integrations input").click()');
      await run('document.querySelector(".integrations .updates-button").click()');
      await wait('gameManager.privacy.get().then(p => p.cache && p.restricted)');
      for (const call of ['searchSteamGames("Example")', 'searchHltb("Example")', 'getSteamNews(42)'])
        await assert.rejects(run('gameManager.' + call), /Integration disabled/);
      assert.deepEqual(requests, []);
      for (const k of ['gog', 'epic']) await run('gameManager.stores.account("' + k + '","open")');
      assert.deepEqual(checked, ['gog', 'epic']);
      assert.deepEqual(
        opened.map((url) => new URL(url).hostname),
        ['auth.gog.com', 'www.epicgames.com']
      );
      const result = await run('gameManager.steamLibrary.account("connect")');
      assert.equal(result.account.id, '76561198000000001');
      assert.equal(result.games.find((game) => game.appId === 42).canNative, undefined);
      assert.equal(opened[2], origin + '/openid/start/' + ticket);
      assert.deepEqual(
        requests,
        ['login/start', 'login/poll', 'games'].map((route) => origin + '/v1/' + route)
      );
      await run('gameManager.steamLibrary.account("disconnect")');
      console.log('PASS preview package: three accounts, signed Steam sync, cache control, blocked lookups');
      app.exit(0);
    } catch (error) {
      console.error(error);
      app.exit(1);
    }
  });
});
require(path.join(root, 'electron/main.cjs'));
