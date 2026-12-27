// Disposable desktop profile. All real clients, native dialogs and processes are replaced.
const { app, shell, dialog } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { once } = require('node:events');
const pe = require('./pe-fixture.cjs');
const dir = app.getPath('userData');
assert.match(dir, /^\/tmp\/wgm-steam-tools-[a-zA-Z0-9]+$/);
assert.equal(dir, app.getPath('home'));
const client = path.join(dir, '.local/share/Steam'),
  apps = path.join(client, 'steamapps');
const root = path.join(apps, 'common', 'Test title'),
  exe = path.join(root, 'Sample Game.exe');
const donor = path.join(apps, 'common', 'Source game');
const proton = path.join(dir, 'test/proton');
const write = (file, data) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
};
const data = JSON.stringify({ version: 1, games: [] });
write(path.join(dir, 'library.json'), data);
write(path.join(dir, 'updates-disabled'), '');
write(
  path.join(dir, 'integrations.json'),
  JSON.stringify({ metadata: false, images: false, cache: false, news: false, hltb: false })
);
for (const [id, name] of [
  [41, 'Test title'],
  [42, 'Source game'],
]) {
  write(
    path.join(apps, 'appmanifest_' + id + '.acf'),
    '"AppState" { "appid" "' +
      id +
      '" "name" "' +
      name +
      '" "installdir" "' +
      name +
      '" "StateFlags" "4" "UserConfig" { "platform_override_source" "windows" } }'
  );
}
write(
  path.join(client, 'userdata/123/config/localconfig.vdf'),
  '"UserLocalConfigStore" { "Software" { "Valve" { "Steam" { "apps" { "41" { "Playtime" "124" } } } } } }'
);
write(exe, pe());
write(path.join(donor, 'Source.exe'), pe());
write(path.join(donor, 'dxgi.dll'), pe(true));
write(path.join(donor, 'ReShade.ini'), '[GENERAL]\nCurrentPresetPath=ReShadePreset.ini\n');
write(path.join(donor, 'ReShadePreset.ini'), 'Techniques=Test@Test.fx\n');
write(path.join(donor, 'reshade-shaders/Shaders/Test.fx'), 'test');
write(path.join(donor, 'reshade-shaders/Textures/test'), 'test');
const confirmations = [],
  clients = [],
  launches = [],
  unexpected = [];
let running = false,
  now = Date.now(),
  failNextSave = false;
global.fetch = async () => {
  unexpected.push('network');
  throw Error('No network');
};
shell.openExternal = async () => {
  unexpected.push('external');
};
shell.openPath = async () => {
  unexpected.push('external path');
};
dialog.showOpenDialog = async (opts) => {
  assert.equal(opts.defaultPath, root);
  return { filePaths: [exe] };
};
dialog.showMessageBox = async (opts) => {
  confirmations.push(opts);
  return { response: 1 };
};
require('../electron/reshade-process-guard.cjs').inspectWineActivity = async () => ({
  active: false,
  processes: [],
});
const store = require('../electron/steam-play-store.cjs');
const original = store.playStore;
store.playStore = (directory, file) => {
  const saved = original(directory, file),
    update = saved.update;
  saved.update = (...args) => {
    if (file === 'steam-launch.json' && failNextSave) {
      failNextSave = false;
      return Promise.reject(Error('Test write failed'));
    }
    return update(...args);
  };
  return saved;
};
const bridge = require('../electron/steam-ipc.cjs');
const register = bridge.registerSteam;
bridge.registerSteam = (opts) =>
  register({
    ...opts,
    resolveHandler: () => true,
    sessionOptions: {
      find: async () => (running ? { pid: 2000, key: 'boot:1' } : null),
      interval: 45,
      grace: 100,
      checkpoint: 200,
      now: () => now,
    },
    playClient: async (id, uri) => {
      clients.push(uri);
      running = true;
      return 'background';
    },
    launchOptions: {
      discover: async () => [{ kind: 'proton', label: 'Proton Test', path: proton }],
      run: async (...args) => {
        launches.push(args);
        running = true;
      },
    },
  });
