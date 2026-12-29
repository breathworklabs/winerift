const { app, shell, dialog } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const dir = app.getPath('userData');
assert.match(dir, /^\/tmp\/wgm-stores-[a-zA-Z0-9]+$/);
assert.equal(dir, app.getPath('home'));
const profile = path.join(dir, 'test-profile');
fs.mkdirSync(profile);
app.setPath('userData', profile);
fs.writeFileSync(
  path.join(profile, 'sunshine.json'),
  JSON.stringify({ version: 1, uuid: '08e91e58-644a-48f6-a18a-000000000000', name: 'Fixture', appId: 2 })
);
process.env.WGM_GAMES_ROOT = path.join(dir, 'Games', 'Wine');
fs.writeFileSync(path.join(profile, 'updates-disabled'), '');
fs.writeFileSync(
  path.join(profile, 'integrations.json'),
  JSON.stringify({ metadata: false, images: false, cache: true, news: false, hltb: false })
);
const opened = [];
shell.openExternal = async (url) => opened.push(new URL(url).hostname);
dialog.showMessageBox = async ({ message }) => {
  return { response: message.includes(dir + '/Games/Wine/') ? 0 : 1 };
};
shell.trashItem = async (folder) => {
  assert.ok(folder.startsWith(dir + '/Games/Wine/'));
  assert.equal(path.basename(folder), 'game');
  fs.renameSync(folder, folder + '.fixture-trash');
};
require('../electron/reshade-process-guard.cjs').inspectWineActivity = async () => ({
  active: false,
  uncertain: false,
});
const coverRequests = [];
const inspections = { epic: 0, gog: 0 };
let estimateRequests = 0;
global.fetch = async (url) => {
  if (String(url).startsWith('https://galaxy-library.gog.com/'))
    return Response.json({ items: [{ platform_id: 'gog', external_id: '101' }] });
  if (String(url).startsWith('https://gamesdb.gog.com/'))
    return Response.json({
      title: { '*': 'Orbit GOG' },
      game: { cover: { url_format: 'https://images.gog.com/sample.png' } },
    });
  if (['https://images.gog.com/sample.png', 'https://cdn.epicgames.com/sample.png'].includes(String(url))) {
    coverRequests.push(String(url));
    return new Response(fs.readFileSync('public/icon.png'));
  }
  throw Error('Unexpected URL');
};
const bridge = require('../electron/store-ipc.cjs'),
  register = bridge.registerStores;
require('../electron/wizard-runtime.cjs').discoverRuntimes = async () => [
  { kind: 'proton', label: 'Proton Test', path: '/usr/bin/true' },
];
bridge.registerStores = (opts) =>
  register({
    ...opts,
    ipcMain: {
      handle: (channel, handler) =>
        opts.ipcMain.handle(channel, (...args) => {
          if (channel === 'stores:estimate') estimateRequests++;
          return handler(...args);
        }),
    },
    verifyGameStopped: async () => true,
    provider: (root, k) => {
      const client = {
        config: path.join(root, k, 'config'),
        restore: async () => {},
        clearCache: async () => {},
        forget: async () => {
          client.user = null;
        },
        async run(args, options = {}) {
          if (args.includes('uninstall')) {
            assert.ok(args.includes('--keep-files'));
            fs.unlinkSync(path.join(client.config, 'installed.json'));
            return '';
          }
          if (args[0] === '--version') return 'test';
          if (options.code) {
            client.user = { user_id: '102', displayName: 'Player' };
            return '';
          }
          if (args[0] === 'auth') return JSON.stringify({ user_id: '102', access_token: 'fixture' });
          if (args[0] === 'list')
            return JSON.stringify([
              {
                app_name: 'Orbit',
                app_title: 'Orbit Epic',
                metadata: { keyImages: [{ type: 'Thumbnail', url: 'https://cdn.epicgames.com/sample.png' }] },
                asset_infos: { Windows: { build_version: '1.0' } },
              },
            ]);
          if (args[0] === 'info') inspections[k]++;
          if (args[0] === 'info')
            return JSON.stringify(
              k === 'epic'
                ? { manifest: { disk_size: 3 * 2 ** 30, download_size: 2 ** 30 }, game: { version: '1.0' } }
                : {
                    folder_name: 'Orbit',
                    languages: ['pl', 'en'],
                    buildId: 1,
                    size: {
                      '*': { disk_size: 0, download_size: 0 },
                      pl: { disk_size: 3 * 2 ** 30, download_size: 3 * 2 ** 29 },
                      en: { disk_size: 2 * 2 ** 30, download_size: 2 ** 30 },
                    },
                    dlcs: [{ size: { '*': { disk_size: 2 ** 30, download_size: 2 ** 29 } } }],
                  }
            );
          options.report({ percent: 45, speed: 3, eta: '00:00:01' });
          await delay(320);
          options.signal.throwIfAborted();
          const folder =
            k === 'epic'
              ? path.join(args[args.indexOf('--base-path') + 1], 'game')
              : args[args.indexOf('--path') + 1];
          assert.ok(folder.startsWith(dir + '/Games/Wine/'));
          const binary = Buffer.alloc(128);
          binary.write('MZ');
          binary.writeUInt32LE(64, 60);
          binary.write('PE', 64);
          binary.writeUInt16LE(0x8664, 68);
          binary.writeUInt16LE(0x20b, 88);
          fs.writeFileSync(path.join(folder, 'Orbit.exe'), binary);
          if (k === 'epic') {
            fs.mkdirSync(client.config, { recursive: true });
            fs.writeFileSync(
              path.join(client.config, 'installed.json'),
              JSON.stringify({ Orbit: { install_path: folder, executable: 'Orbit.exe', version: '1.0' } })
            );
          } else
            fs.writeFileSync(
              path.join(folder, 'goggame-101.info'),
              JSON.stringify({ playTasks: [{ path: 'Orbit.exe', isPrimary: true }] })
            );
          return '';
        },
      };
      return client;
    },
  });
