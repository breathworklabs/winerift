const { setTimeout: delay } = require('node:timers/promises');
const { identity } = require('./active-session.cjs');
const { listProcessGroup } = require('./process-tracker.cjs');

// The renderer only supplies a game ID. Never derive a signal target from a
// display name, an executable path or an unverified PID.
async function stopGroup(
  session,
  current,
  { identify = identity, list = listProcessGroup, signal = process.kill, wait = delay } = {}
) {
  const { pid, key } = session;
  if (!Number.isSafeInteger(pid) || pid <= 1 || !key) return 'unverified';
  async function send(kind) {
    const actual = await identify(pid);
    if (!current()) return 'ended';
    if (!actual) return (await list(pid)).length ? 'unverified' : 'ended';
    if (actual !== key) return 'unverified';
    try {
      signal(-pid, kind);
    } catch (error) {
      if (error.code !== 'ESRCH') throw error;
      return 'ended';
    }
  }
  for (const kind of ['SIGTERM', 'SIGKILL']) {
    const result = await send(kind);
    if (result) return result;
    for (let i = 0; i < (kind === 'SIGTERM' ? 20 : 8); i++) {
      await wait(250);
      if (!current() || !(await list(pid)).length) return 'ended';
    }
  }
  return 'timeout';
}
module.exports = { stopGroup };