app.once('browser-window-created', (_, win) => {
  const run = (code) => win.webContents.executeJavaScript(code, true);
  const el = (selector) => 'document.querySelector(' + JSON.stringify(selector) + ')';
  const content = (selector) => run(el(selector) + '.innerText');
  async function wait(condition) {
    for (let i = 0; i < 115; i++) {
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
  const game = '.game-row[data-steam="41"]';
  const play = '.steam-stripe .play';
  const remove = '.steam-stripe .remove-game';
  const settings = '.steam-stripe .steam-settings';
  const share = '.steam-share';
  const shareSubmit = '.share-dialog [type="submit"]';
  const submit = '.launch-dialog [type="submit"]';
  async function fit() {
    for (const [w, h] of [
      [640, 480],
      [860, 624],
      [1440, 980],
    ]) {
      win.setSize(w, h);
      await delay(80);
      const overflow = await run(
        'Array.from(document.querySelectorAll(".content,.steam-detail,.steam-detail *,dialog,dialog *")).filter(e=>e.clientWidth && e.scrollWidth>e.clientWidth+2 && !e.matches("input,.stats-scroll")).map(e=>[String(e.className),e.scrollWidth-e.clientWidth])'
      );
      assert.deepEqual(overflow, [], 'overflow ' + w + ' ' + JSON.stringify(overflow));
      assert.ok(
        await run(
          '!document.querySelector("dialog[open]") || document.querySelector("dialog[open]").getBoundingClientRect().bottom<=innerHeight'
        )
      );
    }
  }
  async function finish(seconds) {
    await wait(el('.steam-local-time .timer-live'));
    assert.ok(
      await run(el(remove) + '.disabled && ' + el(settings) + '.disabled && ' + el(play) + '.disabled')
    );
    now += seconds * 1000;
    await delay(180);
    running = false;
    now += 500;
    await wait('!' + el(play) + '.disabled');
  }
  win.webContents.once('did-finish-load', async () => {
    try {
      win.setSize(1440, 980);
      await click('[data-page="steam"]');
      await click(game);
      await wait(el(remove));
      assert.equal(await content(remove), 'Usuń grę');
      assert.ok(
        await run(
          el(remove) +
            '.matches(".game-actions > :last-child") && !document.querySelector(".detail-side .steam-remove")'
        )
      );
      await click(remove);
      assert.equal(confirmations.length, 1);
      assert.equal(confirmations[0].defaultId, 1);
      assert.deepEqual(unexpected, []);
      assert.match(await content('.steam-stripe'), /2 h 4 min/);
      await click(play);
      await finish(5);
      assert.deepEqual(clients, ['steam://rungameid/41']);
      assert.match(await content('.steam-local-time'), /5 s/);
      await click('#steam-tab-stats');
      await fit();
      assert.match(await content('.steam-time-note'), /2 h 4 min/);
      assert.match(await content('.stats-history'), /5 s/);
      await click(share);
      await wait(el('.share-setup'));
      assert.match(await content('.share-dialog'), /Lista lokalna/);
      assert.equal(await run(el(shareSubmit) + '.disabled'), true);
      await fit();
      await click('.share-setup');
      await click('.pick-game-exe');
      await run(
        'const choice=document.querySelector(".direct-program select");choice.selectedIndex=1;choice.dispatchEvent(new Event("change",{bubbles:true}))'
      );
      await wait(el('.launch-dialog footer small'));
      await fit();
      failNextSave = true;
      await click(submit);
      await wait(el('.launch-error'));
      assert.match(await content('.launch-error'), /Test write failed/);
      assert.match(await content('.pick-game-exe'), /Sample Game/);
      assert.match(await content('.launch-dialog footer'), /Niezapisane/);
      await click(submit);
      await click(shareSubmit);
      await wait(el(share) + '.getAttribute("aria-pressed")==="true"');
      assert.equal(fs.existsSync(path.join(dir, 'sunshine.json')), false);
      assert.match(await content('.detail-side'), /Steam w tle/);
      await click(share);
      await click(shareSubmit);
      await wait(el(share) + '.getAttribute("aria-pressed")==="false"');
      await click(settings);
      await click('.launch-dialog input[value="direct"]');
      await fit();
      await click(submit);
      await wait(el('.detail-side') + '.innerText.includes("Bezpośrednio")');
      await click(play);
      await finish(9);
      assert.equal(launches.length, 1);
      assert.deepEqual(launches[0].slice(0, 2), [proton, ['run', exe]]);
      assert.match(await content('.steam-local-time'), /14 s/);
      assert.match(await content('.steam-stripe'), /2 h 4 min/);
      await click('#steam-tab-reshade');
      await wait(
        el('.steam-rs-settings .rs-line select[aria-label="Gra źródłowa"]') +
          '?.options[0].innerText.includes("Source game")'
      );
      await fit();
      await run('window.confirm=()=>true;true');
      await click('.steam-rs-settings .rs-card .rs-primary');
      await wait(el('.steam-rs-top .found'));
      assert.equal(
        fs.readFileSync(path.join(root, 'ReShadePreset.ini'), 'utf8'),
        'Techniques=Test@Test.fx\n'
      );
      await click('.steam-rs-settings .reshade-panel .rs-primary');
      await wait(() => fs.readFileSync(path.join(root, 'ReShadePreset.ini'), 'utf8').includes('CAS.fx'));
      await click('.steam-rs-settings .rs-fold summary');
      await fit();
      await click('.steam-rs-settings .rs-danger');
      await wait(() => !fs.existsSync(path.join(root, 'dxgi.dll')));
      await wait('!' + el('.steam-rs-top .found'));
      assert.ok(fs.existsSync(path.join(donor, 'dxgi.dll')));
      await run(
        'localStorage.setItem("wine-library-language","en");localStorage.setItem("wine-library-theme","light")'
      );
      const reload = once(win.webContents, 'did-finish-load');
      win.reload();
      await reload;
      await click(game);
      await wait(el('.steam-local-time'));
      assert.match(await content('.steam-local-time'), /14 s/);
      assert.match(await content('.detail-side'), /Directly via Proton/);
      await click(share);
      await wait(el('.share-route'));
      assert.match(await content('.share-dialog'), /Local list/);
      await click('.share-dialog header button');
      await click(settings);
      await wait(el('.launch-route'));
      assert.equal(await run(el('.launch-route [value="direct"]') + '.checked'), true);
      assert.match(await content('.launch-dialog'), /Launch mode/);
      await click('.launch-dialog header button');
      assert.deepEqual(unexpected, []);
      assert.equal(fs.readFileSync(path.join(dir, 'library.json'), 'utf8'), data);
      assert.equal(fs.existsSync(path.join(dir, 'sunshine.json')), false);
      const host = JSON.stringify({
        version: 1,
        name: 'Desktop',
        uuid: '12345678-0000-0000-0000-000000000000',
        appId: 194,
      });
      fs.writeFileSync(path.join(dir, 'sunshine.json'), host, { flag: 'wx' });
      await click(share);
      await wait(el('.share-route'));
      assert.match(await content('.share-dialog'), /Sunshine configured/);
      assert.equal(await content(shareSubmit), 'Share');
      await click(shareSubmit);
      await wait(el(share) + '.getAttribute("aria-pressed")==="true"');
      await click(share);
      await click(shareSubmit);
      await wait(el(share) + '.getAttribute("aria-pressed")==="false"');
      assert.equal(fs.readFileSync(path.join(dir, 'sunshine.json'), 'utf8'), host);
      assert.equal(fs.readFileSync(path.join(dir, 'library.json'), 'utf8'), data);
      assert.deepEqual(unexpected, []);
      console.log(
        'PASS Steam tools: toolbar, cancel, both launch modes, two timers, history, config retry, Retroid opt-in with and without Sunshine, ReShade from another Steam game, presets, restore, reload, PL/EN, 640-1440'
      );
      app.exit(0);
    } catch (e) {
      console.error(e);
      console.error(
        await run(
          '(document.querySelector("dialog[open]")||document.querySelector(".steam-detail")||document.body).innerText.slice(-1200)'
        )
      );
      app.exit(1);
    }
  });
});
require('../electron/main.cjs');
