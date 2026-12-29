// Operator-only: run inside the service over Railway SSH. No HTTP admin endpoint.
const { DatabaseSync } = require('node:sqlite');
const { databasePath } = require('./security.cjs');
const [action, device] = process.argv.slice(2);
const db = new DatabaseSync(databasePath());
db.exec('PRAGMA busy_timeout=3000');
try {
  if (action === 'list') {
    console.table(
      db
        .prepare(
          "SELECT device,blocked,datetime(lastSeen/1000,'unixepoch') AS lastSeenUTC, coalesce(count,0) AS requestsToday FROM devices LEFT JOIN daily ON subject=device AND day=? ORDER BY lastSeen DESC LIMIT 100"
        )
        .all(Math.floor(Date.now() / 86400000))
    );
  } else if (['block', 'unblock'].includes(action) && /^[\w-]{43}$/.test(device || '')) {
    db.exec('BEGIN IMMEDIATE');
    if (
      !db.prepare('UPDATE devices SET blocked=? WHERE device=?').run(Number(action === 'block'), device)
        .changes
    )
      throw Error('Unknown installation');
    if (action === 'block')
      db.prepare('UPDATE bindings SET epoch=? WHERE device=?').run(
        require('node:crypto').randomUUID(),
        device
      );
    db.exec('COMMIT');
    console.log(action, device);
  } else throw Error('Usage: node admin.cjs list | block <public-key> | unblock <public-key>');
} finally {
  db.close();
}
