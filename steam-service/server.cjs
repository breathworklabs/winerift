// Independent Node service. No Steam Web API key, signing secret or server code ships with Electron.
const { openid } = require('./openid.cjs');
const { registry, checkProof, databasePath } = require('./security.cjs');
const http = require('node:http');
const { isIP } = require('node:net');
const { createHmac, timingSafeEqual } = require('node:crypto');
const endpoint = 'https://steamcommunity.com/openid/login';
const ns = 'http://specs.openid.net/auth/2.0';
const ageLimit = 5 * 60 * 1000;
function fail(status = 400) {
  throw Object.assign(new Error('Request rejected'), { status });
}
function principal(params, now, callback) {
  const field = (k) => params.get('openid.' + k);
  const signed = field('signed')?.split(',') || [];
  const id = field('claimed_id')?.match(/^https?:\/\/steamcommunity\.com\/openid\/id\/(7656\d{13})$/)?.[1];
  const time = Date.parse(field('response_nonce')?.slice(0, 20));
  if (
    [...params.keys()].some((k) => !/^openid\.[a-z_]+$/.test(k) || params.getAll(k).length !== 1) ||
    !id ||
    field('ns') !== ns ||
    field('mode') !== 'id_res' ||
    field('op_endpoint') !== endpoint ||
    !field('sig') ||
    field('identity') !== field('claimed_id') ||
    !callback ||
    field('return_to') !== callback ||
    !Number.isFinite(time) ||
    Math.abs(now - time) > ageLimit ||
    ['op_endpoint', 'claimed_id', 'identity', 'return_to', 'response_nonce', 'assoc_handle'].some(
      (k) => !signed.includes(k) || !field(k)
    )
  )
    fail(401);
  return id;
}
async function confirm(params, request) {
  const query = new URLSearchParams(params);
  query.set('openid.mode', 'check_authentication');
  const r = await request(endpoint, {
    method: 'POST',
    body: query,
    redirect: 'error',
    signal: AbortSignal.timeout(9000),
  });
  if (!r.ok) fail(503);
  if (!/^is_valid:true\r?$/m.test(await r.text())) fail(401);
}
async function owned(key, id, request) {
  const url = new URL('https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/');
  url.search = new URLSearchParams({
    key,
    steamid: id,
    include_appinfo: '1',
    include_played_free_games: '1',
    format: 'json',
  });
  const response = await request(url, { redirect: 'error', signal: AbortSignal.timeout(12000) });
  if (!response.ok) fail(response.status === 429 ? 429 : 503);
  const data = (await response.json())?.response;
  if (!data || typeof data !== 'object' || Array.isArray(data)) fail(502);
  if (Object.keys(data).length === 0) return { visibility: 'private', games: [] };
  if (
    data.game_count === 0 &&
    (data.games === undefined || (Array.isArray(data.games) && data.games.length === 0))
  )
    return { visibility: 'public', games: [] };
  if (!Array.isArray(data.games) || data.game_count !== data.games.length || data.games.length > 100000)
    fail(502);
  const games = data.games.map((g) => {
    if (!g || !Number.isInteger(g.appid) || g.appid <= 0 || g.appid > 0xffffffff) fail(502);
    const n = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : undefined);
    return {
      appId: g.appid,
      name: typeof g.name === 'string' && g.name.trim() ? g.name.trim().slice(0, 300) : 'Steam #' + g.appid,
      minutes: n(g.playtime_forever),
      lastPlayed: n(g.rtime_last_played),
    };
  });
  return { visibility: 'public', games };
}
function createService({
  key,
  secret,
  request = fetch,
  now = Date.now,
  limit = 60,
  railway = false,
  file = ':memory:',
  origin,
  domains,
  blockedKeys,
  warn,
}) {
  if (typeof key !== 'string' || !key.trim() || typeof secret !== 'string' || secret.trim().length < 32)
    throw Error('Set STEAM_WEB_API_KEY and a private SESSION_SECRET (32+ characters) on the server');
  const signature = (value) =>
    createHmac('sha256', secret)
      .update('winerift-steam/v1/' + value)
      .digest('base64url');
  const guard = registry(file, warn, blockedKeys);
  const hosts = new Set(
    domains
      ?.split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
  function proofOrigin(req) {
    if (!railway || !hosts.size) return origin || 'http://127.0.0.1:' + req.socket.localPort;
    const host = (req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase();
    if (!hosts.has(host)) fail(401);
    return 'https://' + host;
  }
  async function verifyAssertion(params, callback, device) {
    const time = now();
    const id = principal(params, time, callback);
    guard.allowed(device, time);
    const assertion = signature('openid/' + params.get('openid.response_nonce'));
    if (guard.used(assertion)) {
      guard.report('openid-replay', time, device);
      fail(401);
    }
    guard.take('verification', 'all', time, 30, device);
    guard.take('global', 'all', time, limit);
    await confirm(params, request);
    const issued = now();
    principal(params, issued, callback);
    guard.consume(assertion, issued, 2 * ageLimit + 1000, device);
    return id;
  }
  function issueSession(id, device) {
    const issued = now(),
      expires = issued + 90 * 86400000;
    const binding = guard.register(device, signature('account/' + id), issued, expires);
    const value = id + '.' + expires;
    return { id, token: value + '.' + signature('session/' + device + '/' + binding + '/' + value) };
  }
  const flow = openid({ now, fail, endpoint, ns, verifyAssertion, issueSession });
  const server = http.createServer({ requestTimeout: 15000, headersTimeout: 10000 }, async (req, res) => {
    const reply = (status, data) => {
      res.writeHead(status, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(JSON.stringify(data));
    };
    try {
      if (req.method === 'GET' && req.url === '/health') return reply(200, { ok: true });
      const browser = req.method === 'GET' && req.url.startsWith('/openid/');
      if (browser && flow.result(req, res)) return;
      if (!browser && (req.method !== 'POST' || req.headers.origin)) fail(400);
      const login = req.url === '/v1/login/start';
      const finish = req.url === '/v1/login/poll' || req.url === '/v1/login/cancel';
      if (!browser && !login && !finish && req.url !== '/v1/games') fail(404);
      const ip = railway ? req.headers['x-real-ip'] : req.socket.remoteAddress;
      if (!ip || !isIP(ip)) fail(400);
      const source = signature('ip/' + ip);
      const audience = proofOrigin(req);
      if (browser) return await flow.browser(req, res, audience, source);
      const chunks = [];
      let bytes = 0;
      for await (const chunk of req) {
        bytes += chunk.length;
        if (bytes > (finish ? 64 : 0)) fail(413);
        chunks.push(chunk);
      }
      const body = Buffer.concat(chunks).toString();
      const time = now();
      guard.cleanup(time);
      guard.take('ip', source, time, 60);
      if (login) guard.take('login', source, time, 20);
      const proof = checkProof(req, body, audience, time);
      const device = proof.key;
      guard.allowed(device, time);
      guard.consume(signature('proof/' + device + '/' + proof.nonce), time, 121000, device);
      if (login) return reply(200, flow.start(audience, device, source));
      if (finish) {
        const result = flow.finish(body, audience, device, req.url === '/v1/login/cancel');
        return reply(result.pending ? 202 : 200, result);
      }
      const parts = req.headers.authorization?.match(/^Bearer (7656\d{13})\.(\d{13})\.([A-Za-z0-9_-]{43})$/);
      if (!parts || Number(parts[2]) <= time) fail(401);
      const account = signature('account/' + parts[1]);
      const binding = guard.binding(device, account, time);
      const expected = signature('session/' + device + '/' + binding + '/' + parts[1] + '.' + parts[2]);
      if (!timingSafeEqual(Buffer.from(parts[3]), Buffer.from(expected))) fail(401);
      guard.take('global', 'all', time, limit);
      guard.refresh(device, account, time);
      return reply(200, await owned(key, parts[1], request));
    } catch (error) {
      // Never log assertions, identities, tokens, request URLs or exception bodies.
      if (!error.status || error.status >= 500) guard.report('service-failure', now());
      reply([400, 401, 403, 404, 413, 429, 502, 503].includes(error?.status) ? error.status : 503, {
        error: 'unavailable',
      });
    }
  });
  server.once('close', flow.close);
  server.once('close', guard.close);
  return server;
}
if (require.main === module) {
  const railway = Boolean(process.env.RAILWAY_ENVIRONMENT_ID);
  if (railway && !process.env.RAILWAY_PUBLIC_DOMAIN) throw Error('Missing public domain');
  const server = createService({
    key: process.env.STEAM_WEB_API_KEY,
    secret: process.env.SESSION_SECRET,
    railway,
    file: databasePath(),
    blockedKeys: process.env.BLOCKED_INSTALLATIONS,
    domains: railway ? process.env.STEAM_SERVICE_DOMAINS || process.env.RAILWAY_PUBLIC_DOMAIN : undefined,
    warn: (event) => console.warn(JSON.stringify(event)),
  });
  server.listen(Number(process.env.PORT || 8787), railway ? '0.0.0.0' : '127.0.0.1');
}
module.exports = { createService, principal, owned };
