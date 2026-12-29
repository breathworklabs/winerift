const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { once } = require('node:events');
const { accountStore, serviceOrigin } = require('./steam-auth.cjs');
const { createService } = require('../steam-service/server.cjs');
const id = '76561198000000001';
const endpoint = 'https://steamcommunity.com/openid/login';
function signed(callback) {
  return new URLSearchParams({
    'openid.ns': 'http://specs.openid.net/auth/2.0',
    'openid.mode': 'id_res',
    'openid.op_endpoint': endpoint,
    'openid.claimed_id': 'https://steamcommunity.com/openid/id/' + id,
    'openid.identity': 'https://steamcommunity.com/openid/id/' + id,
    'openid.return_to': callback,
    'openid.response_nonce': new Date().toISOString().split('.')[0] + 'Ztest',
    'openid.assoc_handle': 'handle',
    'openid.signed': 'op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle,signed',
    'openid.sig': 'test',
  });
}
async function profile(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'winerift-auth-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const settings = { cache: true };
  const data = new Map();
  const safeStorage = {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => 'fixture',
    encryptString: (value) => {
      const ref = 'reference-' + data.size;
      data.set(ref, value);
      return Buffer.from(ref);
    },
    decryptString: (buf) => {
      assert.ok(data.has(buf.toString()));
      return data.get(buf.toString());
    },
  };
  return {
    dir,
    settings,
    safeStorage,
    policy: { accountsEnabled: true, get: () => settings },
    address: 'https://example.org',
    open: async (url) => assert.match(url, /^https:\/\/[^/]+\/openid\/start\/[a-f0-9]{64}$/),
    request: async (url, opts) => {
      if (url.endsWith('/v1/login/start')) return Response.json({ ticket: 'a'.repeat(64) });
      if (url.endsWith('/v1/login/cancel')) return Response.json({ cancelled: true });
      if (url.endsWith('/v1/login/poll')) return Response.json({ id, token: 'test-only' });
      assert.equal(opts.headers.Authorization, 'Bearer test-only');
      return Response.json({
        visibility: 'public',
        games: [{ appId: 42, name: 'Example', minutes: 2, lastPlayed: 500 }],
      });
    },
  };
}
test('service callback, service validation, public sync, offline copy and private fallback', async (t) => {
  const base = await profile(t);
  let upstream = {
    game_count: 2,
    games: [
      { appid: 99, name: 'Dawn', playtime_forever: 17, rtime_last_played: 60 },
      { appid: 228980, name: 'Tools' },
    ],
  };
  let checked = 0;
  const service = createService({
    key: 'fixture',
    secret: 'X'.repeat(33),
    request: async (url, opts) => {
      if (url === endpoint) {
        assert.equal(opts.body.get('openid.mode'), 'check_authentication');
        checked++;
        return new Response('is_valid:true\n');
      }
      assert.equal(url.searchParams.get('steamid'), id);
      if (!upstream) throw Error('test offline');
      return Response.json({ response: upstream });
    },
  });
  service.listen(0, '127.0.0.1');
  await once(service, 'listening');
  t.after(() => {
    service.close();
    service.closeAllConnections();
  });
  let browser;
  const open = (url) => {
    browser = (async () => {
      const redirect = await fetch(url, { redirect: 'manual' });
      assert.equal(redirect.status, 303);
      const cookie = redirect.headers.get('set-cookie').split(';')[0];
      const u = new URL(redirect.headers.get('location'));
      assert.equal(u.origin + u.pathname, endpoint);
      assert.equal(u.searchParams.get('openid.mode'), 'checkid_setup');
      assert.equal(
        u.searchParams.get('openid.identity'),
        'http://specs.openid.net/auth/2.0/identifier_select'
      );
      const cb = new URL(u.searchParams.get('openid.return_to'));
      assert.equal(cb.origin + '/', u.searchParams.get('openid.realm'));
      assert.equal(cb.origin, new URL(url).origin);
      assert.match(cb.pathname, /^\/openid\/return\/[a-f0-9]{64}$/);
      const response = await fetch(cb.href + '?' + signed(cb.href), {
        headers: { cookie },
        redirect: 'manual',
      });
      assert.equal(response.status, 303);
      assert.equal(response.headers.get('location'), '/openid/done');
      assert.equal(response.headers.get('cache-control'), 'no-store');
      assert.doesNotMatch(await response.text(), /7656119/);
    })();
    return browser;
  };
  const options = {
    ...base,
    address: 'http://127.0.0.1:' + service.address().port,
    open,
    request: fetch,
  };
  const store = accountStore(options);
  assert.equal((await store.initialize()).account.status, 'local');
  const result = await store.update('connect');
  await browser;
  assert.equal(checked, 1);
  assert.equal(result.account.status, 'public');
  assert.equal(result.account.remembered, true);
  assert.deepEqual(result.owned, [{ appId: 99, name: 'Dawn', playtimeSeconds: 1020, lastPlayed: 60000 }]);
  const authFile = path.join(base.dir, 'steam-session.json'),
    cacheFile = path.join(base.dir, 'steam-owned.json');
  assert.equal((await fs.stat(authFile)).mode & 0o777, 0o600);
  assert.doesNotMatch(await fs.readFile(authFile, 'utf8'), /7656119|fixture|Bearer/);
  assert.equal((await fs.stat(cacheFile)).mode & 0o777, 0o600);
  const other = accountStore({ ...options, address: 'https://example.org' });
  assert.equal((await other.initialize()).account.id, undefined);
  const restored = accountStore(options);
  const saved = await restored.initialize();
  assert.deepEqual(saved.owned, result.owned);
  assert.equal(saved.account.status, 'cached');
  assert.equal(saved.account.syncedAt, result.account.syncedAt);
  upstream = null;
  const offline = await restored.update('sync');
  assert.equal(offline.account.status, 'offline');
  assert.deepEqual(offline.owned, result.owned);
  upstream = {};
  const hidden = await restored.update('sync');
  assert.equal(hidden.account.status, 'private');
  assert.deepEqual(hidden.owned, []);
  await assert.rejects(fs.access(cacheFile));
  const disconnected = await restored.update('disconnect');
  assert.equal(disconnected.account.id, undefined);
  assert.deepEqual(
    (await fs.readdir(base.dir)).filter((name) => !name.startsWith('steam-installation-')),
    []
  );
});
test('malformed or unsupported configuration cannot initiate login', async (t) => {
  const base = await profile(t);
  assert.equal(serviceOrigin('https://example.org/'), 'https://example.org');
  for (const url of [
    'http://example.org',
    'https://user@example.org',
    'https://example.org/service',
    'file:///tmp/notreal',
    'http://localhost:80',
    'broken',
  ]) {
    assert.throws(() => serviceOrigin(url));
    let attempts = 0;
    const store = accountStore({ ...base, address: url, open: async () => attempts++ });
    assert.equal((await store.update('connect')).account.configured, false);
    assert.equal(attempts, 0);
  }
  base.policy.accountsEnabled = false;
  assert.equal((await accountStore(base).update('connect')).account.id, undefined);
});
test('no usable keyring means memory-only credentials, clear removes the offline copy', async (t) => {
  const base = await profile(t);
  const store = accountStore({
    ...base,
    safeStorage: { ...base.safeStorage, getSelectedStorageBackend: () => 'basic_text' },
  });
  const connected = await store.update('connect');
  assert.equal(connected.account.remembered, false);
  assert.equal(connected.account.status, 'public');
  assert.deepEqual(await fs.readdir(base.dir), []);
  const withKeys = accountStore(base);
  assert.equal((await withKeys.update('connect')).account.remembered, true);
  await withKeys.update('clear');
  assert.deepEqual(
    (await fs.readdir(base.dir)).filter((name) => !name.startsWith('steam-installation-')),
    ['steam-session.json']
  );
  base.settings.cache = false;
  await withKeys.update('sync');
  assert.deepEqual(
    (await fs.readdir(base.dir)).filter((name) => !name.startsWith('steam-installation-')),
    ['steam-session.json']
  );
  const offline = accountStore({
    ...base,
    request: async () => {
      throw Error('test outage');
    },
  });
  await offline.initialize();
  assert.deepEqual((await offline.update('sync')).owned, []);
});
test('browser errors and cancelled sign-in leave existing login alone', async (t) => {
  const base = await profile(t);
  const failed = accountStore({
    ...base,
    open: () => {
      throw Error('not available');
    },
  });
  assert.equal((await failed.update('connect')).issue, 'browser');
  const cancelled = accountStore({
    ...base,
    request: async (url, opts) =>
      url.endsWith('/poll') ? Response.json({ cancelled: true }) : base.request(url, opts),
  });
  assert.equal((await cancelled.update('connect')).issue, 'cancelled');
  let started;
  const initiated = new Promise((resolve) => {
    started = resolve;
  });
  let closed = 0;
  const waiting = accountStore({
    ...base,
    request: async (url, opts) => {
      if (url.endsWith('/poll')) {
        started();
        return Response.json({ pending: true });
      }
      if (url.endsWith('/cancel')) closed++;
      return base.request(url, opts);
    },
  });
  const pending = waiting.update('connect');
  await initiated;
  await waiting.update('cancel');
  assert.equal((await pending).issue, 'cancelled');
  assert.equal(closed, 1);
  await accountStore(base).update('connect');
  const swap = accountStore({
    ...base,
    request: async (url, opts) =>
      url.endsWith('/poll') ? Response.json({ cancelled: true }) : base.request(url, opts),
  });
  await swap.initialize();
  const previous = swap.snapshot();
  assert.deepEqual(await swap.update('connect'), { ...previous, issue: 'cancelled' });
});
test('expired login removes stored tokens and stale games, including after restart', async (t) => {
  const base = await profile(t);
  await accountStore(base).update('connect');
  const store = accountStore({ ...base, request: async () => new Response('', { status: 401 }) });
  await store.initialize();
  const result = await store.update('sync');
  assert.equal(result.account.status, 'expired');
  assert.equal(result.account.id, undefined);
  assert.deepEqual(result.owned, []);
  assert.deepEqual(
    (await fs.readdir(base.dir)).filter((name) => !name.startsWith('steam-installation-')),
    []
  );
  assert.equal((await accountStore(base).initialize()).account.status, 'local');
});
test('installation persists encrypted across disconnects, scoped to one server, fails closed on damage', async (t) => {
  const base = await profile(t);
  const keys = [];
  const request = async (url, opts) => {
    keys.push(opts.headers['X-WineRift-Key']);
    return base.request(url, opts);
  };
  const first = accountStore({ ...base, request });
  await first.update('connect');
  await first.update('disconnect');
  const [name] = await fs.readdir(base.dir);
  assert.match(name, /^steam-installation-[0-9a-f]{64}\.bin$/);
  const file = path.join(base.dir, name);
  assert.equal((await fs.stat(file)).mode & 0o777, 0o600);
  assert.match(await fs.readFile(file, 'utf8'), /^reference-/);
  await accountStore({ ...base, request }).update('connect');
  assert.equal(new Set(keys).size, 1);
  await accountStore({ ...base, request, address: 'https://other.example.org' }).update('connect');
  assert.equal(new Set(keys).size, 2);
  await fs.writeFile(file, 'broken');
  assert.equal((await accountStore({ ...base, request }).update('connect')).issue, 'keyring');
  assert.equal(await fs.readFile(file, 'utf8'), 'broken');
});
test('revoked installation clears saved session and cached games', async (t) => {
  const base = await profile(t);
  await accountStore(base).update('connect');
  const store = accountStore({ ...base, request: async () => new Response('', { status: 403 }) });
  const outcome = await store.update('sync');
  assert.equal(outcome.issue, 'blocked');
  assert.equal(outcome.account.id, undefined);
  assert.deepEqual(outcome.owned, []);
  assert.equal((await fs.readdir(base.dir)).length, 1);
});

test('preview allows account sync with Steam Store lookups disabled', async (t) => {
  const base = await profile(t);
  const policy = require('./integrations.cjs').integrations(base.dir, undefined, 0, true, true);
  const store = accountStore({ ...base, policy });
  assert.equal(store.snapshot().account.configured, true);
  const result = await store.update('connect');
  assert.equal(result.account.id, id);
  assert.equal(result.owned[0].appId, 42);
  assert.equal(policy.get().metadata, false);
  await assert.rejects(fs.stat(path.join(base.dir, 'steam-owned.json')), { code: 'ENOENT' });
});
