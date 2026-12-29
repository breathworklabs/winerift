const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { registerStores } = require('./store-ipc.cjs');
const { identity, epicLibrary, artUrl, gogLibrary } = require('./store-catalog.cjs');
const { loginCode, progress, provider, save, tools } = require('./store-tools.cjs');
const { install, verifyTarget, downloadArgs } = require('./store-install.cjs');
const epic = {
  app_name: 'Orbit',
  app_title: 'Orbit',
  metadata: { keyImages: [{ type: 'Thumbnail', url: 'https://cdn.epicgames.com/test.png' }] },
  asset_infos: { Windows: "GameAsset(build_version='v1')" },
};
const [item] = epicLibrary([epic]);
async function fixture(t, options = {}) {
  const dir = await fs.mkdtemp('/tmp/wr-store-test-');
  t.after(() => fs.rm(dir, { force: true, recursive: true }));
  const handlers = {};
  const calls = [];
  const opts = {
    app: { getPath: () => dir },
    ipcMain: { handle: (key, fn) => (handlers[key] = fn) },
    uiText: (a) => a,
    policy: { accountsEnabled: true, get: () => ({ cache: true, restricted: false }) },
    gate: { write: (fn) => fn },
    readLibrary: async () => ({ games: [] }),
    notify: () => {},
    verifyGameStopped: async () => true,
    provider: (_root, k) => ({
      config: path.join(dir, k),
      restore: async () => {},
      clearCache: async () => {},
      forget: async function () {
        this.user = null;
      },
      async run(args) {
        calls.push(args);
        switch (args[0]) {
          case 'auth':
            this.user = { account_id: 'test', displayName: 'Tester', access_token: 'private' };
            return '';
          case 'info':
            return JSON.stringify({
              manifest: { disk_size: 500, download_size: 300 },
              game: { version: 'v1' },
            });
          case 'list':
            return JSON.stringify([epic, { ...epic, app_name: 'Second' }]);
          case 'launch':
            return JSON.stringify({
              game_directory: path.join(dir, 'game'),
              game_parameters: ['-test'],
              egl_parameters: ['-AUTH_PASSWORD=fixture', '-epicovt=' + path.join(dir, 'epic/tmp/token.ovt')],
            });
          default:
            return '';
        }
      },
    }),
    ...options,
  };
  const stores = registerStores(opts);
  const call = (key, ...params) => handlers['stores:' + key]({}, ...params);
  const wait = async (fn) => {
    for (let i = 0; i < 100; i++) {
      const s = await call('list');
      if (fn(s)) return s;
      await delay(8);
    }
    throw Error('queue timeout');
  };
  return { dir, opts, call, wait, calls, stores };
}
test('store identities, Epic version data and artwork boundaries', () => {
  assert.notEqual(identity('epic', '101').id, identity('gog', '101').id);
  for (const bad of ['../other', '--version', 'a/b', '', '0']) assert.throws(() => identity('gog', bad));
  assert.throws(() => identity('epic', '--help'));
  assert.equal(item.version, 'v1');
  assert.equal(artUrl('epic', 'https://epicgames.com.example.org/a'), undefined);
  assert.equal(artUrl('gog', '//images.gog.com/a'), 'https://images.gog.com/a');
  assert.equal(epicLibrary([{ app_name: 'External', app_title: 'External' }])[0].unsupported, true);
});
test('GOG paginates owned games, isolates bearer and keeps missing metadata', async () => {
  const games = await gogLibrary({ user_id: 1, access_token: 'fixture' }, [], async (url, headers) => {
    if (url.includes('galaxy-library')) {
      assert.equal(headers.Authorization, 'Bearer fixture');
      return url.endsWith('page_token=next')
        ? { items: [{ platform_id: 'gog', external_id: 2 }] }
        : {
            items: [
              { platform_id: 'gog', external_id: 1 },
              { platform_id: 'steam', external_id: 7 },
            ],
            next_page_token: 'next',
          };
    }
    assert.equal(headers, undefined);
    if (url.endsWith('/2')) throw Error('offline');
    return {
      game: { vertical_cover: { url_format: 'https://images.gog.com/cover{formatter}.{ext}' } },
      title: { '*': 'Title' },
    };
  });
  assert.equal(games.length, 2);
  assert.equal(games.find((g) => g.key === '1').portrait, 'https://images.gog.com/cover.jpg');
  assert.equal(games.find((g) => g.key === '2').name, 'GOG #2');
  await assert.rejects(
    gogLibrary({ user_id: 1, access_token: 'fixture' }, [], async () => ({
      items: [],
      next_page_token: 'loop',
    }))
  );
});
test('sign-in formats, CLI progress and pinned tools reject altered downloads', async (t) => {
  const { dir } = await fixture(t);
  assert.equal(loginCode('epic', '{"authorizationCode":"code_123"}'), 'code_123');
  assert.equal(loginCode('gog', 'https://embed.gog.com/on_login_success?code=abc123'), 'abc123');
  assert.throws(() => loginCode('gog', 'https://example.com/?code=abc123'));
  assert.deepEqual(progress('Progress: 50.5% (1/2), ETA: 00:03:02'), { percent: 50.5, eta: '00:03:02' });
  assert.deepEqual(progress('+ Download\t- 11.04 MiB/s'), { speed: 11.04 });
  await save(path.join(dir, 'tools', 'epic-' + tools.epic.version), 'incorrect');
  await assert.rejects(provider(dir, 'epic', {}).run(['--version']), /Połącz/);
});
test('restricted builds refuse all provider activity', async (t) => {
  const { call, calls } = await fixture(t, {
    policy: { accountsEnabled: false, get: () => ({ restricted: true }) },
  });
  assert.equal((await call('list')).enabled, false);
  await assert.rejects(call('account', 'epic', 'open'));
  assert.deepEqual(calls, []);
});
test('queue is serial, pauses and resumes, never sends auth in snapshots, disconnect removes catalog', async (t) => {
  const started = [];
  const { call, wait, dir } = await fixture(t, {
    install: async ({ job, signal, report }) => {
      started.push(job.entry.key);
      report({ percent: 30 });
      if (started.length === 1) await delay(5000, null, { signal });
    },
  });
  await call('account', 'epic', 'login', 'abc123');
  const snapshot = await call('list');
  assert.doesNotMatch(JSON.stringify(snapshot), /private|abc123/);
  const second = snapshot.games[1].id;
  await call('command', item.id, 'install');
  await call('command', second, 'install');
  assert.deepEqual(started, ['Orbit']);
  await call('command', item.id, 'pause');
  await wait((s) => s.jobs.length === 1 && s.jobs[0].state === 'paused');
  await call('command', item.id, 'resume');
  await wait((s) => !s.jobs.length);
  assert.deepEqual(started, ['Orbit', 'Second', 'Orbit']);
  await call('account', 'epic', 'disconnect');
  assert.deepEqual((await call('list')).games, []);
  await assert.rejects(fs.access(path.join(dir, 'stores/epic/owned.json')));
  await assert.rejects(call('command', item.id, 'install'));
});
test('Epic launch uses fresh arguments, cleans ownership file, unregisters without deleting game files', async (t) => {
  const { dir, stores, call, calls } = await fixture(t);
  await call('account', 'epic', 'login', 'abc123');
  const game = {
    id: item.id,
    store: { ...item, language: 'pl' },
    installDir: path.join(dir, 'game'),
    firejail: { enabled: true, privateDir: dir, network: true },
    executable: path.join(dir, 'game/game.exe'),
  };
  await fs.mkdir(game.installDir);
  await fs.writeFile(game.executable, 'fixture');
  await fs.mkdir(path.join(dir, 'epic/tmp'), { recursive: true });
  await fs.writeFile(path.join(dir, 'epic/tmp/token.ovt'), 'temporary');
  const args = await stores.launch(game);
  assert.equal(args[1], '-AUTH_PASSWORD=fixture');
  const ownership = args[2].slice(9);
  assert.equal(await fs.readFile(ownership, 'utf8'), 'temporary');
  await stores.release(game.id);
  await assert.rejects(fs.access(ownership));
  const cleanup = await stores.removing(game, true);
  await cleanup();
  assert.ok(calls.at(-1).includes('--keep-files'));
  await fs.access(game.executable);
  await fs.rename(game.installDir, path.join(dir, 'other'));
  await fs.symlink('other', game.installDir);
  await assert.rejects(verifyTarget(game));
});
test('repair and update preserve dedicated directories and DLC choices', () => {
  const epicArgs = downloadArgs(item, '/games/Orbit/game', 'repair', { dlcs: true });
  assert.ok(epicArgs.includes('--with-dlcs'));
  assert.equal(epicArgs[1], 'repair');
  const gog = downloadArgs(identity('gog', '123'), '/games/Test/game', 'install', {
    language: 'pl',
    dlcs: false,
  });
  assert.deepEqual(gog, [
    'update',
    '123',
    '--platform',
    'windows',
    '--path',
    '/games/Test/game',
    '--lang',
    'pl',
    '--skip-dlcs',
  ]);
});

