// Offline Electron test. The helper and every game file live under a disposable XDG profile.
const { app } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const temporary = app.getPath('userData');
assert.match(temporary, /^\/tmp\/wgm-retroid-[a-zA-Z0-9_]+$/);
assert.equal(process.env.XDG_DATA_HOME, temporary + '/data');
assert.equal(process.env.HOME, temporary);
const dir = temporary + '/profile';
const gameHome = temporary + '/game';
fs.mkdirSync(dir);
fs.mkdirSync(gameHome);
app.setPath('userData', dir);
const file = dir + '/library.json';
const game = {
  id: 'mock-dave',
  name: 'Demo',
  executable: gameHome + '/Game.exe',
  workingDir: gameHome,
  playtimeSeconds: 194,
};
fs.writeFileSync(game.executable, 'synthetic test file');
const ff = {
  id: 'legacy-test',
  name: 'Final Fantasy Resonance',
  launchScript: temporary + '/.local/bin/ff-test',
  steam: { appId: 3259780 },
  playtimeSeconds: 5379,
};
const ffHome = temporary + '/FF Home';
const binaryDir = ffHome + '/proton-ge-prefix/pfx/drive_c/FFResonance/FFRS/Binaries/Win64';
fs.mkdirSync(path.dirname(ff.launchScript), { recursive: true });
fs.mkdirSync(binaryDir, { recursive: true });
fs.writeFileSync(binaryDir + '/FFRS-Win64-Shipping.exe', 'test');
fs.writeFileSync(
  ff.launchScript,
  [
    'game_home="' + ffHome + '"',
    'touch "' + temporary + '/unexpected-launch"',
    'exec firejail --private="$game_home" bash -c ' + "'",
    'export STEAM_COMPAT_DATA_PATH="$HOME/proton-ge-prefix"',
    'cd "$HOME/proton-ge-prefix/pfx/drive_c/FFResonance/FFRS/Binaries/Win64"',
    'exec "$HOME/proton/proton" runinprefix "C:\\\\FFResonance\\\\FFRS\\\\Binaries\\\\Win64\\\\FFRS-Win64-Shipping.exe"',
    "'",
  ].join('\n')
);
const legacy = {
  id: 'old-wine',
  name: 'Demo from a Wine launcher',
  launchScript: temporary + '/.local/bin/old-wine',
};
const legacyRoot = temporary + '/Imported game';
const legacyDir = legacyRoot + '/prefix/drive_c/Games/Demo game';
fs.mkdirSync(legacyDir, { recursive: true });
fs.writeFileSync(legacyDir + '/Demo.exe', 'synthetic');
fs.writeFileSync(
  legacy.launchScript,
  [
    'game_home="' + legacyRoot + '"',
    'touch "' + temporary + '/unexpected-launch"',
    'exec firejail --private="$game_home" bash -c ' + "'",
    'export WINEPREFIX="$HOME/prefix"',
    'cd "$WINEPREFIX/drive_c/Games/Demo game"',
    'wine ./Demo.exe "$@"',
    "'",
  ].join('\n')
);
fs.writeFileSync(file, JSON.stringify({ version: 1, games: [game, ff, legacy] }));
fs.writeFileSync(
  dir + '/sunshine.json',
  JSON.stringify({ version: 1, uuid: '00000000-0000-0000-0000-000000000001', name: 'Test', appId: 222 })
);
fs.writeFileSync(
  dir + '/integrations.json',
  JSON.stringify({ metadata: false, images: false, hltb: false, news: false, cache: false })
);
const hostId = '00000000-0000-0000-0000-000000000001';
const sunshine = path.join(temporary, '.var/app/dev.lizardbyte.app.Sunshine/config/sunshine');
fs.mkdirSync(sunshine, { recursive: true });
const pairings = (devices) =>
  fs.writeFileSync(
    path.join(sunshine, 'sunshine_state.json'),
    JSON.stringify({ password: 'private-test', root: { uniqueid: hostId, named_devices: devices } })
  );
