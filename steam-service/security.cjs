const { DatabaseSync } = require('node:sqlite');
const { randomUUID, createPublicKey, verify } = require('node:crypto');
const { join } = require('node:path');
const minute = 60000,
  day = 86400000;
function reject(status = 401) {
  throw Object.assign(Error('Rejected'), { status });
}
function databasePath() {
  if (process.env.RAILWAY_ENVIRONMENT_ID && process.env.RAILWAY_VOLUME_MOUNT_PATH !== '/data')
    throw Error('Missing security volume');
  return join(process.env.RAILWAY_VOLUME_MOUNT_PATH || __dirname, 'steam-security.sqlite');
}
function checkProof(req, body, origin, now) {
  const key = req.headers['x-winerift-key'],
    time = req.headers['x-winerift-time'],
    nonce = req.headers['x-winerift-nonce'],
    signature = req.headers['x-winerift-signature'];
  if (
    !/^[\w-]{43}$/.test(key || '') ||
    !/^\d{13}$/.test(time || '') ||
    Math.abs(now - Number(time)) > minute ||
    !/^[\w-]{32}$/.test(nonce || '') ||
    !/^[\w-]{86}$/.test(signature || '')
  )
    reject();
  const message = JSON.stringify([
    'WineRift/1',
    req.method,
    origin,
    req.url,
    key,
    time,
    nonce,
    req.headers.authorization || '',
    body,
  ]);
  try {
    const pub = createPublicKey({ format: 'jwk', key: { kty: 'OKP', crv: 'Ed25519', x: key } });
    if (
      pub.export({ format: 'jwk' }).x !== key ||
      !verify(null, Buffer.from(message), pub, Buffer.from(signature, 'base64url'))
    )
      reject();
  } catch {
    reject();
  }
  return { key, nonce };
}
function registry(file, warn, blockedKeys = '') {
  const denied = new Set(blockedKeys.split(/[,\s]+/).filter(Boolean));
  for (const key of denied) {
    if (!/^[\w-]{43}$/.test(key) || Buffer.from(key, 'base64url').toString('base64url') !== key)
      throw Error('Invalid installation key in BLOCKED_INSTALLATIONS');
  }
  const db = new DatabaseSync(file);
  db.exec(`
 PRAGMA busy_timeout=3000;
 PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS devices (device TEXT PRIMARY KEY, blocked INTEGER NOT NULL DEFAULT 0, lastSeen INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS bindings (device TEXT NOT NULL, account TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL, epoch TEXT NOT NULL, PRIMARY KEY(device,account));
 CREATE INDEX IF NOT EXISTS byAccount ON bindings(account,created);
 CREATE TABLE IF NOT EXISTS spent (digest TEXT PRIMARY KEY, expires INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS byExpiry ON spent(expires);
 CREATE TABLE IF NOT EXISTS hits (kind TEXT, subject TEXT, at INTEGER);
 CREATE INDEX IF NOT EXISTS rate ON hits(kind,subject,at);
 CREATE INDEX IF NOT EXISTS hitTime ON hits(at);
 CREATE TABLE IF NOT EXISTS daily (day INTEGER, subject TEXT, count INTEGER NOT NULL, PRIMARY KEY(day,subject));`);
  const sql = (q) => db.prepare(q);
  // Invalidate old sessions even if the operator removes a key from the list later.
  for (const device of denied) sql('UPDATE bindings SET epoch=? WHERE device=?').run(randomUUID(), device);
  let nextCleanup = 0;
  const messages = new Map();
  function report(reason, time, device) {
    if (!warn || time < (messages.get(reason) || 0)) return;
    messages.set(reason, time + minute);
    warn({ event: 'steam-security', reason, ...(device ? { device } : {}) });
  }
  function cleanup(time) {
    if (time < nextCleanup) return;
    sql('DELETE FROM hits WHERE at<=?').run(time - minute);
    sql('DELETE FROM spent WHERE expires<=?').run(time);
    sql('DELETE FROM daily WHERE day<?').run(Math.floor(time / day));
    sql('DELETE FROM bindings WHERE expires<=?').run(time);
    sql('DELETE FROM devices WHERE blocked=0 AND lastSeen<=?').run(time - 91 * day);
    nextCleanup = time + minute;
  }
  function take(kind, subject, time, max, device) {
    if (
      sql('SELECT count(*) AS n FROM hits WHERE kind=? AND subject=? AND at>?').get(
        kind,
        subject,
        time - minute
      ).n >= max
    ) {
      report('limit-' + kind, time, device);
      reject(429);
    }
    sql('INSERT INTO hits VALUES (?,?,?)').run(kind, subject, time);
  }
  function consume(digest, time, ttl, device) {
    if (!sql('INSERT OR IGNORE INTO spent VALUES (?,?)').run(digest, time + ttl).changes) {
      report('replay', time, device);
      reject();
    }
  }
  function allowed(device, time) {
    if (denied.has(device) || sql('SELECT blocked FROM devices WHERE device=?').get(device)?.blocked) {
      report('blocked', time, device);
      reject(403);
    }
  }
  function register(device, account, time, expires) {
    allowed(device, time);
    if (!sql('SELECT 1 FROM bindings WHERE device=? AND account=?').get(device, account)) {
      const n = sql('SELECT count(*) AS n FROM bindings WHERE account=? AND created>?').get(
        account,
        time - day
      ).n;
      const m = sql('SELECT count(*) AS n FROM bindings WHERE device=? AND created>?').get(
        device,
        time - day
      ).n;
      if (n >= 5 || m >= 3) {
        report('registration-limit', time, device);
        reject(429);
      }
    }
    sql(
      'INSERT INTO devices(device,lastSeen) VALUES(?,?) ON CONFLICT(device) DO UPDATE SET lastSeen=excluded.lastSeen'
    ).run(device, time);
    sql(
      'INSERT INTO bindings VALUES(?,?,?,?,?) ON CONFLICT(device,account) DO UPDATE SET expires=excluded.expires'
    ).run(device, account, time, expires, randomUUID());
    return binding(device, account, time);
  }
  function binding(device, account, time) {
    const row = sql('SELECT epoch FROM bindings WHERE device=? AND account=? AND expires>?').get(
      device,
      account,
      time
    );
    if (!row) reject();
    return row.epoch;
  }
  function refresh(device, account, time) {
    allowed(device, time);

    take('device', device, time, 10, device);
    take('account', account, time, 10, device);
    const today = Math.floor(time / day);
    for (const [subject, max] of [
      [account, 120],
      [device, 200],
      ['global', 90000],
    ]) {
      const row = sql(
        'INSERT INTO daily VALUES (?,?,1) ON CONFLICT(day,subject) DO UPDATE SET count=count+1 WHERE count<? RETURNING count'
      ).get(today, subject, max);
      if (!row) {
        report('daily-limit', time, device);
        reject(429);
      }
      if (row.count === Math.floor(max * 0.8)) report('usage-80-percent', time, device);
    }
    sql('UPDATE devices SET lastSeen=? WHERE device=?').run(time, device);
  }
  return {
    cleanup,
    take,
    consume,
    allowed,
    register,
    refresh,
    report,
    binding,
    used: (id) => !!sql('SELECT 1 FROM spent WHERE digest=?').get(id),
    close: () => db.close(),
  };
}
module.exports = { registry, checkProof, databasePath };