test('interrupted jobs reopen paused and require an explicit retry', async (t) => {
  const { opts, call, wait, dir } = await fixture(t, {
    install: async () => {
      throw Error('disk unavailable');
    },
  });
  await call('account', 'epic', 'login', 'abc123');
  await call('command', item.id, 'install');
  await wait((s) => s.jobs[0]?.state === 'failed');
  const data = await fs.readFile(path.join(dir, 'stores/queue.json'), 'utf8');
  assert.doesNotMatch(data, /private|abc123/);
  registerStores(opts);
  assert.equal((await call('list')).jobs[0].state, 'paused');
  await call('command', item.id, 'cancel');
  assert.equal((await call('list')).jobs.length, 0);
});

test('covers persist across sessions without catalog cache, coalesce and remain available locally', async (t) => {
  const { opts, call, dir } = await fixture(t, {
    policy: { accountsEnabled: true, get: () => ({ cache: false }) },
    readLibrary: async () => ({ games: [{ id: item.id, store: item }] }),
  });
  const bytes = await fs.readFile(path.join(__dirname, '../public/icon.png'));
  let requests = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    requests++;
    await delay(20);
    return new Response(bytes);
  });
  await call('account', 'epic', 'login', 'abc123');
  const portrait = () => call('cover', item.id, 'portrait');
  const [a, b] = await Promise.all([portrait(), call('cover', item.id, 'header')]);
  assert.match(a, /^data:image\/png/);
  assert.equal(a, b);
  assert.equal(requests, 1);
  await assert.rejects(fs.access(path.join(dir, 'stores/epic/owned.json')));
  const restarted = registerStores(opts);
  assert.equal(await portrait(), a);
  await call('account', 'epic', 'login', 'abc123');
  assert.equal(await portrait(), a);
  await call('account', 'epic', 'disconnect');
  assert.equal(await portrait(), a);
  await restarted.clear();
  assert.equal(await portrait(), null);
  assert.equal(requests, 1);
  await call('account', 'epic', 'login', 'abc123');
  assert.equal(await portrait(), a);
  assert.equal(requests, 2);
});