const clients = [
  { name: 'Living room TV', enabled: 'true', cert: 'private-test' },
  { name: 'Tablet', enabled: true, uuid: 'private-test' },
  { name: 'Old laptop', enabled: 'false' },
];
pairings(clients);
let sunshineRunning = true;
global.fetch = async (url, options) => {
  if (sunshineRunning && url === 'http://127.0.0.1:47989/serverinfo' && options?.redirect === 'error')
    return new Response(
      '<root status_code="200"><uniqueid>' + hostId + '</uniqueid><currentgame>0</currentgame></root>'
    );
  throw Error('network disabled');
};

function emulate() {
  const fs = require('node:fs');
  const assert = require('node:assert/strict');
  const [, , flag, library, ...tail] = process.argv;
  const wifi = tail[0] === '--wifi';
  if (wifi) tail.shift();
  const ff = tail[0] === '--ffrs-prefix';
  if (ff) assert.equal(tail.splice(0, 2)[1], process.env.HOME + '/FF Home/proton-ge-prefix/pfx');
  const [command, id, ...args] = tail;
  assert.equal(flag, '--library');
  const realLibrary = process.env.HOME + '/profile/library.json';
  if (id === 'old-wine') {
    const path = require('node:path');
    assert.equal(path.dirname(library), path.dirname(realLibrary));
    assert.match(path.basename(library), /^\.retroid-[a-f0-9-]+\.json$/);
    const games = JSON.parse(fs.readFileSync(library, 'utf8')).games;
    const folder = process.env.HOME + '/Imported game/prefix/drive_c/Games/Demo game';
    assert.equal(games.length, 1);
    assert.equal(games[0].executable, folder + '/Demo.exe');
    assert.equal(games[0].workingDir, folder);
    assert.equal(games[0].launchScript, undefined);
    assert.equal(wifi, false);
    assert.ok(!fs.existsSync(realLibrary + '.unplugged'));
    if (command === 'send') {
      assert.deepEqual(args, ['--storage', 'internal']);
      fs.writeFileSync(realLibrary + '.sent-legacy', 'yes');
      return console.log('100%');
    }
    assert.equal(command, 'inspect');
    return console.log(
      JSON.stringify({
        model: 'Retroid Pocket 6',
        game: id,
        files: 12,
        bytes: 1024 ** 3,
        installed: fs.existsSync(realLibrary + '.sent-legacy') ? 'internal' : null,
        volumes: [{ id: 'internal', free: 8 * 1024 ** 3, unit: 4096 }],
      })
    );
  }
  assert.equal(library, realLibrary);
  const usb = !fs.existsSync(library + '.unplugged');
  const paired = fs.existsSync(library + '.paired');
  const awake = paired && !fs.existsSync(library + '.asleep');
  const model = 'Retroid Pocket 6';
  const mode = library + '.apk-mode';
  const state = usb && fs.existsSync(mode) && fs.readFileSync(mode, 'utf8');
  const version = '0.1.0-dev';
  const current = {
    state: 'current',
    android: '14',
    model,
    build: 36,
    version,
    installedBuild: 36,
    installedVersion: version,
  };
  const apkToken = (state === 'install' ? '3' : '4').repeat(64);
  if (command === 'status') {
    assert.equal(id, undefined);
    const apk =
      state === 'install'
        ? { state, android: '14', model, build: 36, version, token: apkToken }
        : state === 'update'
          ? { ...current, state, installedBuild: 35, token: apkToken }
          : state
            ? current
            : undefined;
    return console.log(
      JSON.stringify({
        usb: usb && state !== 'install' ? model : null,
        wifi: awake ? model : null,
        paired,
        apk,
      })
    );
  }
  if (command === 'install-apk') {
    assert.ok(usb && !wifi && (state === 'install' || state === 'update'));
    assert.equal(id, undefined);
    assert.deepEqual(JSON.parse(fs.readFileSync(0, 'utf8')), { token: apkToken });
    fs.writeFileSync(mode, 'current');
    return console.log(JSON.stringify(current));
  }
  if (command === 'pair') {
    assert.ok(usb && !wifi);
    fs.writeFileSync(library + '.paired', '1');
    return console.log('{"paired":true}');
  }
  if (command === 'forget') {
    fs.unlinkSync(library + '.paired');
    return console.log('{"paired":false}');
  }
  if (wifi) {
    assert.ok(awake);
    assert.ok(['inspect', 'sync-plan', 'sync-apply', 'sync-ack'].includes(command));
    fs.appendFileSync(library + '.wifi', command + '\n');
  } else assert.ok(usb);
  assert.equal(id, ff ? 'legacy-test' : 'mock-dave');
  const game = JSON.parse(fs.readFileSync(library, 'utf8')).games.find((g) => g.id === id);
  const session = { startedAt: 1701000000000, retroidId: '1701000000000-mock-dave', seconds: 306 };
  const info = { size: 846, modified: 1700000000, hash: '0'.repeat(64) };
  const installed = fs.existsSync(library + '.sent');
  const token = '2'.repeat(64);
  const save = 'SteamData/GameSave_00_UO.sav';
  const emit = (data) => console.log(JSON.stringify(data));
  if (ff) {
    if (command === 'inspect') {
      return emit({
        model,
        game: id,
        installed: 'ABCD-1234',
        bytes: 14591983616,
        files: 48,
        volumes: [],
        hasReport: !wifi,
      });
    }
    assert.equal(command, 'sync-plan');
    return emit({
      gameId: id,
      pcSeconds: game.playtimeSeconds,
      newSeconds: 0,
      sessions: [],
      token,
      rows: [0, 1].map((number) => ({
        path: 'FFRS/GameSaveData' + number + '.sav',
        pc: info,
        rp: null,
        action: 'pc',
      })),
    });
  }
  switch (command) {
    case 'inspect':
      emit({
        model: 'Retroid Pocket 6',
        game: id,
        bytes: 6180593457,
        files: 5104,
        reshade: true,
        hasReport: installed,
        addon: installed,
        moving: false,
        canFinish: false,
        installed: installed ? 'ABCD-1234' : null,
        volumes: [
          { id: 'internal', free: 7 * 1024 ** 3, unit: 4096 },
          { id: 'ABCD-1234', free: 90 * 1024 ** 3, unit: 262144 },
        ],
      });
      break;
    case 'send':
      assert.deepEqual(args, ['--storage', 'ABCD-1234', '--with-reshade']);
      fs.writeFileSync(library + '.sent', 'ok');
      console.log('100%');
      break;
    case 'diagnostics':
      emit({
        session: '1701000000000-mock-dave',
        status: 'running',
        stage: 'surface-updates',
        title: true,
        shaders: ['CAS.fx'],
        issues: [],
        path: '/test',
      });
      break;
    case 'sync-plan':
      emit({
        gameId: id,
        pcSeconds: game.playtimeSeconds,
        newSeconds: game.playSessions ? 0 : 306,
        sessions: game.playSessions ? [] : [session],
        token,
        rows: [
          { path: save, pc: { ...info, size: 847, hash: '1'.repeat(64) }, rp: info, action: 'conflict' },
        ],
      });
      break;
    case 'sync-apply':
      assert.deepEqual(JSON.parse(fs.readFileSync(0, 'utf8')), { token, choices: { [save]: 'skip' } });
      emit({ sessions: [session], backup: null, copied: 0 });
      break;
    case 'sync-ack':
      assert.equal(game.playtimeSeconds, 500);
      emit({ total: 500 });
      break;
    default:
      throw Error(command);
  }
}

