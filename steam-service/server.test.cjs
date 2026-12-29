const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { generateKeyPairSync } = require('node:crypto');
const { proofKey } = require('../electron/steam-proof.cjs');
const newProof = () => proofKey(generateKeyPairSync('ed25519').privateKey);
const { createService } = require('./server.cjs');

const id = '76561198000000001';
const issuer = 'https://steamcommunity.com/openid/login';
const start = Date.parse('2026-10-01T00:00:00Z');
const type = { 'content-type': 'text/plain' };
function assertion() {
  return new URLSearchParams({
    'openid.ns': 'http://specs.openid.net/auth/2.0',
    'openid.mode': 'id_res',
    'openid.op_endpoint': issuer,
    'openid.claimed_id': 'https://steamcommunity.com/openid/id/' + id,
    'openid.identity': 'https://steamcommunity.com/openid/id/' + id,
    'openid.return_to': 'CALLBACK',
    'openid.response_nonce': '2026-10-01T00:00:00Zexample',
    'openid.assoc_handle': 'example',
    'openid.signed': 'op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle,signed',
    'openid.sig': 'mocked',
  });
}
async function connect(t, limit, railway = false, file, domains) {
  const state = {
    hits: [],
    clock: start,
    ok: true,
    upstream: {
      response: {
        game_count: 1,
        games: [{ appid: 42, name: 'Act 1', playtime_forever: 72, rtime_last_played: 123, other: 'unused' }],
      },
    },
  };
  const service = createService({
    key: 'fixture-key',
    secret: 's'.repeat(32),
    now: () => state.clock,
    limit,
    railway,
    domains,
    file,
    request: async (url, options) => {
      state.hits.push({ url: new URL(url), options });
      if (url === issuer)
        return new Response('ns:http://specs.openid.net/auth/2.0\nis_valid:' + state.ok + '\r\n', {
          status: state.issuerStatus || 200,
        });
      if (state.fail) throw Error('Simulated outage');
      return Response.json(state.upstream, { status: state.status || 200 });
    },
  });
  service.listen(0, '127.0.0.1');
  await once(service, 'listening');
  t.after(() => {
    service.close();
    service.closeAllConnections();
  });
  const endpoint = 'http://127.0.0.1:' + service.address().port;
  const post = (path, body, headers) => fetch(endpoint + path, { method: 'POST', body, headers });
  const device = newProof();
  const auth = (action, body, who = device) => {
    const route = '/v1/login/' + action;
    return post(route, body, who.headers(endpoint, route, { body }, undefined, state.clock));
  };
  async function begin(who = device) {
    const first = await auth('start', undefined, who);
    if (!first.ok) return { first };
    const { ticket } = await first.json();
    const redirect = await fetch(endpoint + '/openid/start/' + ticket, { redirect: 'manual' });
    assert.equal(redirect.status, 303);
    const cb = new URL(redirect.headers.get('location')).searchParams.get('openid.return_to');
    const cookie = redirect.headers.get('set-cookie').split(';')[0];
    const complete = (p = assertion(), value = cookie) => {
      const params = new URLSearchParams(p);
      if (params.get('openid.return_to') === 'CALLBACK') params.set('openid.return_to', cb);
      return fetch(cb + '?' + params, { headers: { cookie: value }, redirect: 'manual' });
    };
    return { ticket, cb, cookie, complete, poll: () => auth('poll', ticket, who) };
  }
  async function sign(p, who) {
    const flow = await begin(who);
    if (flow.first) return flow.first;
    await flow.complete(p);
    return flow.poll();
  }
  const signedGames = (token, who = device) => {
    const headers = { Authorization: 'Bearer ' + token };
    return { ...headers, ...who.headers(endpoint, '/v1/games', { headers }, undefined, state.clock) };
  };
  return {
    device,
    auth,
    begin,
    signedGames,
    service,
    state,
    endpoint,
    post,
    sign,
    games: (token, who) => post('/v1/games', undefined, signedGames(token, who)),
  };
}
test('verified identity determines the library, upstream receives no user credentials and responses contain no keys', async (t) => {
  const { endpoint, state, post, sign, games } = await connect(t);
  assert.equal((await fetch(endpoint + '/health')).status, 200);
  assert.equal((await post('/v1/games')).status, 401);
  const session = await sign();
  assert.equal(session.status, 200);
  const data = await session.json();
  assert.equal(data.id, id);
  assert.deepEqual(Object.keys(data).sort(), ['id', 'token']);
  assert.equal(state.hits[0].options.body.get('openid.mode'), 'check_authentication');
  assert.equal(state.hits[0].options.redirect, 'error');
  assert.equal((await sign()).status, 401);
  assert.equal(state.hits.length, 1);
  const library = await games(data.token);
  assert.equal(library.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await library.json(), {
    visibility: 'public',
    games: [{ appId: 42, name: 'Act 1', minutes: 72, lastPlayed: 123 }],
  });
  const { url } = state.hits[1];
  assert.equal(url.origin, 'https://api.steampowered.com');
  assert.equal(url.pathname, '/IPlayerService/GetOwnedGames/v1/');
  assert.equal(url.searchParams.get('steamid'), id);
  assert.equal(url.searchParams.get('key'), 'fixture-key');
  assert.equal(url.searchParams.get('include_played_free_games'), '1');
  assert.equal((await games(data.token.replace(id, '76561198000000005'))).status, 401);
  state.clock += 91 * 86400000;
  assert.equal((await games(data.token)).status, 401);
  assert.equal(state.hits.length, 2);
});
test('the legacy HTTP identity is treated as signed text and verification still uses HTTPS', async (t) => {
  const { state, sign } = await connect(t);
  const p = assertion();
  for (const field of ['identity', 'claimed_id'])
    p.set('openid.' + field, 'http://steamcommunity.com/openid/id/' + id);
  assert.equal((await sign(p)).status, 200);
  assert.equal(state.hits[0].url.href, issuer);
});
test('rejects incomplete assertions, wrong callback or origin, replay, and Steam rejection', async (t) => {
  const { state, sign, post } = await connect(t);
  for (const [key, value] of [
    ['mode', 'invalid'],
    ['signed', 'claimed_id'],
    ['ns', 'other'],
    ['response_nonce', '2025-10-01T00:00:00Zold'],
    ['return_to', 'http://127.0.0.1:80/elsewhere'],
    ['op_endpoint', 'https://example.org/login'],
    ['identity', 'https://steamcommunity.com/openid/id/76561198000000002'],
    ['sig', ''],
  ]) {
    const p = assertion();
    p.set('openid.' + key, value);
    assert.equal((await sign(p)).status, 401, key);
  }
  const duplicate = assertion();
  duplicate.append('openid.identity', duplicate.get('openid.identity'));
  assert.equal((await sign(duplicate)).status, 401);
  assert.equal(
    (await post('/v1/login/start', undefined, { ...type, origin: 'https://example.org' })).status,
    400
  );
  assert.equal((await post('/v1/login/poll', 'x'.repeat(12500), type)).status, 413);
  assert.equal((await post('/v1/session', '{}', { 'content-type': 'application/json' })).status, 404);
  assert.equal(state.hits.length, 0);
  state.ok = false;
  assert.equal((await sign()).status, 401);
  state.issuerStatus = 503;
  assert.equal((await sign()).status, 503);
});
test('empty and private libraries are distinct from rate limits, unavailable and malformed responses', async (t) => {
  const { state, sign, games } = await connect(t);
  const { token } = await (await sign()).json();
  state.upstream = { response: {} };
  assert.deepEqual(await (await games(token)).json(), { visibility: 'private', games: [] });
  state.upstream = { response: { game_count: 0 } };
  assert.deepEqual(await (await games(token)).json(), { visibility: 'public', games: [] });
  for (const payload of [
    null,
    [],
    { game_count: 20 },
    { games: [{ appid: '11' }], game_count: 1 },
    { game_count: 1, games: [] },
  ]) {
    state.upstream = { response: payload };
    assert.equal((await games(token)).status, 502);
  }
  state.status = 429;
  assert.equal((await games(token)).status, 429);
  state.status = 403;
  assert.equal((await games(token)).status, 503);
  state.fail = true;
  assert.deepEqual(await (await games(token)).json(), { error: 'unavailable' });
});
test('the service requires operator configuration and caps requests', async (t) => {
  assert.throws(() => createService({ key: 'test', secret: 'short' }));
  assert.throws(() => createService({ secret: 's'.repeat(32) }));
  const { state, sign, games } = await connect(t, 1);
  const { token } = await (await sign()).json();
  assert.equal((await games(token)).status, 429);
  state.clock += 60000;
  assert.equal((await games(token)).status, 200);
});
test('60 requests per IP in a rolling minute, health remains available', async (t) => {
  const { state, post, endpoint } = await connect(t);
  state.clock += 59000;
  for (let i = 0; i < 60; i++) assert.equal((await post('/v1/games')).status, 401);
  state.clock += 1000;
  assert.equal((await post('/v1/games')).status, 429);
  assert.equal((await fetch(endpoint + '/health')).status, 200);
  state.clock += 59000;
  assert.equal((await post('/v1/games')).status, 401);
  assert.equal(state.hits.length, 0);
});
test('Railway throttles 20 sign-in attempts per edge IP, including malformed assertions', async (t) => {
  const { state, post } = await connect(t, undefined, true);
  const attempt = (ip) => post('/v1/login/start', '', { ...type, 'x-real-ip': ip });
  assert.equal((await attempt('invalid')).status, 400);
  for (let i = 0; i < 20; i++) assert.equal((await attempt('192.0.2.1')).status, 401);
  assert.equal((await attempt('192.0.2.1')).status, 429);
  assert.equal((await attempt('2001:db8::1')).status, 401);
  state.clock += 60000;
  assert.equal((await attempt('192.0.2.1')).status, 401);
  assert.equal(state.hits.length, 0);
});
test('refresh cap follows the verified account across sessions and resets after 60 seconds', async (t) => {
  const { state, sign, games } = await connect(t);
  async function session(n, user, who) {
    const p = assertion();
    p.set('openid.response_nonce', '2026-10-01T00:00:00Z' + n);
    for (const field of ['identity', 'claimed_id'])
      p.set('openid.' + field, 'https://steamcommunity.com/openid/id/' + user);
    return (await (await sign(p, who)).json()).token;
  }
  const first = await session(1, id);
  state.clock++;
  const alternate = newProof();
  const second = await session(2, id, alternate);
  const other = await session(3, '76561198000000002', alternate);
  for (let i = 0; i < 10; i++) assert.equal((await games(first)).status, 200);
  assert.equal((await games(second, alternate)).status, 429);
  assert.equal(state.hits.length, 13);
  assert.equal((await games(other, alternate)).status, 200);
  state.clock += 60000;
  assert.equal((await games(second, alternate)).status, 200);
});
function unique(n, user = id) {
  const p = assertion();
  p.set('openid.response_nonce', '2026-10-01T00:00:00Z' + n);
  for (const field of ['identity', 'claimed_id'])
    p.set('openid.' + field, 'https://steamcommunity.com/openid/id/' + user);
  return p;
}
test('signed request integrity, clock skew, nonce replay and token binding', async (t) => {
  const { state, post, device, endpoint, signedGames, games, sign } = await connect(t);
  const body = 'a'.repeat(64),
    path = '/v1/login/poll';
  const headers = device.headers(endpoint, path, { body }, undefined, state.clock);
  assert.equal((await post(path, body, type)).status, 401);
  assert.equal((await post(path, 'b'.repeat(64), headers)).status, 401);
  state.clock += 61000;
  assert.equal((await post(path, body, headers)).status, 401);
  state.clock = start + 62000;
  assert.equal(state.hits.length, 0);
  const token = (await (await sign()).json()).token;
  const second = newProof();
  const otherToken = (await (await sign(unique(2), second)).json()).token;
  assert.equal((await games(token, second)).status, 401);
  assert.equal((await games(otherToken)).status, 401);
  const opts = signedGames(token);
  assert.equal(
    (await post('/v1/games', undefined, { ...opts, Authorization: 'Bearer ' + otherToken })).status,
    401
  );
  assert.equal((await post('/v1/games', undefined, opts)).status, 200);
  assert.equal((await post('/v1/games', undefined, opts)).status, 401);
  assert.equal(state.hits.length, 3);
});
test('five installations per account, three accounts per installation, existing bindings can reconnect', async (t) => {
  const { sign } = await connect(t);
  for (let i = 0; i < 5; i++) assert.equal((await sign(unique(i), i ? newProof() : undefined)).status, 200);
  assert.equal((await sign(unique(6), newProof())).status, 429);
  assert.equal((await sign(unique(7))).status, 200);
  for (let i = 2; i <= 4; i++)
    assert.equal((await sign(unique(10 + i, '7656119800000000' + i))).status, i === 4 ? 429 : 200);
});
test('durable quotas, OpenID replay protection and admin block survive restart', async (t) => {
  const { mkdtemp, rm } = require('node:fs/promises');
  const path = require('node:path');
  const dir = await mkdtemp(path.join(require('node:os').tmpdir(), 'steam-guard-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'steam-security.sqlite');
  const first = await connect(t, undefined, false, file);
  const device = first.device;
  const token = (await (await first.sign()).json()).token;
  for (let i = 0; i < 10; i++) assert.equal((await first.games(token)).status, 200);
  await new Promise((resolve) => first.service.close(resolve));
  const second = await connect(t, undefined, false, file);
  assert.equal((await second.sign(assertion(), device)).status, 401);
  assert.equal((await second.games(token, device)).status, 429);
  second.state.clock += 60001;
  assert.equal((await second.games(token, device)).status, 200);
  const admin = (action) =>
    require('node:child_process').execFileSync(
      process.execPath,
      [path.join(__dirname, 'admin.cjs'), action, device.key],
      { env: { RAILWAY_VOLUME_MOUNT_PATH: dir }, encoding: 'utf8' }
    );
  assert.ok(admin('list').includes(device.key));
  admin('block');
  assert.equal((await second.games(token, device)).status, 403);
  assert.equal((await second.sign(unique(2), device)).status, 403);
  admin('unblock');
  assert.equal((await second.games(token, device)).status, 401);
  const next = (await (await second.sign(unique(3), device)).json()).token;
  assert.equal((await second.games(next, device)).status, 200);
  assert.equal((await second.games(token, device)).status, 401);
});
test('daily account budget survives restarts and UTC rollover; logs contain no tokens or SteamIDs', async (t) => {
  const { registry } = require('./security.cjs');
  const dir = await require('node:fs/promises').mkdtemp(
    require('node:path').join(require('node:os').tmpdir(), 'steam-quota-')
  );
  t.after(() => require('node:fs/promises').rm(dir, { recursive: true, force: true }));
  const file = dir + '/test.sqlite',
    events = [];
  let guard = registry(file, (e) => events.push(e));
  const device = newProof().key;
  for (let i = 0; i < 120; i++) guard.refresh(device, 'digest', start + 60001 * Math.floor(i / 10));
  guard.close();
  guard = registry(file, (e) => events.push(e));
  try {
    assert.throws(() => guard.refresh(device, 'digest', start + 3600000), { status: 429 });
    assert.ok(events.some((e) => e.reason === 'daily-limit'));
    assert.ok(events.some((e) => e.reason === 'usage-80-percent'));
    assert.doesNotMatch(JSON.stringify(events), /digest|7656119|Bearer/);
    guard.refresh(device, 'digest', start + 86400000);
  } finally {
    guard.close();
  }
});
test('Railway block list rejects listed keys and revokes old sessions across config changes', async (t) => {
  const { registry } = require('./security.cjs');
  const dir = await require('node:fs/promises').mkdtemp(
    require('node:path').join(require('node:os').tmpdir(), 'steam-block-')
  );
  t.after(() => require('node:fs/promises').rm(dir, { recursive: true, force: true }));
  const file = dir + '/test.sqlite',
    device = newProof().key,
    other = newProof().key;
  assert.throws(() => registry(file, undefined, 'bad-key'), /BLOCKED_INSTALLATIONS/);
  let guard = registry(file);
  const before = guard.register(device, 'account', start, start + 10000);
  const unaffected = guard.register(other, 'account', start, start + 10000);
  guard.close();
  guard = registry(file, undefined, [newProof().key, device].join(', '));
  assert.throws(() => guard.allowed(device, start), { status: 403 });
  assert.throws(() => guard.register(device, 'account', start, start + 10000), { status: 403 });
  guard.allowed(other, start);
  guard.close();
  guard = registry(file);
  guard.allowed(device, start);
  assert.notEqual(guard.binding(device, 'account', start), before);
  assert.equal(guard.binding(other, 'account', start), unaffected);
  guard.close();
});
test('Railway accepts only signed requests for the selected approved host', async (t) => {
  const primary = 'steam.example.org',
    alias = 'demo.up.railway.app';
  const { device, post, state } = await connect(t, undefined, true, undefined, primary + ',' + alias);
  async function attempt(host, signedFor) {
    const path = '/v1/login/start';
    return post(path, undefined, {
      'x-real-ip': '192.0.2.1',
      'x-forwarded-host': host,
      ...device.headers('https://' + signedFor, path, {}, undefined, state.clock),
    });
  }
  assert.equal((await attempt(primary, alias)).status, 401);
  assert.equal((await attempt('unknown.example.org', 'unknown.example.org')).status, 401);
  for (const host of [primary, alias]) {
    const response = await attempt(host, host);
    assert.equal(response.status, 200);
    const { ticket } = await response.json();
    const open = await fetch(response.url.replace('/v1/login/start', '/openid/start/' + ticket), {
      redirect: 'manual',
      headers: { 'x-real-ip': '192.0.2.1', 'x-forwarded-host': host },
    });
    const login = new URL(open.headers.get('location'));
    assert.equal(login.origin + login.pathname, issuer);
    assert.equal(login.searchParams.get('openid.realm'), 'https://' + host + '/');
    assert.equal(login.searchParams.get('openid.return_to'), 'https://' + host + '/openid/return/' + ticket);
    assert.match(open.headers.get('set-cookie'), /HttpOnly; SameSite=Lax; Secure/);
  }
  assert.equal(state.hits.length, 0);
});
test('browser confirmation stays private and only the initiating installation can claim it once', async (t) => {
  const { begin, auth, endpoint, state } = await connect(t);
  const flow = await begin();
  assert.equal((await flow.poll()).status, 202);
  assert.equal((await auth('poll', flow.ticket, newProof())).status, 401);
  assert.equal((await auth('cancel', flow.ticket, newProof())).status, 401);
  assert.equal((await fetch(endpoint + '/openid/start/' + flow.ticket, { redirect: 'manual' })).status, 400);
  assert.equal((await flow.complete(assertion(), 'invalid=1')).status, 400);
  assert.equal(state.hits.length, 0);
  const confirmed = await flow.complete();
  assert.equal(confirmed.status, 303);
  assert.equal(confirmed.headers.get('location'), '/openid/done');
  assert.equal(confirmed.headers.get('referrer-policy'), 'no-referrer');
  assert.match(confirmed.headers.get('set-cookie'), /Max-Age=0/);
  const page = await fetch(endpoint + '/openid/done');
  assert.doesNotMatch(await page.text(), /7656119|Bearer|token|openid\.sig|127\.0\.0\.1/);
  assert.equal((await flow.complete()).status, 400);
  assert.equal((await auth('poll', flow.ticket, newProof())).status, 401);
  const session = await flow.poll();
  assert.equal(session.status, 200);
  assert.equal((await session.json()).id, id);
  assert.equal((await flow.poll()).status, 401);
  assert.equal(state.hits.length, 1);
});
test('expiry, cancellation from either side and late callback never issue a token', async (t) => {
  const { begin, auth, state } = await connect(t);
  const browser = await begin();
  await browser.complete(new URLSearchParams({ 'openid.mode': 'cancel' }));
  assert.deepEqual(await (await browser.poll()).json(), { cancelled: true });
  const desktop = await begin();
  assert.equal((await auth('cancel', desktop.ticket)).status, 200);
  assert.equal((await desktop.complete()).status, 400);
  assert.equal((await desktop.poll()).status, 401);
  const expired = await begin();
  state.clock += 240000;
  assert.equal((await expired.complete()).status, 400);
  assert.equal((await expired.poll()).status, 401);
  assert.equal(state.hits.length, 0);
});
