// Only loaded by the disposable screenshot profile. Replace the store backends
// before Electron registers IPC so no real login, download or install is possible.
const { app, ipcMain, session } = require('electron');
const assert = require('node:assert/strict');
module.exports = (games, images) => {
  assert.match(app.getPath('userData'), /^\/tmp\/winerift-demo-[a-zA-Z0-9]+$/);
  assert.equal(process.env.HOME, app.getPath('userData'));
  assert.equal(process.env.WAYLAND_DISPLAY, undefined);
  app
    .whenReady()
    .then(() =>
      session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_, reply) =>
        reply({ cancel: true })
      )
    );
  // Use the same feature flags as the packaged preview, in this process only.
  Object.assign(require('../package.json'), { libraryIntegrations: false, accountIntegrations: true });
  const steam = [3, 4, 7].map((i, j) => ({
    ...games[i],
    appId: i + 1,
    state: j === 2 ? 'available' : 'installed',
    bytes: j === 2 ? undefined : (j + 1) * 320 * 1024 ** 2,
    runtime: j === 2 ? undefined : 'proton',
  }));
  const products = [0, 5, 11, 2, 1, 6].map((i, j) => ({
    id: games[i].id,
    name: games[i].name,
    key: String(i),
    store: j < 3 ? 'gog' : 'epic',
    portrait: 'cover:' + i,
  }));
  const sizes = Object.fromEntries(
    products.map(({ id, store }, i) => [
      id,
      {
        languages: ['en', 'pl', 'de', 'fr'],
        dlcs: store === 'gog' ? 1 : 0,
        disk: (850 + i * 230) * 1024 ** 2,
        download: (465 + i * 107) * 1024 ** 2,
        expiresAt: Date.now() + 3600000,
        addons: store === 'gog' ? [{ '*': { disk: 320 * 1024 ** 2, download: 180 * 1024 ** 2 } }] : [],
      },
    ])
  );
  const account = { connected: true, remembered: true, name: 'Rift Explorer', synced: Date.now() };
  const handle = ipcMain.handle.bind(ipcMain);
  const handlers = {
    'artwork:local': (_, id) => ({ poster: images[Number(id.split('-')[1])] }),
    'steam-library:list': (_, rev) =>
      rev === 1
        ? null
        : {
            revision: 1,
            offline: [],
            failed: 0,
            games: steam,
            account: {
              id: 'demo',
              configured: true,
              remembered: true,
              status: 'online',
              syncedAt: Date.now(),
            },
          },
    'steam-library:cover': (_, id) => images[id - 1],
    'steam-library:estimate': () => null,
    'stores:list': () => ({
      enabled: true,
      revision: 1,
      accounts: { gog: account, epic: account },
      games: products,
      estimates: sizes,
      jobs: [],
    }),
    'stores:cover': (_, id) => images[Number(products.find((p) => p.id === id).key)],
    'stores:estimate': (_, id) => sizes[id],
    'stores:info': (_, id) => sizes[id],
    'stores:command': ({ sender }, id, action) => {
      const item = products.find((p) => p.id === id);
      assert.equal(item.store, 'epic');
      assert.equal(action, 'install');
      // Still captures use a fixed progress value and leave no timer running across reloads.
      const recording = process.env.WINERIFT_RECORD === '1';
      let percent = recording ? 0 : 56;
      function update() {
        if (sender.isDestroyed()) return;
        sender.send('stores:changed', false, [
          { id, name: item.name, state: 'running', action, progress: { percent, speed: 48 } },
        ]);
        percent += 2;
        if (recording && percent < 100) setTimeout(update, 350);
      }
      update();
    },
    'wizard:detect-runtimes': () => [
      { label: 'Proton 10', path: '/demo/proton' },
      { label: 'Wine', path: '/demo/wine' },
    ],
  };
  ipcMain.handle = (key, fn) => {
    if (key === 'privacy:get')
      return handle(key, async (...args) => ({ ...(await fn(...args)), root: '/home/demo/Games' }));
    if (key.startsWith('stores:') || key.startsWith('steam-library:'))
      return handle(
        key,
        handlers[key] ||
          (() => {
            throw Error('Unexpected demo action: ' + key);
          })
      );
    return handle(key, handlers[key] || fn);
  };
  return [8, 9, 10].map((i) => games[i]);
};
