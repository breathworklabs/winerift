const { randomBytes } = require('node:crypto');
const { setTimeout: pause } = require('node:timers/promises');
const fs = require('node:fs/promises');
const path = require('node:path');
const { installation } = require('./steam-proof.cjs');
const { isGame } = require('./steam-local.cjs');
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
async function signIn(origin, open, send, signal) {
  const { ticket } = await send('/v1/login/start', {}, signal);
  if (typeof ticket !== 'string' || !/^[a-f0-9]{64}$/.test(ticket)) throw Error('invalid');
  const options = { body: ticket };
  let completed = false;
  try {
    signal.throwIfAborted();
    try {
      await open(origin + '/openid/start/' + ticket);
    } catch {
      throw Error('browser');
    }
    while (true) {
      signal.throwIfAborted();
      const result = await send('/v1/login/poll', options, signal);
      if (!result.pending) {
        completed = true;
        if (result.cancelled) throw Error('cancelled');
        return result;
      }
      await pause(2500, undefined, { signal });
    }
  } finally {
    if (!completed) await send('/v1/login/cancel', options, AbortSignal.timeout(2500)).catch(() => {});
  }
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
function accountStore({ dir, address, open, safeStorage, policy, request = fetch }) {
  let origin = '';
  try {
    origin = serviceOrigin(address);
  } catch {
    /* invalid build config, stay offline */
  }
  const authFile = path.join(dir, 'steam-session.json'),
    cacheFile = path.join(dir, 'steam-owned.json');
  let device,
    persistentDevice = false;
  async function identity() {
    if (!device) {
      persistentDevice = Boolean(encrypted());
      device = await installation(dir, origin, persistentDevice ? safeStorage : null);
    }
    return device;
  }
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
  const allowed = () => !!origin && policy.accountsEnabled === true;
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
        status = 'cached';
      }
    } catch {
      /* Missing files or a locked keyring do not prevent local play. */
    }
  }
  async function send(route, options, signal) {
    const proof = (await identity()).headers(origin, route, options);
    const response = await request(origin + route, {
      ...options,
      headers: { ...options.headers, ...proof },
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(16000)]),
    });
    if (response.status === 403) throw Error('blocked');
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
        } else if (status === 'offline' || status === 'cached') {
          status = 'offline';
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
          const value = await signIn(
            origin,
            open,
            send,
            AbortSignal.any([signal, AbortSignal.timeout(loginTime)])
          );
          signal.throwIfAborted();
          if (!/^7656\d{13}$/.test(value.id) || typeof value.token !== 'string' || !value.token)
            throw Error('invalid');
          await fs.rm(authFile, { force: true });
          await fs.rm(cacheFile, { force: true });
          session = { origin, id: value.id, token: value.token };
          remembered = false;
          owned = [];
          syncedAt = undefined;
          status = 'offline';
          try {
            if (persistentDevice && encrypted()) {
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
        const issue = ['expired', 'limit', 'browser', 'blocked', 'keyring'].includes(error.message)
          ? error.message
          : 'offline';
        // A failed switch must not discard the existing account.
        if (!syncing) return { ...snapshot(), issue: issue === 'expired' ? 'invalid' : issue };
        if (issue === 'expired' || issue === 'blocked') {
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
module.exports = { accountStore, serviceOrigin };
