// Offline Electron test. The login picture is a pattern with no real login URL.
// The native runner is stubbed. Never call Steam, external URLs or real games.
const { app, dialog, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { once } = require('node:events');
const assert = require('node:assert/strict');
const home = app.getPath('userData');
assert.match(home, /^\/tmp\/wgm-steam-native-[A-Za-z0-9]+$/);
assert.equal(home, app.getPath('home'));
const root = path.join(home, 'Games');
const drive = path.join(home, 'SSD');
fs.mkdirSync(drive);
fs.writeFileSync(
  path.join(home, 'integrations.json'),
  JSON.stringify({
    metadata: true,
    images: false,
    news: false,
    hltb: false,
    cache: false,
  })
);
fs.writeFileSync(path.join(home, 'updates-disabled'), '');
const calls = [];
const lookups = [];
global.fetch = async (url) => {
  if (url === 'https://api.steamcmd.net/v1/info/263') {
    lookups.push(url);
    return Response.json({
      data: {
        263: {
          appid: 263,
          common: { oslist: 'windows' },
          depots: {
            1: {
              manifests: {
                public: { size: 2 ** 44, download: 30 * 1024 ** 2 },
              },
            },
          },
        },
      },
    });
  }
  calls.push('fetch');
  throw Error('Network disabled');
};
shell.openExternal = async () => {
  calls.push('uri');
};
shell.trashItem = async (folder) => {
  assert.equal(folder, path.join(drive, 'WineRift Steam', '262'));
  fs.renameSync(folder, path.join(home, 'trash'));
};
dialog.showOpenDialog = async () => ({ filePaths: [drive] });
dialog.showMessageBox = async () => ({ response: 0 });
const appId = 262;
const sample = { appId, name: 'Night Train', playtimeSeconds: 120 };
const fakeQR = Array.from({ length: 37 }, (_, y) =>
  Array.from({ length: 37 }, (_, x) =>
    y > 3 && x > 3 && y < 33 && x < 33 && (x * y + 5 * y + 3 * x) % 13 < 6 ? '1' : '0'
  ).join('')
);
let authorized = false,
  complete = false;
let update;
const example = {
  phase: 'downloading',
  percent: 37.26,
  part: 2,
  count: 3,
  depot: 215,
  total: 295208225,
  received: 109994585,
  speed: 7850000,
  eta: 24,
};
// Simulate two editions with distinct installation and transfer sizes.
require('../electron/steam-appinfo.cjs').readProducts = async (_clients, ids, consume) => {
  if (!ids.includes(appId)) return;
  const edition = (oslist, size, download) => ({
    config: { oslist },
    manifests: { public: { size, download } },
  });
  consume(appId, {
    common: { oslist: 'windows,linux' },
    depots: {
      123: edition('windows', 800 * 1024 * 1024, 540 * 1024 * 1024),
      124: edition('linux', example.total, 199 * 1024 * 1024),
    },
  });
};
const { user, fakeKeyring, writeProfile } = require('../tests/steam-login-fixture.cjs');
const loginModule = require('../electron/steam-download-login.cjs');
const realLogin = loginModule.downloadLogin;
loginModule.downloadLogin = (options) => realLogin({ ...options, runtime: async () => home });
const signIns = [];
const bridge = require('../electron/steam-ipc.cjs');
const real = bridge.registerSteam;
bridge.registerSteam = (options) =>
  real({
    ...options,
    safeStorage: fakeKeyring(),
    resolveHandler: () => false,
    account: {
      initialize: async () => {},
      cancel() {},
      snapshot: () => ({
        account: { configured: true, id: 'tester', status: 'public', syncedAt: Date.now() },
        owned: [sample, { appId: 263, name: 'Distant Train', playtimeSeconds: 0 }],
      }),
    },
    launchOptions: {
      discover: async () => [{ kind: 'proton', path: path.join(home, 'proton'), label: 'Test Proton' }],
      run: async (command) => calls.push(command),
    },
    sessionOptions: { find: async () => null, timeout: 5, interval: 30 },
    nativeOptions: {
      defaultRoot: () => root,
      find: async () => null,
      download: async ({ target, platform, report, signal, login, remember }) => {
        assert.equal(target, path.join(drive, 'WineRift Steam', '262', 'game'));
        assert.equal(platform, 'linux');
        const session = login.begin(remember);
        const temp = fs.mkdtempSync(path.join(home, 'mock-'));
        try {
          if (session?.hasSaved) {
            assert.equal(await session.restore(temp), user);
            signIns.push('stored');
          } else {
            signIns.push(session ? 'save' : 'once');
            report({ phase: 'qr', rows: fakeQR });
            while (!authorized) await delay(20, undefined, { signal });
            if (session) {
              await writeProfile(temp);
              assert.ok(await session.rememberProfile(temp));
            }
          }
        } finally {
          fs.rmSync(temp, { recursive: true, force: true });
        }
        fs.writeFileSync(path.join(target, 'readme.txt'), 'tiny');
        update = report;
        report(example);
        while (!complete) await delay(20, undefined, { signal });
        fs.copyFileSync('/usr/bin/true', path.join(target, 'NightTrain'));
      },
    },
  });
app.once('browser-window-created', (_, win) => {
  const run = (code) => win.webContents.executeJavaScript(code, true);
  const el = (selector) => 'document.querySelector(' + JSON.stringify(selector) + ')';
  async function wait(condition) {
    for (let i = 0; i < 120; i++) {
      if (await (typeof condition === 'function' ? condition() : run('!!(' + condition + ')'))) return;
      await delay(50);
    }
    throw Error('Timeout ' + String(condition));
  }
  async function click(selector) {
    await wait(el(selector) + ' && !' + el(selector) + '.matches(":disabled")');
    await run(el(selector) + '.click()');
    await delay(55);
  }
  async function snapshot(name, width = 1280, height = 780) {
    win.setSize(width, height);
    await delay(150);
    const overflow = await run(
      'Array.from(document.querySelectorAll(".native-install,.native-install *")).filter(e=>e.clientWidth && e.scrollWidth>e.clientWidth+1 && !e.matches("strong, h2")).map(e=>[e.tagName,String(e.className),e.scrollWidth-e.clientWidth])'
    );
    assert.deepEqual(overflow, []);
    if (process.env.WR_CAPTURE)
      fs.writeFileSync(path.join(process.env.WR_CAPTURE, name + '.png'), (await win.capturePage()).toPNG());
  }
  const card = '.catalog-grid .card[data-steam="262"]';
  const primary = '.steam-stripe .play';
  const confirm = '.native-start';
  const cancel = '.native-install .cat-button.danger';
  const qr = '.native-install .native-qr';
  const remember = '.download-login input';
  const forget = '.download-login .cat-button';
  win.webContents.once('did-finish-load', async () => {
    try {
      win.setSize(1280, 780);
      await click('[data-page="steam"]');
      await click('[data-quick="all"]');
      await wait(el(card + ' .steam-size') + '?.innerText.includes("282–800 MiB")');
      assert.match(await run(el(card + ' .steam-size') + '.title'), /Linux.*281,53 MiB/);
      await click('.catalog-tile:has(.card[data-steam="263"]) .card-primary');
      const lookup = '.native-size-missing .steam-size-lookup button';
      await wait(el(lookup));
      await snapshot('estimate-no-data');
      assert.deepEqual(lookups, []);
      await click(lookup);
      await wait(el('.steam-size-warning'));
      assert.match(await run(el('.steam-size-numbers') + '.innerText'), /30,00 MiB/);
      assert.deepEqual(lookups, ['https://api.steamcmd.net/v1/info/263']);
      await snapshot('estimate-low-space', 640, 500);
      await click('.native-install .cat-icon');
      win.setSize(1280, 780);
      await click(card);
      assert.equal(await run('!!' + el('.steam-downloads')), false);
      await wait(el('.steam-size-comparison [data-version="linux"]') + '?.innerText.includes("199,00 MiB")');
      assert.match(
        await run(el('.steam-size-comparison [data-version="windows"]') + '.innerText'),
        /800,00 MiB/
      );
      await click(primary);
      await wait(el('.native-target'));
      await wait(el(remember) + '?.checked');
      assert.equal(await run(el('.native-route input[value=client]') + '.disabled'), true);
      await wait(el('.steam-size-numbers') + '?.innerText.includes("800,00 MiB")');
      assert.match(await run(el('.steam-size-numbers') + '.innerText'), /540,00 MiB/);
      assert.match(await run(el('.steam-size-numbers') + '.innerText'), /Wolne miejsce/);
      await snapshot('install-pl');
      await snapshot('install-small', 640, 500);
      await click('.native-choose');
      await wait(el('.native-target') + '.innerText.includes("SSD")');
      await click('[data-os="linux"]');
      assert.match(await run(el('.steam-size-numbers') + '.innerText'), /281,53 MiB/);
      assert.doesNotMatch(await run(el('.steam-size-numbers') + '.innerText'), /800,00 MiB/);
      await click(confirm);
      await wait(el(qr));
      await snapshot('login-small', 640, 500);
      await snapshot('login-normal');
      await click(cancel);
      await wait(el('.native-routes'));
      assert.equal(await run(el(remember) + '.checked'), true);
      assert.equal(fs.existsSync(path.join(drive, 'WineRift Steam/262')), false);
      await click('[data-os="linux"]');
      await click(confirm);
      await wait(el(qr));
      authorized = true;
      await wait(el('.native-progress-heading strong') + '?.textContent==="37%"');
      const meter = '.native-progress progress';
      assert.equal(await run(el(meter) + '.value'), example.percent);
      assert.match(await run(el('.native-stats') + '.innerText'), /104,9 MiB \/ 281,5 MiB/);
      assert.match(await run(el('.native-stats') + '.innerText'), /7,5 MiB\/s/);
      assert.match(await run(el('.native-stats') + '.innerText'), /24 s/);
      await snapshot('progress');
      await snapshot('progress-small', 640, 500);
      update({ phase: 'preparing' });
      await wait(el(meter) + '?.matches(":indeterminate")');
      await snapshot('preparing');
      update({ phase: 'downloading', part: 2, count: 3, percent: 18.6 });
      await wait(el('.native-progress h3') + '?.textContent.includes("pakietu 2/3")');
      assert.equal(await run(el(meter) + '.value'), 18.6);
      update(example);
      await wait(el(meter) + '?.value===37.26');
      await click('.native-install .cat-icon');
      await wait(el('.native-mini'));
      assert.equal(await run(el('.native-mini progress') + '.value'), example.percent);
      await run(
        el('.native-mini') +
          '.insertAdjacentHTML("afterend", \'<div class="steam-notice test-notice">Test</div>\')'
      );
      assert.ok(
        await run(
          el('.test-notice') +
            '.getBoundingClientRect().bottom < ' +
            el('.native-mini') +
            '.getBoundingClientRect().top'
        )
      );
      await run(el('.test-notice') + '.remove()');
      await snapshot('progress-mini');
      await click('.native-mini');
      await wait(el('.native-progress-heading strong') + '?.textContent==="37%"');
      await click(cancel);
      await wait(el('.native-start') + '?.textContent.includes("Wznów")');
      assert.match(await run(el('.steam-size-numbers') + '.innerText'), /Pełne pobranie/);
      assert.equal(await run('!!' + el('.native-choose')), false);
      await wait(el(forget) + '?.innerText==="Zapomnij logowanie"');
      await snapshot('resume');
      await click(confirm);
      await wait(el('.native-progress-heading strong') + '?.textContent==="37%"');
      assert.deepEqual(signIns, ['save', 'save', 'stored']);
      complete = true;
      await wait(el('.native-done'));
      await click('.native-install footer .primary');
      await wait(el(primary) + '?.textContent==="Graj"');
      assert.equal(await run('!!' + el('.native-install')), false);
      await click(primary);
      await wait(() => calls.length > 0);
      assert.deepEqual(calls, [path.join(drive, 'WineRift Steam/262/game/NightTrain')]);
      await click('.steam-settings');
      assert.equal(await run('!!' + el('.launch-dialog select')), false);
      const withSteam = '.launch-dialog [name=withSteam]';
      await wait(el(withSteam) + ' && !' + el(withSteam) + '.disabled');
      assert.equal(await run(el(withSteam) + '.checked'), false);
      await click(withSteam);
      await snapshot('native-client');
      await click('.launch-dialog footer .primary');
      await wait('!' + el('.launch-dialog'));
      await wait(el('.detail-side') + '?.innerText.includes("Linux + Steam")');
      await click('.steam-settings');
      await wait(el(withSteam) + '?.checked');
      await click('.launch-dialog header .cat-icon');
      await click('.steam-stripe .remove-game');
      await wait(el(primary) + '?.innerText==="Zainstaluj"');
      await click('.settings-nav');
      await wait(el('.download-login-settings button') + '?.innerText==="Zapomnij logowanie"');
      win.setSize(740, 780);
      await run(el('.download-login-settings') + '.scrollIntoView({block:"center",behavior:"instant"})');
      await snapshot('login-settings', 740, 780);
      await run(
        'localStorage.setItem("wine-library-language","en");localStorage.setItem("wine-library-theme","light")'
      );
      const reload = once(win.webContents, 'did-finish-load');
      win.reload();
      await reload;
      await click('[data-page="steam"]');
      await click('[data-quick="all"]');
      await click(card);
      await click(primary);
      await wait(el('.native-target'));
      assert.equal(await run(el(confirm) + '.innerText'), 'Install');
      assert.match(await run(el('.steam-size-numbers') + '.innerText'), /800.00 MiB/);
      await snapshot('native-light');
      await wait(el(forget) + '?.innerText==="Forget sign-in"');
      await click(forget);
      await wait(el(remember));
      assert.equal(await run(el(remember) + '.checked'), false);
      assert.equal(fs.existsSync(path.join(home, 'steam-download-session.bin')), false);
      await click('[data-os="linux"]');
      await click('.native-choose');
      authorized = false;
      await click(confirm);
      await wait(el(qr));
      await snapshot('login-light');
      complete = false;
      authorized = true;
      await wait(el('.native-progress-heading strong') + '?.textContent==="37%"');
      assert.match(await run(el('.native-stats') + '.innerText'), /Write speed/);
      await snapshot('progress-light');
      await click(cancel);
      await wait(el('.native-start') + '?.textContent.includes("Resume")');
      assert.deepEqual(signIns, ['save', 'save', 'stored', 'once']);
      assert.equal(fs.existsSync(path.join(home, 'steam-download-session.bin')), false);
      assert.deepEqual(calls, [path.join(drive, 'WineRift Steam/262/game/NightTrain')]);
      console.log(
        'PASS Steam Native: folder, QR, cancel, encrypted resume, forget, one-time login, background Steam, direct play and trash, PL/EN, light/dark'
      );
      app.exit(0);
    } catch (e) {
      console.error(e);
      console.error(
        await run('(document.querySelector("dialog[open]")||document.body).innerText.slice(-680)')
      );
      app.exit(1);
    }
  });
});
require('../electron/main.cjs');