test('language-only GOG packages and selected add-ons count towards free space before download', async (t) => {
  const { installSize, defaultLanguage } = await import('../src/installSize.ts');
  const info = {
    disk: 0,
    download: 0,
    languages: ['en-US'],
    languagesSize: { 'en-US': { disk: 11588611889, download: 7560817461 } },
    addons: [{ '*': { disk: 5, download: 3 }, 'en-US': { disk: 4, download: 1 } }],
    dlcs: 1,
  };
  const language = defaultLanguage(info, 'pl');
  assert.equal(language, 'en-US');
  assert.deepEqual(installSize(info, language), { disk: 11588611889, download: 7560817461 });
  assert.deepEqual(installSize(info, language, info.addons), { disk: 11588611898, download: 7560817465 });
  const { dir } = await fixture(t);
  const store = { ...identity('gog', '222'), language, dlcs: true };
  const profile = { id: store.id, store, firejail: { privateDir: dir }, installDir: path.join(dir, 'game') };
  await fs.mkdir(profile.installDir);
  const job = { entry: store, action: 'install', profile };
  for (const table of [info.addons[0], info.languagesSize]) {
    table[language].disk = Number.MAX_SAFE_INTEGER - 2 ** 35;
    await assert.rejects(
      install({
        job,
        services: { readLibrary: async () => ({ games: [] }) },
        signal: new AbortController().signal,
        inspectGame: async () => info,
      }),
      /Za mało miejsca/
    );
    assert.equal(job.started, undefined);
    table[language].disk = 1;
  }
});

test('size estimates reuse the on-disk result and explicit clearing removes it', async (t) => {
  const { call, calls, opts } = await fixture(t, {
    policy: { accountsEnabled: true, get: () => ({ cache: false }) },
  });
  const login = () => call('account', 'epic', 'login', 'abc123');
  await login();
  assert.equal((await call('estimate', item.id)).disk, 500);
  const again = registerStores(opts);
  await login();
  assert.equal((await call('list')).estimates[item.id].disk, 500);
  assert.equal((await call('estimate', item.id)).download, 300);
  assert.equal(calls.filter((args) => args[0] === 'info').length, 1);
  await again.clear();
  assert.deepEqual((await call('list')).estimates, {});
  assert.equal((await call('estimate', item.id)).disk, 500);
  assert.equal(calls.filter((args) => args[0] === 'info').length, 2);
});

