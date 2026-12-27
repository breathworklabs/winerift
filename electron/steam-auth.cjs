const { randomBytes } = require('node:crypto');
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const { isGame } = require('./steam-local.cjs');
const issuer = 'https://steamcommunity.com/openid/login';
const ns = 'http://specs.openid.net/auth/2.0';
const loginTime = 4 * 60 * 1000;
function serviceOrigin(address) {
  if (!address) return '';
  const url = new URL(address);
  if (
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    url.username ||
    url.password ||
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === '127.0.0.1'))
  )
    throw Error('Invalid Steam service address');
  return url.origin;
}
function signIn(open, signal) {
  return new Promise((resolve, reject) => {
    const state = randomBytes(32).toString('hex');
    let callback,
      done = false;
    const server = http.createServer({ requestTimeout: 10000, headersTimeout: 5000 }, (req, res) => {
      const reply = (status, msg) => {
        res.writeHead(status, {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store',
          'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
          'Referrer-Policy': 'no-referrer',
          Connection: 'close',
        });
        res.end(msg);
      };
      if (
        done ||
        req.method !== 'GET' ||
        req.headers.host !== callback.host ||
        !req.url.startsWith(callback.pathname + '?')
      )
        return reply(404, 'Not found');
      const url = new URL(req.url, callback);
      const params = url.searchParams;
      if (params.get('openid.mode') === 'cancel') {
        reply(200, 'Anulowano. / Cancelled.');
        return finish(Error('cancelled'));
      }
      if (
        params.get('openid.return_to') !== callback.href ||
        params.get('openid.op_endpoint') !== issuer ||
        params.get('openid.mode') !== 'id_res' ||
        params.get('openid.ns') !== ns
      )
        return reply(400, 'Invalid Steam response');
      reply(
        200,
        'Wróć do WineRift, aby sprawdzić połączenie. Możesz zamknąć tę kartę.\nReturn to WineRift to check your connection. You can close this tab.'
      );
      finish(null, params);
    });
    function finish(error, result) {
      if (done) return;
      done = true;
      signal.removeEventListener('abort', cancel);
      server.close();
      if (error) server.closeAllConnections();
      if (error) reject(error);
      else resolve(result);
    }
    const cancel = () => finish(Error('cancelled'));
    signal.addEventListener('abort', cancel, { once: true });
    server.on('error', finish);
    server.listen(0, '127.0.0.1', () => {
      if (signal.aborted) return cancel();
      const root = 'http://127.0.0.1:' + server.address().port + '/';
      callback = new URL('openid/' + state, root);
      const login = new URL(issuer);
      login.search = new URLSearchParams({
        'openid.ns': ns,
        'openid.mode': 'checkid_setup',
        'openid.return_to': callback.href,
        'openid.realm': root,
        'openid.claimed_id': ns + '/identifier_select',
        'openid.identity': ns + '/identifier_select',
      });
      Promise.resolve()
        .then(() => open(login.href))
        .catch(() => finish(Error('browser')));
    });
  });
}
async function saveJson(file, value) {
  const temp = file + '.' + randomBytes(12).toString('hex');
  try {
    await fs.writeFile(temp, JSON.stringify(value), { mode: 0o600, flag: 'wx' });
    await fs.rename(temp, file);
  } finally {
    await fs.rm(temp, { force: true }).catch(() => {});
  }
}
function validateGames(games) {
  if (!Array.isArray(games) || games.length > 100000) throw Error('invalid');
  return games
    .filter((g) => g && isGame(g.appId, g.name))
    .map((g) => ({
      appId: g.appId,
      name: g.name.slice(0, 300),
      playtimeSeconds: Number.isSafeInteger(g.minutes) && g.minutes >= 0 ? g.minutes * 60 : undefined,
      lastPlayed: Number.isSafeInteger(g.lastPlayed) && g.lastPlayed >= 0 ? g.lastPlayed * 1000 : 0,
    }));
}
function accountStore({ dir, address, open, safeStorage, policy, request = fetch, login = signIn }) {
  let origin = '';
  try {
    origin = serviceOrigin(address);
  } catch {
    /* invalid build config, stay offline */
  }
  const authFile = path.join(dir, 'steam-session.json'),
    cacheFile = path.join(dir, 'steam-owned.json');
  let session,
    owned = [],
    status = 'local',
    syncedAt,
    remembered = false,
    loaded = false,
    active;
  let serial = Promise.resolve();
  function queue(fn) {
    const next = serial.then(fn);
    serial = next.catch(() => {});
    return next;
  }
  const allowed = () => !!origin && !policy.get().restricted;
  const encrypted = () =>
    safeStorage?.isEncryptionAvailable() && safeStorage.getSelectedStorageBackend?.() !== 'basic_text';
  function snapshot() {
    return { account: { configured: allowed(), id: session?.id, remembered, status, syncedAt }, owned };
  }
  async function load() {
    if (loaded) return;
    loaded = true;
    if (!allowed()) return;
    try {
      const data = JSON.parse(await fs.readFile(authFile, 'utf8'));
      if (data.origin !== origin || !encrypted()) return;
      const saved = JSON.parse(safeStorage.decryptString(Buffer.from(data.blob, 'base64')));
      if (!/^7656\d{13}$/.test(saved.id) || typeof saved.token !== 'string' || saved.origin !== origin)
        return;
      session = saved;
      remembered = true;
      status = 'offline';
      if (!policy.get().cache) return;
      const cached = JSON.parse(await fs.readFile(cacheFile, 'utf8'));
      if (cached.id === session.id && Number.isFinite(cached.syncedAt)) {
        owned = validateGames(cached.games);
        syncedAt = cached.syncedAt;
      }
    } catch {
      /* Missing files or a locked keyring do not prevent local play. */
    }
  }
  async function send(route, options, signal) {
    const response = await request(origin + route, {
      ...options,
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(16000)]),
    });
    if (!response.ok)
      throw Error(response.status === 401 ? 'expired' : response.status === 429 ? 'limit' : 'offline');
    return response.json();
  }
  function update(action) {
    if (['disconnect', 'cancel', 'clear'].includes(action)) active?.abort();
    return queue(async () => {
      await load();
      if (action === 'cancel') return snapshot();
      if (action === 'clear' || action === 'disconnect') {
        if (action === 'disconnect') {
          await fs.rm(authFile, { force: true });
          session = undefined;
          remembered = false;
          status = 'local';
          owned = [];
          syncedAt = undefined;
        } else if (status === 'offline') {
          owned = [];
          syncedAt = undefined;
        }
        await fs.rm(cacheFile, { force: true });
        return snapshot();
      }
      if (!allowed() || (action === 'sync' && !session)) return snapshot();
      active = new AbortController();
      const signal = active.signal;
      let syncing = false;
      try {
        if (action === 'connect') {
          const params = await login(open, AbortSignal.any([signal, AbortSignal.timeout(loginTime)]));
          const value = await send(
            '/v1/session',
            { headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: params },
            signal
          );
          signal.throwIfAborted();
          if (
            !/^7656\d{13}$/.test(value.id) ||
            !['https://', 'http://'].some(
              (scheme) =>
                params.get('openid.claimed_id') === scheme + 'steamcommunity.com/openid/id/' + value.id
            ) ||
            !value.token ||
            typeof value.token !== 'string'
          )
            throw Error('invalid');
          await fs.rm(authFile, { force: true });
          await fs.rm(cacheFile, { force: true });
          session = { origin, id: value.id, token: value.token };
          remembered = false;
          owned = [];
          syncedAt = undefined;
          status = 'offline';
          try {
            if (encrypted()) {
              const blob = safeStorage.encryptString(JSON.stringify(session)).toString('base64');
              await saveJson(authFile, { origin, blob });
              remembered = true;
            }
          } catch {
            /* No plaintext fallback. */
          }
        }
        syncing = true;
        const result = await send(
          '/v1/games',
          { headers: { Authorization: 'Bearer ' + session.token } },
          signal
        );
        signal.throwIfAborted();
        if (result.visibility === 'private') {
          status = 'private';
          owned = [];
          syncedAt = undefined;
          await fs.rm(cacheFile, { force: true });
        } else {
          if (result.visibility !== 'public') throw Error('invalid');
          const games = validateGames(result.games);
          syncedAt = Date.now();
          status = 'public';
          owned = games;
          if (policy.get().cache && remembered)
            await saveJson(cacheFile, { id: session.id, syncedAt, games: result.games });
          else await fs.rm(cacheFile, { force: true });
        }
      } catch (error) {
        if (signal.aborted || error.message === 'cancelled') return { ...snapshot(), issue: 'cancelled' };
        const issue = ['expired', 'limit', 'browser'].includes(error.message) ? error.message : 'offline';
        // A failed switch must not discard the existing account.
        if (!syncing) return { ...snapshot(), issue: issue === 'expired' ? 'invalid' : issue };
        if (issue === 'expired') {
          session = undefined;
          remembered = false;
          owned = [];
          syncedAt = undefined;
          status = 'expired';
          await Promise.all([fs.rm(authFile, { force: true }), fs.rm(cacheFile, { force: true })]);
        } else if (session && status !== 'private') {
          status = 'offline';
          if (!policy.get().cache) {
            owned = [];
            syncedAt = undefined;
          }
        }
        return { ...snapshot(), issue };
      } finally {
        active = undefined;
      }
      return snapshot();
    });
  }
  return {
    update,
    snapshot,
    initialize: () =>
      queue(async () => {
        await load();
        return snapshot();
      }),
    cancel: () => active?.abort(),
  };
}
module.exports = { accountStore, serviceOrigin, signIn };
