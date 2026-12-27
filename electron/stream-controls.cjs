const { randomBytes } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { androidKey } = require('./stream-shares.cjs');
const { stopGroup } = require('./force-stop.cjs');

const token = () => randomBytes(16).toString('hex');
const valid = (id) => typeof id === 'string' && /^[0-9a-f]{32}$/.test(id);

// An opaque, host-only marker is owned by the WineRift tile. Never terminate Sunshine itself.
async function releaseTile(id, current) {
  if (!valid(id) || !current()) return;
  const runtime = process.env.XDG_RUNTIME_DIR || '/run/user/' + process.getuid();
  await fs.rm(path.join(runtime, 'winerift-sunshine', id), { force: true });
  // Sunshine checks for a completed app on serverinfo. This also works if the RP6 goes to sleep.
  for (let attempt = 0; attempt < 10 && current(); attempt++) {
    await delay(500);
    if (!current()) return;
    try {
      const res = await fetch('http://127.0.0.1:47989/serverinfo', {
        redirect: 'error',
        signal: AbortSignal.timeout(800),
      });
      await res.body?.cancel();
    } catch {
      // The undo callback, not an HTTP response, confirms the end of this tile.
    }
  }
  if (current()) throw Error('Nie potwierdzono zakończenia sesji Sunshine.');
}

function streamControls({ running, store, log, now = Date.now, force = stopGroup, release = releaseTile }) {
  let tile, item;
  function open(id) {
    if (!valid(id) || tile?.id === id) return;
    tile = { id };
    if (item?.session) item = { ...item, token: token() };
    else item = undefined;
  }
  function leave(id) {
    if (tile && tile.id !== id) return false;
    tile = undefined;
    if (item?.session) item = { ...item, token: token() };
    else item = undefined;
    return true;
  }
  function started(key, id, pid) {
    const session = running.get(id);
    item = session?.streaming && session.pid === pid ? { key, id, session, token: token() } : undefined;
  }
  function live(entry) {
    return entry === item && entry.session?.streaming === true && running.get(entry.id) === entry.session;
  }
  function state() {
    if (!item) return;
    const { key, token, session, requested } = item;
    if (session && !live(item)) return;
    let stage = 'menu';
    if (tile?.ending) stage = tile.error ? 'manual' : 'ending';
    else if (session) {
      if (session.finished || session.stopping || item.forced) stage = 'closing';
      else if (item.failed) stage = 'failed';
      else if (requested === undefined) stage = 'running';
      else stage = now() - requested >= 12000 ? 'force' : 'closing';
    }
    return { key, token, stage };
  }
  function finish() {
    if (!tile || tile.ending || item?.session) return;
    const target = tile;
    target.ending = true;
    release(target.id, () => tile === target).catch((error) => {
      target.error = true;
      log(error);
    });
  }
  function ended() {
    // Called only by the existing process tracker, after it has accounted for playtime.
    if (!item?.session || running.has(item.id)) return;
    const { key, id, requestedTile } = item;
    item = tile && !item.session.uncertain ? { key, id, token: token() } : undefined;
    if (item && requestedTile === tile) finish();
  }
  async function control(request, available) {
    const entry = item;
    if (!entry || request?.token !== entry.token || request.key !== entry.key) return false;
    const matches = (await store.shared()).filter((game) => androidKey(game) === entry.key);
    if (matches.length !== 1 || matches[0].id !== entry.id || item !== entry || !available()) return false;
    const stage = state()?.stage;
    if (stage === 'menu' && request.action === 'finish' && !running.has(entry.id)) {
      finish();
      return true;
    }
    if (stage === 'running' && request.action === 'close') {
      entry.requested = now();
      entry.requestedTile = tile;
      entry.session.requestClose?.();
      return true;
    }
    if (stage !== 'force' || request.action !== 'force') return false;
    const { session } = entry;
    entry.requestedTile = tile;
    session.stopping = true;
    const current = () => live(entry) && !session.finished;
    try {
      await session.persisting;
      if (!current()) return false;
      if ((await force(session, current)) !== 'ended') {
        entry.failed = true;
        log(Error('Nie potwierdzono zatrzymania procesów transmisji.'));
        return false;
      }
      entry.forced = true;
      return true;
    } finally {
      session.stopping = false;
    }
  }
  return { open, leave, started, ended, state, control, ending: () => !!tile?.ending };
}

module.exports = { streamControls };