test('the initial store catalog reads only valid, current sizes and never includes account extras', async (t) => {
  const { call, calls, dir } = await fixture(t);
  const cache = path.join(dir, 'stores/epic/sizes', item.id + '.json');
  const now = Date.now();
  const write = (override) =>
    save(
      cache,
      JSON.stringify({
        disk: 550,
        download: 200,
        version: 'v1',
        checked: now,
        addons: [{ hidden: 'private' }],
        ...override,
      })
    );
  const refresh = async () => {
    await call('account', 'epic', 'sync');
    return (await call('list')).estimates;
  };
  await call('account', 'epic', 'login', 'abc123');
  for (const invalid of [
    { checked: now - 7 * 86400000 },
    { version: 'v0' },
    { disk: -1 },
    { languagesSize: { pl: null } },
    { languagesSize: { pl: { disk: '123' } } },
    { languagesSize: { 'en-US': { disk: 700, token: 'private' } } },
    { checked: now + 60000 },
  ]) {
    await write(invalid);
    assert.deepEqual(await refresh(), {});
  }
  await write({});
  const found = await refresh();
  assert.deepEqual(Object.keys(found), [item.id]);
  assert.equal(found[item.id].disk, 550);
  assert.equal(found[item.id].download, 200);
  assert.equal(found[item.id].expiresAt, now + 7 * 86400000);
  assert.equal(found[item.id].addons, undefined);
  assert.equal(calls.filter(([what]) => what === 'info').length, 0);
  await call('account', 'epic', 'disconnect');
  assert.deepEqual((await call('list')).estimates, {});
});

test('a foreground action can preempt a background size check without concurrent tool sessions', async (t) => {
  let started;
  const ready = new Promise((resolve) => {
    started = resolve;
  });
  let running = false;
  const { call } = await fixture(t, {
    provider: () => ({
      user: { account_id: 'user' },
      restore: async () => {},
      clearCache: async () => {},
      async run(args, { signal } = {}) {
        if (args[0] === 'list') return JSON.stringify([epic]);
        if (signal) {
          running = true;
          started();
          try {
            await delay(5000, null, { signal });
          } finally {
            running = false;
          }
        }
        assert.equal(running, false);
        return JSON.stringify({ manifest: { disk_size: 200 }, game: { version: 'v1' } });
      },
    }),
  });
  await call('account', 'epic', 'sync');
  const pending = call('estimate', item.id);
  await ready;
  assert.equal((await call('info', item.id)).disk, 200);
  assert.deepEqual(await pending, { deferred: true });
});

test('a size lookup handles a newer manifest or an omitted version without repeated network calls', async (t) => {
  let checks = 0;
  const { call, opts } = await fixture(t, {
    provider: () => ({
      user: { account_id: 'test' },
      restore: async () => {},
      async run([action, key]) {
        if (action === 'list') return JSON.stringify([epic, { ...epic, app_name: 'Second' }]);
        assert.equal(action, 'info');
        checks++;
        return JSON.stringify({
          manifest: { disk_size: 500 },
          game: key === 'Orbit' ? { version: 'v2' } : {},
        });
      },
    }),
  });
  await call('account', 'epic', 'sync');
  const second = identity('epic', 'Second').id;
  assert.equal((await call('estimate', item.id)).version, 'v2');
  assert.equal((await call('estimate', second)).version, 'v1');
  registerStores(opts);
  const restored = await call('list');
  assert.equal(restored.estimates[item.id].version, 'v2');
  assert.equal(restored.estimates[second].version, 'v1');
  for (const id of [item.id, second]) {
    assert.equal((await call('estimate', id)).disk, 500);
    assert.equal((await call('info', id)).disk, 500);
  }
  assert.equal(checks, 2);
});

