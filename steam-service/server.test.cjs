const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createService } = require('./server.cjs');

const id = '76561198000000001';
const issuer = 'https://steamcommunity.com/openid/login';
const start = Date.parse('2026-10-01T00:00:00Z');
const type = { 'content-type': 'application/x-www-form-urlencoded' };
function assertion() {
  return new URLSearchParams({
    'openid.ns': 'http://specs.openid.net/auth/2.0',
    'openid.mode': 'id_res',
    'openid.op_endpoint': issuer,
    'openid.claimed_id': 'https://steamcommunity.com/openid/id/' + id,
    'openid.identity': 'https://steamcommunity.com/openid/id/' + id,
    'openid.return_to': 'http://127.0.0.1:40123/openid/' + 'a'.repeat(64),
    'openid.response_nonce': '2026-10-01T00:00:00Zexample',
    'openid.assoc_handle': 'example',
    'openid.signed': 'op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle,signed',
    'openid.sig': 'mocked',
  });
}
async function connect(t, limit) {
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
  return {
    state,
    endpoint,
    post,
    sign: (p = assertion()) => post('/v1/session', p, type),
    games: (token) => post('/v1/games', undefined, { Authorization: 'Bearer ' + token }),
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
    ['mode', 'cancel'],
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
    (await post('/v1/session', assertion(), { ...type, origin: 'https://example.org' })).status,
    400
  );
  assert.equal((await post('/v1/session', 'x'.repeat(12500), type)).status, 413);
  assert.equal((await post('/v1/session', '{}', { 'content-type': 'application/json' })).status, 400);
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
