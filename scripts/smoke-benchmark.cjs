// Opt-in and fully synthetic. Timing samples are for comparison on one PC.
// Fail on incorrect results or loss of windowing, never on a slow frame.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { setTimeout: delay } = require('node:timers/promises');
const { app, ipcMain, session } = require('electron');
const root = app.getPath('userData');
assert.match(root, /^\/tmp\/wgm-benchmark-[a-zA-Z0-9]{6}$/);
assert.equal(process.env.HOME, root);
assert.equal(process.env.WAYLAND_DISPLAY, undefined);

const title = (i) => 'Game ' + String(i).padStart(5, '0');
const games = Array.from({ length: 24 }, (_, i) => ({ id: 'g' + i, name: title(i), hltb: {} }));
const products = Array.from({ length: 128 }, (_, i) => ({
  id: 'store' + i,
  store: i < 80 ? 'epic' : 'gog',
  key: 'test' + i,
  name: title(games.length + i),
}));
const estimates = Object.fromEntries(
  products.map((p) => [p.id, { disk: 1024 ** 3, expiresAt: Date.now() + 3600000 }])
);
const account = { connected: true, name: 'Test', synced: Date.now() };
const offset = games.length + products.length;
let total = 170;
fs.writeFileSync(root + '/library.json', JSON.stringify({ version: 1, games }));
fs.writeFileSync(
  root + '/integrations.json',
  JSON.stringify({
    metadata: false,
    images: false,
    news: false,
    hltb: false,
    cache: false,
  })
);
fs.writeFileSync(root + '/updates-disabled', '');
const blocked = [];
global.fetch = async () => {
  blocked.push('fetch');
  throw Error('offline');
};
app.whenReady().then(() =>
  session.defaultSession.webRequest.onBeforeRequest(
    { urls: ['http://*/*', 'https://*/*'] },
    (request, reply) => {
      blocked.push(request.resourceType);
      reply({ cancel: true });
    }
  )
);
const handle = ipcMain.handle.bind(ipcMain);
ipcMain.handle = (name, fn) =>
  handle(name, async (event, ...args) => {
    if (name === 'stores:list')
      return {
        enabled: true,
        revision: 1,
        accounts: { epic: account, gog: account },
        games: products,
        estimates,
        jobs: [],
      };
    if (name === 'steam-library:list')
      return args[0] === total
        ? null
        : {
            revision: total,
            account: { status: 'local', remembered: false, configured: false },
            offline: [],
            failed: 0,
            games: Array.from({ length: total - offset }, (_, i) => ({
              name: title(offset + i),
              appId: 1000 + i,
              state: i < 18 ? 'installed' : 'available',
            })),
          };
    if (['stores:estimate', 'stores:cover', 'steam-library:cover'].includes(name)) return null;
    if (name === 'stream:receivers') return { name: '', status: 'unavailable', devices: null };
    if (name === 'retroid:status') return { usb: null, wifi: null, paired: false, issue: null };
    return fn(event, ...args);
  });

async function measure(win) {
  const run = (script) => win.webContents.executeJavaScript(script, true);
  const size = () => run('Number(document.querySelector(".catalog-grid")?.dataset.total)||0');
  for (let i = 0; i < 160 && (await size()) !== total; i++) await delay(50);
  assert.equal(await size(), total);
  await delay(500);
  const timing = await run(`(async () => {
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    const input = document.querySelector('.catalog-search input');
    const change = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
    const samples = [];
    for (let i = 0; i < 5; ++i) {
      for (const text of ['g', 'game', '0000', 'zzzz', '']) {
        await frame();
        const start = performance.now();
        change.call(input, text);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        await frame();
        await frame();
        samples.push({
          text, ms: Math.round(performance.now() - start),
          count: Number(document.querySelector('.catalog-grid')?.dataset.total) || 0
        });
      }
    }
    return {
      samples, viewport: [innerWidth,innerHeight],
      cards: document.querySelectorAll('.catalog-grid .card').length,
      sidebar: document.querySelectorAll('.game-list .game-row').length
    };
  })()`);
  const { samples, viewport, cards, sidebar } = timing;
  assert.deepEqual(viewport, [1280, 720]);
  for (const { text, count } of samples)
    assert.equal(
      count,
      text === 'zzzz' ? 0 : text === '0000' ? 10 : total,
      'Search for ' + JSON.stringify(text)
    );
  assert.ok(cards > 0 && cards < 80, 'Unexpected card count ' + cards);
  assert.ok(sidebar > 0 && sidebar < 80, 'Unexpected sidebar count ' + sidebar);
  const values = samples
    .filter((row) => !row.text)
    .map((row) => row.ms)
    .sort((a, b) => a - b);
  console.log(
    'BENCHMARK',
    JSON.stringify({ total, cards, sidebar, restoreMs: values[2], samplesMs: values })
  );
}

app.once('browser-window-created', (_, win) =>
  win.webContents.once('did-finish-load', async () => {
    try {
      win.setContentSize(1280, 720);
      win.webContents.sendInputEvent({ type: 'mouseMove', x: 10, y: 10 });
      await measure(win);
      total = 600;
      win.webContents.send('steam-library:changed');
      await measure(win);
      assert.deepEqual(blocked, []);
      console.log('PASS benchmark 170 and 600 games, search and visible entries');
      app.exit(0);
    } catch (error) {
      console.error(error);
      app.exit(1);
    }
  })
);
require('../electron/main.cjs');
