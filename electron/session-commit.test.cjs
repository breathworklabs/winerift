const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { createSessionCommit } = require('./session-commit.cjs');
const { addPlaytime } = require('./playtime.cjs');
const sessions = require('./active-session.cjs');

async function fixture(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'winerift-time-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'library.json');
  await fs.writeFile(file, JSON.stringify({ version: 1, games: [{ id: 'demo', playtimeSeconds: 30 }] }));
  const save = (entry) => addPlaytime({ file, ...entry });
  const game = async () => JSON.parse(await fs.readFile(file, 'utf8')).games[0];
  const session = { logFile: path.join(dir, 'demo.log'), startedAt: Date.now() - 8000 };
  return { save, game, session };
}

const full = async () => {
  throw Object.assign(new Error('ENOSPC'), { code: 'ENOSPC' });
};

test('failed library save retains completed time across restart and retries exactly once', async (t) => {
  const { save, game, session } = await fixture(t);
  const first = createSessionCommit(full);
  const result = await first.finish('demo', session, 8);
  assert.equal(result.reason, 'save-pending');
  assert.equal(result.recorded, false);
  assert.equal(result.seconds, 8);
  assert.equal((await game()).playtimeSeconds, 30);
  const entry = await sessions.recover(session.logFile);
  assert.deepEqual(entry, { ...session, seconds: 8, completed: true });
  const next = createSessionCommit(save);
  await next.restore('demo', entry);
  assert.equal(await sessions.recover(session.logFile), null);
  // Replay a marker left behind by a crash between rename and cleanup.
  await sessions.markCompleted(session.logFile, session.startedAt, 8);
  await next.restore('demo', await sessions.recover(session.logFile));
  assert.equal((await game()).playtimeSeconds, 38);
  assert.deepEqual((await game()).playSessions, [{ startedAt: session.startedAt, seconds: 8 }]);
});

test('when both writes fail the result warns about memory-only time and retries preserve it', async (t) => {
  const { save, game, session } = await fixture(t);
  let blocked = true;
  const queue = createSessionCommit((entry) => (blocked ? full() : save(entry)), {
    ...sessions,
    markCompleted: full,
  });
  const result = await queue.finish('demo', session, 8);
  assert.equal(result.reason, 'save-memory-only');
  assert.deepEqual(queue.outstanding(), [{ id: 'demo', seconds: 8, volatile: true }]);
  await assert.rejects(queue.retry('demo'), { code: 'ENOSPC' });
  assert.equal(queue.pending('demo'), true);
  blocked = false;
  await queue.retry('demo');
  assert.deepEqual(queue.outstanding(), []);
  assert.equal(queue.pending('demo'), false);
  assert.equal((await game()).playtimeSeconds, 38);
});

test('successful commit clears the marker only after the library write', async (t) => {
  const { save, session } = await fixture(t);
  let during;
  const queue = createSessionCommit(async (entry) => {
    during = await sessions.recover(session.logFile);
    return save(entry);
  });
  const result = await queue.finish('demo', session, 8);
  assert.equal(during.completed, true);
  assert.equal(result.totalSeconds, 38);
  assert.equal(result.recorded, true);
  assert.equal(await sessions.recover(session.logFile), null);
});