const script = path.join(process.env.XDG_DATA_HOME, 'winerift-android/bridge/winerift-debug');
fs.mkdirSync(path.dirname(script), { recursive: true });
fs.writeFileSync(script, '#!/usr/bin/env node\n(' + emulate.toString() + ')();', { mode: 0o700 });
app.once('browser-window-created', (_, win) => {
  const exec = (code) => win.webContents.executeJavaScript(code);
  const click = (selector) => exec('document.querySelector(' + JSON.stringify(selector) + ').click()');
  const wait = async (code) => {
    for (let i = 0; i < 150; i++) {
      if (await exec(code)) return;
      const error = await exec('document.querySelector(".retroid-game [role=alert]")?.textContent');
      if (error) throw Error(error);
      await new Promise((resolve) => setTimeout(resolve, 70));
    }
    throw Error('Timed out ' + code);
  };
  const preview = async (name) => {
    if (!process.env.RETROID_PREVIEW) return;
    await new Promise((resolve) => setTimeout(resolve, 200));
    const image = await win.webContents.capturePage();
    fs.writeFileSync(path.join(process.env.RETROID_PREVIEW, name + '.png'), image.toPNG());
  };
  const checkBadges = async (favorite) => {
    const geometry = await exec(`(() => {
      const bounds = selector => document.querySelector(selector)?.getBoundingClientRect().toJSON();
      return {
        poster: bounds('.cast-badge'),
        star: bounds('.favorite-badge'),
        row: bounds('.game-row[data-art="legacy-test"]'),
        column: bounds('.game-row[data-art="legacy-test"] .game-badges'),
        rowCast: bounds('.cast-row'),
        rowStar: bounds('.game-row-star'),
      };
    })()`);
    const { row, column, rowStar, rowCast, star, poster } = geometry;
    const center = (rect) => rect.left + rect.width / 2;
    assert.ok(Math.abs(column.top + column.height / 2 - (row.top + row.height / 2)) < 1);
    assert.equal(Boolean(star), favorite);
    assert.equal(Boolean(rowStar), favorite);
    if (favorite) {
      assert.ok(star.bottom < poster.top && center(star) === center(poster));
      assert.ok(rowStar.bottom < rowCast.top && center(rowStar) === center(rowCast));
    }
  };
  win.webContents.once('did-finish-load', async () => {
    try {
      await wait('!!document.querySelector(".grid .card")');
      await wait('document.querySelector(".retroid-indicator")?.textContent.includes("USB")');
      await wait('document.querySelector(".receiver-indicator b")?.textContent === "2"');
      await preview('receivers-bar');
      await click('.receiver-indicator');
      // The dialog first paints the toolbar snapshot. Let its own refresh finish
      // before changing the fixture and clicking the refresh button again.
      await wait(
        'document.querySelector(".receiver-dialog[open] .receiver-host")?.dataset.status === "ready" && !document.querySelector(".receiver-dialog footer button").disabled'
      );
      assert.equal(await exec('document.querySelectorAll(".receiver-list li").length'), 3);
      assert.equal(
        await exec('document.querySelector(".receiver-list [data-enabled=false] bdi").innerText'),
        'Old laptop'
      );
      assert.doesNotMatch(
        await exec('document.querySelector(".receiver-dialog").innerText'),
        /private-test|Retroid|USB/
      );
      assert.match(await exec('document.querySelector(".receiver-dialog").innerText'), /Sparowano/);
      await preview('receivers');
      sunshineRunning = false;
      pairings([]);
      await click('.receiver-dialog footer button');
      await wait(
        'document.querySelector(".receiver-host")?.dataset.status === "offline" && !document.querySelector(".receiver-dialog footer button").disabled'
      );
      assert.equal(await exec('document.querySelector(".receiver-indicator b").innerText'), '0');
      assert.match(await exec('document.querySelector(".receiver-dialog").innerText'), /Brak sparowanych/);
      assert.match(await exec('document.querySelector(".retroid-indicator").innerText'), /USB/);
      sunshineRunning = true;
      pairings([...clients, { name: 'Moonlight PC', enabled: 'true' }]);
      await click('.receiver-dialog footer button');
      await wait('document.querySelector(".receiver-indicator b")?.innerText === "3"');
      assert.match(await exec('document.querySelector(".receiver-list").innerText'), /Moonlight PC/);
      await click('.receiver-dialog .retroid-close');
      await click('.retroid-indicator');
      await wait('document.querySelector(".retroid-connection").open');
      for (const state of ['install', 'update']) {
        fs.writeFileSync(file + '.apk-mode', state);
        await click('.retroid-connection footer button');
        await wait('!!document.querySelector(".android-apk[data-state=' + state + '] .apk-install:enabled")');
        assert.equal(await exec('document.querySelector(".retroid-indicator .apk-flag").innerText'), 'APK');
        assert.equal(
          await exec('document.querySelector(".apk-install").innerText'),
          state === 'install' ? 'Zainstaluj APK' : 'Aktualizuj APK'
        );
        const text = await exec('document.querySelector(".android-apk").innerText');
        assert.match(text, /Android 14/);
        assert.match(text, /#36/);
        if (state === 'install') assert.equal(await exec('!!document.querySelector(".retroid-pair")'), false);
        else assert.match(text, /#35/);
        await preview('apk-' + state);
        if (state === 'update') {
          const originalSize = win.getSize();
          win.setSize(800, 600);
          await preview('apk-update-small');
          assert.ok(
            await exec(
              'document.querySelector(".android-apk").scrollWidth <= document.querySelector(".android-apk").clientWidth'
            )
          );
          win.setSize(...originalSize);
        }
        await click('.apk-install');
        await wait(
          '!!document.querySelector(".android-apk[data-state=current]") && !document.querySelector(".retroid-connection .retroid-close").disabled'
        );
        assert.match(
          await exec('document.querySelector(".retroid-connection .retroid-status").innerText'),
          /Potwierdzono.*#36/
        );
        assert.equal(await exec('!!document.querySelector(".apk-install, .apk-flag")'), false);
      }
      await preview('pair');
      await click('.retroid-connection .retroid-pair');
      await wait('document.querySelector(".retroid-indicator")?.textContent.includes("USB + Wi-Fi")');
      await wait('!document.querySelector(".retroid-connection .retroid-close").disabled');
      await preview('paired');
      await click('.retroid-connection .retroid-close');
      const openContext = async (selector) => {
        await exec(
          'document.querySelector(' +
            JSON.stringify(selector) +
            ').dispatchEvent(new MouseEvent("contextmenu",{bubbles:true,clientX:innerWidth-4,clientY:innerHeight-4}))'
        );
        await wait('!!document.querySelector(".game-context")');
      };
      const copy = '.game-context [data-action="copyRetroid"]';
      await openContext('.grid .card[data-art="legacy-test"]');
      assert.equal(await exec('!!document.querySelector(' + JSON.stringify(copy) + ')'), false);
      await exec(
        'document.querySelector(".game-context").dispatchEvent(new KeyboardEvent("keydown",{key:"Escape", bubbles:true}))'
      );
      await openContext('.grid .card[data-art="mock-dave"]');
      await wait('!!document.querySelector(' + JSON.stringify(copy + ':enabled') + ')');
      await preview('copy-menu');
      await click(copy);
      await wait('document.querySelectorAll(".retroid-volumes button").length===2');
      assert.match(await exec('document.querySelector(".retroid-game h2").innerText'), /Demo$/);
      assert.equal(await exec('document.querySelectorAll(".retroid-transport").length'), 0);
      assert.equal(
        await exec(
          'document.querySelector(".retroid-volumes button:nth-child(2)").getAttribute("aria-pressed")'
        ),
        'true'
      );
      assert.match(
        await exec('document.querySelector(".retroid-volumes button:first-child").textContent'),
        /Za mało/
      );
      assert.equal(fs.existsSync(file + '.sent'), false);
      await preview('copy-preview');
      await click('.retroid-volumes button:first-child');
      await wait('!!document.querySelector(".retroid-game p.retroid-alert")');
      assert.equal(fs.existsSync(file + '.sent'), false);
      await exec('document.querySelector(".retroid-game").requestClose()');
      await wait('!document.querySelector(".retroid-game")');
      assert.equal(await exec('!!document.querySelector(".grid")'), true);
      fs.writeFileSync(file + '.unplugged', '1');
      await openContext('.game-row[data-art="old-wine"]');
      await click(copy);
      await wait('!!document.querySelector(".retroid-usb-guide")');
      assert.equal(await exec('document.querySelectorAll(".retroid-game .retroid-action").length'), 0);
      await preview('copy-offline');
      fs.unlinkSync(file + '.unplugged');
      await wait('document.querySelectorAll(".retroid-volumes button").length===1');
      assert.match(await exec('document.querySelector(".retroid-source").textContent'), /Demo.exe/);
      assert.equal(fs.existsSync(file + '.sent-legacy'), false);
      await click('.retroid-game .retroid-action');
      await wait(
        'document.querySelector(".retroid-game .retroid-status")?.textContent.includes("zweryfikowane")'
      );
      assert.equal(fs.existsSync(file + '.sent-legacy'), true);
      assert.deepEqual(
        JSON.parse(fs.readFileSync(file, 'utf8')).games.find((g) => g.id === legacy.id),
        legacy
      );
      assert.equal(fs.readdirSync(dir).filter((n) => n.startsWith('.retroid-')).length, 0);
      await click('.retroid-game .retroid-close');
      await wait('!document.querySelector(".retroid-game")');
      await click('.grid .card[data-art="mock-dave"]');
      await wait('!!document.querySelector(".retroid-open")');
      await preview('detail');
      await click('.retroid-open');
      await wait('document.querySelectorAll(".retroid-volumes button").length===2');
      await click('.retroid-volumes button:nth-child(2)');
      await click('.retroid-game input[type=checkbox]');
      await preview('send');
      await click('.retroid-game .retroid-action');
      await wait(
        'document.querySelector(".retroid-game .retroid-action")?.textContent.includes("Synchronizuj")'
      );
      await click('.retroid-game footer button:nth-child(2)');
      await wait('document.querySelector(".retroid-game .retroid-status")?.textContent.includes("CAS.fx")');
      await click('.retroid-game .retroid-action');
      await wait('!!document.querySelector(".retroid-grid select")');
      assert.equal(await exec('document.querySelector(".retroid-grid select").value'), 'skip');
      assert.equal(await exec('document.querySelector(".retroid-grid select").options.length'), 3);
      assert.match(await exec('document.querySelector(".retroid-time").textContent'), /8 min 20 s/);
      await preview('sync');
      win.setSize(800, 600);
      await wait('window.innerWidth<=800');
      await preview('sync-small');
      assert.equal(
        await exec(`(() => {
        const modal = document.querySelector('.retroid-game');
        const action = modal.querySelector('.retroid-action').getBoundingClientRect();
        return modal.scrollWidth <= modal.clientWidth && action.right <= innerWidth && action.bottom <= innerHeight;
      })()`),
        true
      );
      await click('.retroid-game .retroid-action');
      await wait(
        'document.querySelector(".retroid-game .retroid-status")?.textContent.includes("5 min 6 s")'
      );
      assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).games[0].playtimeSeconds, 500);
      await click('.retroid-game .retroid-action');
      await wait('document.querySelector(".retroid-time")?.textContent.includes("Android 0 s")');
      await click('.retroid-game .retroid-close');
      await wait('!document.querySelector(".retroid-game")');
      await wait('document.querySelector(".stat strong")?.textContent.includes("8 min")');
      await preview('detail-small');
      await click('.retroid-open');
      await wait('document.querySelectorAll(".retroid-volumes button").length===2');
      await click('.retroid-transport button:nth-child(2)');
      await wait(
        'document.querySelector(".retroid-game header small")?.textContent.includes("Wi-Fi") && !!document.querySelector(".retroid-game .retroid-action")'
      );
      assert.equal(await exec('document.querySelectorAll(".retroid-game .retroid-volumes").length'), 0);
      await preview('wifi-small');
      await click('.retroid-game footer button:first-child');
      await wait(
        'document.querySelector(".retroid-game header small")?.textContent.includes("Wi-Fi") && !!document.querySelector(".retroid-game .retroid-action:enabled")'
      );
      await click('.retroid-game .retroid-close');
      fs.writeFileSync(file + '.unplugged', '1');
      await click('.retroid-open');
      await wait(
        'document.querySelector(".retroid-game .retroid-action")?.textContent.includes("Synchronizuj") && !document.querySelector(".retroid-indicator").textContent.includes("USB")'
      );
      await click('.retroid-game .retroid-action');
      await wait('document.querySelector(".retroid-time")?.textContent.includes("Android 0 s")');
      await click('.retroid-game .retroid-action');
      await wait('document.querySelector(".retroid-game .retroid-status")?.textContent.includes("+0 s")');
      assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).games[0].playtimeSeconds, 500);
      assert.deepEqual(
        fs
          .readFileSync(file + '.wifi', 'utf8')
          .trim()
          .split('\n'),
        ['inspect', 'inspect', 'inspect', 'sync-plan', 'sync-apply', 'sync-ack']
      );
      await click('.retroid-game .retroid-close');
      await click('.nav-all');
      await wait('!!document.querySelector(\'.grid .card[data-art="legacy-test"]\')');
      await click('.grid .card[data-art="legacy-test"]');
      await wait('document.querySelector(".retroid-open")?.title.includes("postęp")');
      assert.equal(
        await exec('document.querySelector(".cast-toggle").getAttribute("aria-pressed")'),
        'false'
      );
      await click('.cast-toggle');
      await wait('document.querySelector(".cast-toggle").getAttribute("aria-pressed")==="true"');
      assert.deepEqual(JSON.parse(fs.readFileSync(dir + '/streaming.json', 'utf8')).ids, [ff.id]);
      assert.equal(await exec('document.querySelectorAll(".game-row .cast-row").length'), 1);
      await preview('shared-detail');
      await click('.nav-all');
      await wait('document.querySelectorAll(".card .cast-badge").length===1');
      assert.equal(
        await exec('document.querySelector(".card .cast-badge").closest(".card").dataset.art'),
        ff.id
      );
      await preview('shared-library');
      await checkBadges(false);
      await click('.grid .card[data-art="legacy-test"]');
      await click('.favorite-button');
      await wait('document.querySelector(".favorite-button").getAttribute("aria-pressed")==="true"');
      await click('.nav-all');
      await wait('!!document.querySelector(".card-favorite .cast-badge")');
      await checkBadges(true);
      await preview('shared-favorite');
      win.setSize(1280, 720);
      await wait('window.innerWidth>=1200');
      await checkBadges(true);
      await preview('shared-favorite-wide');
      await click('.grid .card[data-art="legacy-test"]');
      await click('.cast-toggle');
      await wait('document.querySelector(".cast-toggle").getAttribute("aria-pressed")==="false"');
      assert.deepEqual(JSON.parse(fs.readFileSync(dir + '/streaming.json', 'utf8')).ids, []);
      assert.equal(await exec('document.querySelectorAll(".cast-row").length'), 0);
      for (const channel of ['Wi-Fi', 'USB']) {
        if (channel === 'USB') fs.unlinkSync(file + '.unplugged');
        await click('.retroid-open');
        await wait(
          'document.querySelector(".retroid-game .retroid-action:enabled")?.textContent.includes("Synchronizuj")'
        );
        const text = await exec('document.querySelector(".retroid-game").textContent');
        assert.ok(text.includes(channel));
        assert.ok(text.includes('Ustawienia i sterowanie'));
        assert.equal(text.includes('Pobierz raport'), channel === 'USB');
        assert.doesNotMatch(text, /Aktualizuj grę|Przenieś grę|Wyślij na Android/);
        assert.equal(await exec('document.querySelectorAll(".retroid-volumes").length'), 0);
        await click('.retroid-game .retroid-action');
        await wait('document.querySelectorAll(".retroid-grid select").length === 2');
        const previewText = await exec('document.querySelector(".retroid-grid").textContent');
        assert.match(previewText, /GameSaveData0.sav/);
        assert.match(previewText, /GameSaveData1.sav/);
        assert.deepEqual(
          await exec('Array.from(document.querySelectorAll(".retroid-grid select"), el => el.value)'),
          ['pc', 'pc']
        );
        await preview('resonance-' + channel);
        await click('.retroid-game .retroid-close');
      }
      assert.equal(fs.existsSync(temporary + '/unexpected-launch'), false);
      fs.writeFileSync(file + '.unplugged', '1');
      fs.writeFileSync(file + '.asleep', '1');
      await wait('document.querySelector(".retroid-indicator").dataset.online === "false"');
      // With a pairing, the same poll carries remote play and stop requests.
      win.hide();
      fs.unlinkSync(file + '.asleep');
      await wait('document.querySelector(".retroid-indicator").dataset.online === "true"');
      assert.equal(win.isVisible(), false);
      win.show();
      await click('.retroid-indicator');
      await click('.retroid-connection .retroid-forget');
      await click('.retroid-connection .retroid-action');
      await wait('document.querySelector(".retroid-indicator").dataset.online === "false"');
      assert.equal(fs.existsSync(file + '.paired'), false);
      console.log(
        'Android APK setup and update, Retroid copy menu, cable reconnect, script and EXE transfers, USB, Wi-Fi, SD, conflict preview, time-only sync, retry and scripted FF progress previews passed'
      );
      app.exit(0);
    } catch (e) {
      console.error(e);
      await preview('error');
      app.exit(1);
    }
  });
});
require('../electron/main.cjs');
