// Independent Node service. No Steam Web API key, signing secret or server code ships with Electron.
const http = require('node:http');
const { createHmac, timingSafeEqual } = require('node:crypto');
const endpoint = 'https://steamcommunity.com/openid/login';
const ns = 'http://specs.openid.net/auth/2.0';
const ageLimit = 5 * 60 * 1000;
function fail(status = 400) {
  throw Object.assign(new Error('Request rejected'), { status });
}
function principal(params, now) {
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
    !/^http:\/\/127\.0\.0\.1:\d{4,5}\/openid\/[a-f0-9]{64}$/.test(field('return_to')) ||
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
function createService({ key, secret, request = fetch, now = Date.now, limit = 100 }) {
  if (typeof key !== 'string' || !key.trim() || typeof secret !== 'string' || secret.trim().length < 32)
    throw Error('Set STEAM_WEB_API_KEY and a private SESSION_SECRET (32+ characters) on the server');
  const signature = (value) =>
    createHmac('sha256', secret)
      .update('winerift-steam/v1/' + value)
      .digest('base64url');
  const replay = new Map();
  let minute = -1,
    count = 0,
    day = -1,
    daily = 0;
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
      if (req.method !== 'POST' || req.headers.origin) fail(400);
      if (Math.floor(now() / 60000) !== minute) {
        minute = Math.floor(now() / 60000);
        count = 0;
      }
      if (++count > limit) fail(429);
      if (req.url === '/v1/session') {
        if (req.headers['content-type'] !== 'application/x-www-form-urlencoded') fail(400);
        let bytes = 0;
        const chunks = [];
        for await (const chunk of req) {
          bytes += chunk.length;
          if (bytes > 12288) fail(413);
          chunks.push(chunk);
        }
        const params = new URLSearchParams(Buffer.concat(chunks).toString());
        const id = principal(params, now());
        const nonce = params.get('openid.response_nonce');
        for (const [n, expires] of replay) if (expires < now()) replay.delete(n);
        if (replay.has(nonce)) fail(401);
        await confirm(params, request);
        if (replay.has(nonce)) fail(401);
        replay.set(nonce, now() + 2 * ageLimit);
        const value = id + '.' + (now() + 90 * 86400000);
        return reply(200, { id, token: value + '.' + signature(value) });
      }
      if (req.url !== '/v1/games') fail(404);
      const parts = req.headers.authorization?.match(/^Bearer (7656\d{13})\.(\d{13})\.([A-Za-z0-9_-]{43})$/);
      if (
        !parts ||
        Number(parts[2]) <= now() ||
        !timingSafeEqual(Buffer.from(parts[3]), Buffer.from(signature(parts[1] + '.' + parts[2])))
      )
        fail(401);
      if (Math.floor(now() / 86400000) !== day) {
        day = Math.floor(now() / 86400000);
        daily = 0;
      }
      if (++daily > 90000) fail(429);
      return reply(200, await owned(key, parts[1], request));
    } catch (error) {
      // Never log assertions, identities, tokens, request URLs or exception bodies.
      reply([400, 401, 404, 413, 429, 502, 503].includes(error?.status) ? error.status : 503, {
        error: 'unavailable',
      });
    }
  });
  return server;
}
if (require.main === module) {
  const server = createService({ key: process.env.STEAM_WEB_API_KEY, secret: process.env.SESSION_SECRET });
  server.listen(
    Number(process.env.PORT || 8787),
    process.env.RAILWAY_ENVIRONMENT_ID ? '0.0.0.0' : '127.0.0.1'
  );
}
module.exports = { createService, principal, owned };