app.once('browser-window-created', (_, win) => {
  const run = (code) => win.webContents.executeJavaScript(code, true);
  const el = (selector) => 'document.querySelector(' + JSON.stringify(selector) + ')';
  async function wait(code) {
    for (let i = 0; i < 140; i++) {
      if (await run('!!(' + code + ')')) return;
      await delay(50);
    }
    throw Error('Timeout ' + code);
  }
  async function checkCover(selector, gray) {
    await wait(el(selector));
    const filter = await run('getComputedStyle(' + el(selector) + ').filter');
    if (gray) assert.match(filter, /grayscale\(1\)/, selector);
    else assert.equal(filter, 'none', selector);
  }
  async function click(s) {
    await wait(el(s) + ' && !' + el(s) + '.disabled');
    await run(el(s) + '.click()');
    await delay(80);
  }
  async function checkAccount(k) {
    const panel = '[data-account="' + k + '"]';
    const stamp = panel + ' time.account-sync';
    await wait(el(stamp) + '?.dateTime');
    assert.equal(await run(el(panel) + '.dataset.status'), 'linked');
    assert.equal(await run(el(panel + ' h2') + '.textContent'), 'Player');
    assert.match(await run(el(stamp) + '.title'), /Ostatnia synchronizacja.*\d\d:\d\d:\d\d/);
    assert.doesNotMatch(await run(el(stamp) + '.textContent'), /\d\d:\d\d:\d\d/);
    const previous = await run(el(stamp) + '.dateTime');
    await click(panel + ' .account-refresh');
    await wait(el(stamp) + '?.dateTime > ' + JSON.stringify(previous));
    const original = win.getSize();
    win.setSize(640, 500);
    await delay(160);
    const layout = await run(`(() => {
      const panel = ${el(panel)};
      const buttons = [...panel.querySelectorAll('.account-actions button')];
      return {
        aligned: panel.querySelector('.account-avatar').getBoundingClientRect().left ===
          document.querySelector('.catalog-search').getBoundingClientRect().left,
        overflow: panel.scrollWidth > panel.clientWidth,
        actions: buttons.map(b => [b.getBoundingClientRect().top, b.getAttribute('aria-label'), !!b.querySelector('svg')])
      };
    })()`);
    assert.equal(layout.aligned, true);
    assert.equal(layout.overflow, false);
    assert.deepEqual(layout.actions, [
      [layout.actions[0][0], 'Odśwież bibliotekę', true],
      [layout.actions[0][0], 'Rozłącz konto', true],
    ]);
    await click(panel + ' .account-disconnect');
    await wait(el('.disconnect-confirm'));
    await run(
      'document.activeElement.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}))'
    );
    await wait('!' + el('.disconnect-confirm'));
    assert.equal(await run('document.activeElement.matches(".account-disconnect")'), true);
    assert.equal(await run(el(panel) + '.dataset.status'), 'linked');
    win.setSize(...original);
    await delay(120);
  }
  win.webContents.once('did-finish-load', async () => {
    try {
      for (const k of ['gog', 'epic']) {
        const source = '[data-page="' + k + '"]';
        await click(source);
        await wait(el('.store-account .account-link'));
        assert.equal(
          await run(el('.store-account .account-link') + '.innerText'),
          k === 'gog' ? 'Połącz z GOG' : 'Połącz z Epic Games'
        );
        await click('.store-account .account-connect');
        await wait(el('.store-account input'));
        await run(
          `(()=>{const input=document.querySelector('.store-account input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'fixtureCode');input.dispatchEvent(new Event('input',{bubbles:true}))})()`
        );
        await click('.store-account form button');
        await wait(el('.catalog-grid .store-mark') + '?.textContent==="' + k.toUpperCase() + '"');
        await wait(el('.catalog-grid .store-art img') + '?.naturalWidth>0');
        await checkAccount(k);
        const previous = k === 'gog' ? 0 : 1;
        const counts = async (installed) => {
          await wait(el(source + ' .source-count') + '.textContent==="' + installed + ' / 1"');
          await wait(
            el('.nav-all .source-count') +
              '.textContent==="' +
              (previous + installed) +
              ' / ' +
              (previous + 1) +
              '"'
          );
        };
        await counts(0);
        await wait(el('.catalog-grid .store-size') + '?.textContent.includes("3,00 GiB")');
        const overlay = el('.catalog-grid .store-overlay') + '?.textContent';
        await wait(overlay + '?.includes("3,00 GiB")');
        assert.ok((await run(overlay)).includes((k === 'gog' ? '1,50' : '1,00') + ' GiB'));
        assert.doesNotMatch(await run(overlay), /ReShade|Runtime/);
        const checked = estimateRequests;
        if (process.env.WR_STORE_SCREENSHOT)
          fs.writeFileSync(
            process.env.WR_STORE_SCREENSHOT + '.grid.png',
            (await win.webContents.capturePage()).toPNG()
          );
        await checkCover('.catalog-grid .store-art', true);
        await checkCover('.game-row .store-art.' + k, true);
        await click('[aria-label="Lista"]');
        await checkCover('.catalog-line .store-art', true);
        assert.match(await run(el('.line-size .store-size') + '.textContent'), /3,00 GiB/);
        await click('[aria-label="Siatka"]');
        const loaded = once(win.webContents, 'did-finish-load');
        win.reload();
        await loaded;
        await click(source);
        await wait(el('.catalog-grid .store-size'));
        assert.match(await run(el('.catalog-grid .store-size') + '.textContent'), /3,00 GiB/);
        assert.ok(
          await run(
            el('.catalog-grid .store-size') + '.title.includes("' + (k === 'gog' ? '1,50' : '1,00') + ' GiB")'
          )
        );
        await delay(550);
        assert.equal(estimateRequests, checked, 'warm cards must skip even the estimate IPC after a reload');
        await click('.catalog-grid .card');
        await checkCover('.store-preview .store-art', true);
        await wait(el('.store-confirm') + ' && !' + el('.store-confirm') + '.disabled');
        await wait(el('.install-sizes b') + '?.textContent.includes("3,00 GiB")');
        assert.equal(inspections[k], 1, 'grid, list and installer reuse the same details');
        if (k === 'gog') {
          const dlc = '.store-panel label:last-of-type input[type=checkbox]';
          await click(dlc);
          await wait(el('.install-sizes b') + '?.textContent.includes("4,00 GiB")');
          await click(dlc);
        }
        if (process.env.WR_STORE_SCREENSHOT)
          fs.writeFileSync(process.env.WR_STORE_SCREENSHOT, (await win.webContents.capturePage()).toPNG());
        await click('.store-confirm');
        await wait(el('.store-job progress'));
        await wait(el('.store-panel') + ' && !' + el('.store-job'));
        await click('.store-panel header button');
        await counts(1);
        assert.equal(inspections[k], 2, 'verify current manifest before installation');
        await checkCover('.catalog-grid .store-art', false);
        assert.equal(await run('!!' + el('.catalog-grid .store-overlay')), false);
        await checkCover('.game-row .store-art.' + k, false);
        await click('.catalog-grid .card');
        await wait(el('.game-view .catalog-cover .store-art.' + k + ' img') + '?.naturalWidth>0');
        assert.equal(await run('!!' + el('.game-view .store-account,.game-view .store-updates')), false);
        assert.equal(await run(el('.game-toolbar .action-play') + '.textContent'), 'Graj');
        assert.ok(await run('!!' + el('.game-toolbar .action-play svg')));
        assert.match(await run(el('.catalog-state') + '.textContent'), /Zainstalowana.*Proton/);
        assert.match(
          await run('getComputedStyle(' + el('.game-toolbar .action-play') + ').backgroundImage'),
          /104, 229, 199/
        );
        assert.match(await run(el('.game-view') + '.innerText'), /ReShade/);

        const stored = () =>
          JSON.parse(fs.readFileSync(path.join(profile, 'library.json'))).games.find(
            (g) => g.store?.store === k
          );
        const before = stored();
        await click('.cast-toggle');
        await wait(el('.cast-toggle') + '.getAttribute("aria-pressed")==="true"');
        await click('.cast-toggle');
        await click('.game-view .detail-tabs button:nth-child(3)');
        await click('.game-view .store-updates [data-action="check"]');
        await wait(el('.store-updates [role="status"]') + '?.innerText.includes("Brak nowszej wersji")');
        assert.equal(inspections[k], 3, 'explicit update check bypasses the cache');
        for (const which of ['update', 'repair']) {
          await click('.game-view .store-updates [data-action="' + which + '"]');
          await wait(el('.store-job progress'));
          await wait(el('.store-panel') + ' && !' + el('.store-job'));
          await click('.store-panel header button');
        }
        await click('.game-view .remove-game');
        await click('.delete-dialog .delete-actions button:last-child');
        await wait(el('.catalog-grid .card'));
        await checkCover('.catalog-grid .store-art', true);
        await counts(0);
        assert.equal(stored(), undefined);
        assert.ok(fs.existsSync(before.protonCompatDataPath));
        assert.ok(!fs.existsSync(before.installDir));
        await click('.catalog-grid .card');
        await click('.store-confirm');
        await wait(el('.store-panel') + ' && !' + el('.store-job'));
        await click('.store-panel header button');
        assert.equal(stored().protonCompatDataPath, before.protonCompatDataPath);
        await click('.settings-nav');
        await wait(
          el('.settings-view [data-account="' + k + '"] .account-id') + '?.textContent === "Player"'
        );
        assert.deepEqual(
          await run(
            '[...document.querySelectorAll(".settings-view .account-panel")].map(p => p.dataset.account)'
          ),
          ['steam', 'gog', 'epic']
        );
        await click(source);
        await click('.store-account .account-disconnect');
        await click('.disconnect-confirm .danger');
        await wait(el('.store-account') + '.innerText.includes("GitHub")');
        await wait(el('.catalog-grid .card'));
      }
      await click('.nav-all');
      await wait(el('.library-counts') + '?.textContent==="Wszystkie 2·Zainstalowane 2"');
      assert.equal(coverRequests.length, 2);
      assert.deepEqual(opened, ['auth.gog.com', 'www.epicgames.com']);
      const data = JSON.parse(fs.readFileSync(path.join(profile, 'library.json')));
      assert.equal(data.games.length, 2);
      assert.ok(data.games.every((g) => g.firejail.enabled && g.wizardManaged));
      console.log(
        'PASS both stores: browser handoff, sign-in, grayscale before install and after uninstall, color after install, queue, stream selection, update, repair, uninstall, reinstall with prefix, disconnect retains games'
      );
      app.exit(0);
    } catch (error) {
      console.error(error);
      console.error(await run('document.body.innerText.slice(-1200)'));
      app.exit(1);
    }
  });
});
require('../electron/main.cjs');