test('an account shares details between cards and installer across restarts and supports explicit refresh and invalidation', async (t) => {
  let infoCalls = 0,
    version = 'v1',
    owner = 'player-a',
    fail = false;
  const { call, opts, dir } = await fixture(t, {
    provider: () => ({
      get user() {
        return { account_id: owner };
      },
      restore: async () => {},
      clearCache: async () => {},
      forget: async () => {},
      async run([action]) {
        if (action === 'list')
          return JSON.stringify([{ ...epic, asset_infos: { Windows: { build_version: version } } }]);
        assert.equal(action, 'info');
        infoCalls++;
        if (fail) throw Error('offline');
        return JSON.stringify({
          manifest: { disk_size: 500, download_size: 300 },
          game: { version, owned_dlc: ['a', 'b'], private: 'do-not-store' },
        });
      },
    }),
  });
  await call('account', 'epic', 'sync');
  const cards = await Promise.all([call('estimate', item.id), call('estimate', item.id)]);
  assert.equal(cards[0].disk, 500);
  assert.equal(cards[1].download, 300);
  assert.equal(cards[0].dlcs, undefined);
  assert.equal((await call('info', item.id)).dlcs, 2);
  assert.equal(infoCalls, 1);
  registerStores(opts);
  const estimates = (await call('list')).estimates;
  assert.equal(estimates[item.id].disk, 500);
  assert.equal(estimates[item.id].download, 300);
  assert.equal(estimates[item.id].dlcs, undefined);
  assert.ok(estimates[item.id].expiresAt > Date.now());
  const cached = await call('info', item.id);
  assert.equal(cached.dlcs, 2);
  assert.equal(infoCalls, 1);
  const root = path.join(dir, 'stores/epic/details');
  const files = await fs.readdir(root);
  assert.equal(files.length, 1);
  assert.doesNotMatch(await fs.readFile(path.join(root, files[0]), 'utf8'), /player-a|do-not-store/);
  version = 'v2';
  await call('account', 'epic', 'sync');
  assert.deepEqual((await call('list')).estimates, {});
  const [updated, mirror] = await Promise.all([call('info', item.id), call('info', item.id)]);
  assert.equal(updated.version, 'v2');
  assert.deepEqual(updated, mirror);
  assert.equal(infoCalls, 2);
  version = 'v3';
  assert.equal((await call('info', item.id, true)).version, 'v3');
  assert.equal(infoCalls, 3);
  registerStores(opts);
  assert.equal((await call('list')).games[0].version, 'v3');
  assert.equal((await call('info', item.id)).version, 'v3');
  fail = true;
  await assert.rejects(call('info', item.id, true), /offline/);
  assert.equal((await call('info', item.id)).version, 'v3');
  assert.equal(infoCalls, 4);
  fail = false;
  owner = 'player-b';
  registerStores(opts);
  assert.equal((await call('list')).games.length, 0);
  await call('account', 'epic', 'sync');
  assert.deepEqual((await call('list')).estimates, {});
  await call('info', item.id);
  assert.equal(infoCalls, 5);
  await call('account', 'epic', 'disconnect');
  await assert.rejects(fs.access(root), { code: 'ENOENT' });
});

test('GOG sync stores language and DLC estimates and reuses them for installation', async (t) => {
  const game = identity('gog', '222');
  t.mock.method(global, 'fetch', async (url) => {
    if (String(url).startsWith('https://galaxy-library.gog.com/'))
      return Response.json({ items: [{ platform_id: 'gog', external_id: game.key }] });
    assert.match(String(url), /gamesdb.gog.com/);
    return Response.json({
      title: { '*': 'Test' },
      game: { background: { url_format: 'https://images.gog.com/t.jpg' } },
    });
  });
  let count = 0;
  const { call, opts } = await fixture(t, {
    readLibrary: async () => ({ games: [{ id: game.id, store: game }] }),
    provider: () => ({
      user: { user_id: 123 },
      restore: async () => {},
      clearCache: async () => {},
      async run([action]) {
        if (action === 'auth') return JSON.stringify({ user_id: 123, access_token: 'private' });
        assert.equal(action, 'info');
        count++;
        return JSON.stringify({
          folder_name: 'Test',
          buildId: '12345',
          size: { '*': { disk_size: 100 }, pl: { disk_size: 40 } },
          languages: ['pl', 'en'],
          dlcs: [{ size: { pl: { disk_size: 25 } } }],
        });
      },
    }),
  });
  await call('account', 'gog', 'sync');
  const again = registerStores(opts);
  const warm = (await call('list')).estimates[game.id];
  assert.equal(warm.disk, 100);
  assert.equal(warm.languagesSize.pl.disk, 40);
  assert.equal(warm.addons, undefined);
  assert.equal(count, 1);
  const estimated = await call('estimate', game.id);
  assert.equal(estimated.languagesSize.pl.disk, 40);
  const info = await call('info', game.id);
  assert.equal(info.addons[0].pl.disk, 25);
  assert.deepEqual(info.languages, ['pl', 'en']);
  assert.equal(info.version, '12345');
  assert.equal(count, 1);
  await again.clear();
  assert.equal((await call('info', game.id)).dlcs, 1);
  assert.equal(count, 2);
});
