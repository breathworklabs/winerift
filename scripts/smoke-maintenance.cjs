// Use Xvfb and a fresh temporary --user-data-dir=/tmp/wgm-maint-XXXXXX.
const { app, ipcMain, dialog, BrowserWindow } = require('electron');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const temporary = app.getPath('userData');
assert.match(temporary, /^\/tmp\/wgm-maint-[a-zA-Z0-9]+$/);
const dir = temporary + '/profile';
fs.mkdirSync(dir);
app.setPath('userData', dir);
const games = Array.from({ length: 600 }, (_, i) => ({
  id: 'g' + i,
  name: 'Game ' + i,
  installedVersion: '1',
  hltb: {},
}));
games[599].name = 'Long title ' + 'A'.repeat(250);
games[599].winePrefix = temporary + '/offline-drive';
let opened;
require('electron').shell.openPath = async (dir) => {
  opened = dir;
  return '';
};
const file = dir + '/library.json';
const prefix = temporary + '/test-prefix';
fs.mkdirSync(prefix);
games[0].winePrefix = prefix;
games[0].installDir = temporary + '/installation';
fs.mkdirSync(games[0].installDir);
fs.writeFileSync(games[0].installDir + '/demo.exe', Buffer.alloc(65536, 42));
fs.writeFileSync(prefix + '/data', Buffer.alloc(16384, 42));
games[1].winePrefix = temporary + '/standalone-prefix';
fs.mkdirSync(games[1].winePrefix);
fs.writeFileSync(games[1].winePrefix + '/data', Buffer.alloc(8192, 42));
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
fs.mkdirSync(dir + '/Desktop');
app.setPath('desktop', dir + '/Desktop');
let updates = 0;
let releaseUrl;
require('electron').shell.openExternal = async (url) => {
  releaseUrl = url;
};
global.fetch = async (url) => {
  if (String(url).startsWith('https://api.github.com/repos/breathworklabs/winerift/releases?')) {
    updates++;
    return { ok: true, json: async () => [{ tag_name: 'v9.0.0', assets: [{ name: 'test.deb' }] }] };
  }
  throw Error('offline');
};
let promptCount = 0;
dialog.showMessageBoxSync = () => promptCount++;
let preview = '';
dialog.showMessageBox = async (options) => {
  preview = options.detail;
  const [win] = BrowserWindow.getAllWindows();
  win.close();
  assert.equal(promptCount, 1);
  assert.ok(!win.isDestroyed());
  promptCount = 0;
  return { response: 0 };
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
app.once('browser-window-created', (_, win) =>
  win.webContents.once('did-finish-load', async () => {
    win.webContents.setBackgroundThrottling(false);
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
    const scrollToLast = async () => {
      await wait(() => run('document.querySelector(".catalog-grid")?.dataset.total === "600"'));
      await run(
        'for (const el of document.querySelectorAll(".content, .game-list")) el.scrollTo(0,el.scrollHeight)'
      );
      await wait(() =>
        run(
          '!!document.querySelector(".grid [data-art=g599]") && !!document.querySelector(".game-list [data-art=g599]")'
        )
      );
    };
    try {
      await wait(() => requested.size > 0);
      await wait(() => run('!!document.querySelector(".toast-stack .update-toast")'));
      assert.equal(updates, 1);
      assert.equal(await run('document.querySelector(".update-toast").innerText.includes("v9.0.0")'), true);
      assert.equal(
        await run(
          'Math.round(innerWidth-document.querySelector(".update-toast").getBoundingClientRect().right)'
        ),
        20
      );
      await click('.update-toast .status-toast-close');
      await wait(() => run('!document.querySelector(".update-toast")'));
      assert.equal(releaseUrl, undefined);
      await sleep(400);
      assert.ok(requested.size < 100 && !requested.has('g599'));
      for (const selector of ['.catalog-grid', '.game-list']) {
        const { total, rendered } = await run('({...document.querySelector("' + selector + '").dataset})');
        assert.equal(Number(total), 600);
        assert.ok(Number(rendered) > 0 && Number(rendered) < 100);
      }
      await run(
        'document.querySelector(".grid .card").dispatchEvent(new MouseEvent("contextmenu",{bubbles:true}))'
      );
      await click('.game-context [data-action="prefixDir"]');
      await wait(() => opened === prefix);
      await run(
        'document.querySelector(".grid .card").dispatchEvent(new MouseEvent("contextmenu",{bubbles:true}))'
      );
      await click('.game-context [data-action="desktop"]');
      await wait(() => fs.readdirSync(dir + '/Desktop').length === 1);
      const launcher = dir + '/Desktop/' + fs.readdirSync(dir + '/Desktop')[0];
      await wait(() => fs.readFileSync(launcher, 'utf8').includes('--winerift-game='));
      require('node:child_process').execFileSync('desktop-file-validate', [launcher]);
      await wait(() => run('!document.querySelector(".game-context")'));
      await scrollToLast();
      await wait(() => requested.has('g599'));
      await run('gameManager.getLibrary().then(l=>gameManager.saveLibrary({...l,games:l.games.slice(0,2)}))');
      await click('.settings-nav');
      const tray = 'document.querySelector(".system-tools input")';
      await wait(() => run('!!' + tray));
      const trayStyle = async (checked) => {
        await wait(async () => {
          const point = await run(`(() => {
        const input = ${tray};
        input.scrollIntoView({block:'center',behavior:'instant'});
        const rect = input.getBoundingClientRect();
        return {x:Math.round(rect.x+rect.width/2),y:Math.round(rect.y+rect.height/2)};
      })()`);
          win.webContents.sendInputEvent({ type: 'mouseMove', ...point });
          return run(`${tray}.matches(':enabled:hover') && ${tray}.checked === ${checked}`);
        });
        return run(`(async () => {
          const input = ${tray};
          for(const animation of input.getAnimations({subtree:true}))animation.finish();
          return {fill:getComputedStyle(input).backgroundColor,mark:getComputedStyle(input,'::before').transform};
        })()`);
      };
      const off = await trayStyle(false);
      await click('.system-tools input');
      await wait(() => fs.existsSync(dir + '/tray-enabled'));
      const on = await trayStyle(true);
      assert.notEqual(on.fill, off.fill, 'Hover must not hide the selected checkbox background');
      assert.notEqual(on.mark, off.mark);
      await click('.system-tools input:enabled');
      await wait(() => !fs.existsSync(dir + '/tray-enabled'));
      assert.deepEqual(await trayStyle(false), off);
      await click('.automatic-updates:enabled:checked');
      await wait(() => fs.existsSync(dir + '/updates-disabled'));
      await wait(() => run('!!document.querySelector(".automatic-updates:enabled:not(:checked)")'));
      assert.equal(updates, 1);
      await click('.system-tools .tools-buttons button:nth-child(2):enabled');
      await click('.update-toast .update-link');
      await wait(() => !!releaseUrl);
      assert.equal(releaseUrl, 'https://github.com/breathworklabs/winerift/releases/tag/v9.0.0');
      await wait(() => run('!document.querySelector(".update-toast")'));
      assert.equal(updates, 2);
      await click('.system-tools .tools-buttons button:first-child:enabled');
      await wait(() => run('document.querySelectorAll(".system-tools dt").length>=8'));
      await wait(() =>
        run(
          'document.querySelector(".system-tools p").textContent.includes("' +
            (require('../package.json').version.endsWith('-dev')
              ? 'v' + require('../package.json').version
              : require('../package.json').previewVersion) +
            '")'
        )
      );
      await run(
        "(()=>{const el=document.querySelector('#app-theme');el.value='light';el.dispatchEvent(new Event('change',{bubbles:true}));})()"
      );
      await wait(() => run("document.documentElement.dataset.theme==='light'"));
      win.setSize(800, 600);
      await wait(() => run('innerWidth<=800 && innerHeight<=600'));
      await wait(() => run('document.querySelectorAll(".disk-games .storage-row").length===2'));
      assert.ok(!fs.existsSync(dir + '/disk-usage'));
      await click('.disk-summary button');
      await wait(() =>
        run(
          'document.querySelectorAll(".disk-games b").length===2&&[...document.querySelectorAll(".disk-games b")].every(el=>el.innerText!=="—")'
        )
      );
      await click('.storage > button');
      await wait(() => run('!!document.querySelector(".storage-list .storage-row")'));
      assert.equal(await run('document.querySelectorAll(".storage-list button").length'), 0);
      await click('.storage > .storage-row button');
      await wait(() => JSON.parse(fs.readFileSync(file)).games.length === games.length);
      assert.match(preview, /\(598\).*Game 2/);
      await click('.nav-all');
      await scrollToLast();
      await click('.grid .card[data-art=g599]');
      await wait(() => run('!!document.querySelector(".game-toolbar .play:disabled")'));
      assert.ok(await run('document.querySelector(".hero h1").textContent.length>250'));
      assert.ok(
        await run(
          'document.querySelector(".hero h1").getBoundingClientRect().right<=innerWidth && document.querySelector(".hero h1").getBoundingClientRect().top>=0'
        )
      );
      await click('.nav-all');
      await click('#library-sort');
      await click('[data-sort="disk"]');
      await wait(() =>
        run(
          'document.querySelector(".grid .card").dataset.art==="g0" && document.querySelector(".grid .card .sort-detail")?.innerText.includes("KiB")'
        )
      );
      assert.equal(fs.readdirSync(dir + '/disk-usage').length, 2);
      await click('.grid .card[data-art=g1]');
      const showUsage = async () => {
        await wait(() => run('!!document.querySelector(".game-usage")'));
        await wait(() =>
          run(
            '(()=>{const panel=document.querySelector(".game-usage");panel.scrollIntoView({block:"center",behavior:"instant"});return !!panel.querySelector("header strong")})()'
          )
        );
        return run('document.querySelector(".game-usage strong").innerText');
      };
      await showUsage();
      assert.equal(await run('document.querySelector(".game-usage").childElementCount'), 1);
      assert.match(await run('document.querySelector(".game-usage strong").title'), /Prefix · .+ · .+/);
      assert.ok(await run('!!document.querySelector(".game-usage button:enabled")'));
      await click('.nav-all');
      await click('.grid .card[data-art=g0]');
      const first = await showUsage();
      assert.equal(await run('document.querySelectorAll(".game-usage .usage-bar i").length'), 2);
      assert.equal(await run('document.querySelectorAll(".game-usage li").length'), 2);
      assert.ok(await run('!!document.querySelector(".game-usage time")'));
      fs.writeFileSync(prefix + '/data', Buffer.alloc(1048576, 42));
      await click('.nav-all');
      await click('.grid .card[data-art=g0]');
      await require('../electron/game-usage.cjs').markUsageDirty(app, 'g0');
      await click('.nav-all');
      await click('.grid .card[data-art=g0]');
      assert.equal(await showUsage(), first);
      await wait(() => run('!!document.querySelector(".game-usage .usage-stale")'));
      await click('.game-usage button:enabled');
      await wait(async () => (await run('document.querySelector(".game-usage strong").innerText')) !== first);
      assert.ok(await run('!document.querySelector(".game-usage .usage-stale")'));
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
        assert.equal(JSON.parse(fs.readFileSync(dir + '/window-state.json')).width, 800);
        assert.equal(JSON.parse(fs.readFileSync(file)).games[0].name, 'Game 0');
        console.log(
          'PASS light theme, 800x600, 600 games, long title, offline guard, folders, disk summary, sorting, window state, desktop shortcut, tray hover, startup toast, opt-out, manual update, diagnostics, busy window guard, lazy artwork, cached per-game disk usage and refresh, library restore, unsaved edits'
        );
      });
      win.close();
    } catch (e) {
      console.error(e);
      app.exit(1);
    }
  })
);
require('../electron/main.cjs');
