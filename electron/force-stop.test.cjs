const test = require('node:test');
const assert = require('node:assert/strict');
const { stopGroup } = require('./force-stop.cjs');
const session = { pid: 42, key: 'boot:123' };
function mock(overrides = {}) {
  const calls = [];
  const opts = {
    identify: async () => session.key,
    signal: (...args) => calls.push(args),
    wait: async () => {},
    list: async () => (calls.length < 2 ? [42] : []),
    ...overrides,
  };
  return { calls, opts };
}
test('force stop escalates only for the same live group', async () => {
  const { calls, opts } = mock();
  assert.equal(await stopGroup(session, () => true, opts), 'ended');
  assert.deepEqual(calls, [
    [-42, 'SIGTERM'],
    [-42, 'SIGKILL'],
  ]);
});
test('normal exit stops escalation', async () => {
  const { calls, opts } = mock({ list: async () => [] });
  assert.equal(await stopGroup(session, () => true, opts), 'ended');
  assert.deepEqual(calls, [[-42, 'SIGTERM']]);
});
test('never signal a stale, unverified or replaced session', async () => {
  const { calls, opts } = mock({ identify: async () => 'boot:999' });
  for (const candidate of [session, { pid: 1, key: 'boot:999' }, { pid: 42 }]) {
    assert.equal(await stopGroup(candidate, () => true, opts), 'unverified');
  }
  assert.equal(await stopGroup(session, () => false, opts), 'ended');
  assert.deepEqual(calls, []);
});
test('PID reuse or lost leader blocks escalation even with surviving members', async () => {
  for (const replacement of ['boot:456', null]) {
    const { calls, opts } = mock({ identify: async () => (calls.length ? replacement : session.key) });
    assert.equal(await stopGroup(session, () => true, opts), 'unverified');
    assert.deepEqual(calls, [[-42, 'SIGTERM']]);
  }
});
test('report a stuck group without clearing tracking', async () => {
  const { opts } = mock({ list: async () => [42] });
  assert.equal(await stopGroup(session, () => true, opts), 'timeout');
});
