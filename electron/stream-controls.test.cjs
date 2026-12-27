const { test } = require('node:test');
const assert = require('node:assert/strict');
const { streamControls } = require('./stream-controls.cjs');

const tile = '1'.repeat(32);
const other = '2'.repeat(32);
const game = { id: 'Example', launchScript: '/not-on-device' };

function fixture() {
  const calls = [];
  let time = 1000;
  const session = { pid: 12345, streaming: true, requestClose: () => calls.push('close') };
  const running = new Map([[game.id, session]]);
  const store = { shared: async () => [game] };
  const controls = streamControls({
    running,
    store,
    log: assert.fail,
    now: () => time,
    force: async (target, current) => {
      assert.equal(target, session);
      assert.equal(current(), true);
      calls.push('force');
      return 'ended';
    },
    release: async (id, current) => {
      assert.equal(current(), true);
      calls.push('release-' + id);
    },
  });
  controls.open(tile);
  controls.started('example', game.id, session.pid);
  const request = (action, edit = {}) =>
    controls.control({ ...controls.state(), action, ...edit }, () => true);
  function exit() {
    running.delete(game.id);
    controls.ended();
  }
  return { calls, controls, running, store, session, request, exit, advance: (ms) => (time += ms) };
}

test('A close is sent only once. Sunshine waits for the tracker and releases only this tile', async () => {
  const { calls, controls, request, exit } = fixture();
  const initial = controls.state();
  assert.deepEqual(Object.keys(initial).sort(), ['key', 'stage', 'token']);
  assert.equal(initial.stage, 'running');
  assert.match(initial.token, /^[a-f0-9]{32}$/);
  assert.notEqual(initial.token, tile);
  assert.equal(await request('finish'), false);
  assert.equal(await request('close', { key: 'other' }), false);
  assert.equal(await request('close', { token: other }), false);
  assert.equal(await request('close'), true);
  assert.equal(controls.state().stage, 'closing');
  assert.equal(await request('close'), false);
  controls.ended();
  assert.deepEqual(calls, ['close']);
  exit();
  assert.equal(controls.state().stage, 'ending');
  assert.equal(controls.leave(other), false);
  assert.equal(controls.ending(), true);
  assert.equal(controls.leave(tile), true);
  assert.equal(controls.state(), undefined);
  assert.deepEqual(calls, ['close', 'release-' + tile]);
});

test('A timeout offers force without sending any signal until a second confirmation', async () => {
  const { calls, controls, request, exit, advance } = fixture();
  assert.equal(await request('force'), false);
  await request('close');
  advance(11999);
  assert.equal(await request('force'), false);
  advance(1);
  assert.equal(controls.state().stage, 'force');
  assert.deepEqual(calls, ['close']);
  assert.equal(await request('force'), true);
  assert.equal(await request('force'), false);
  assert.deepEqual(calls, ['close', 'force']);
  exit();
  assert.deepEqual(calls, ['close', 'force', 'release-' + tile]);
});

test('Leaving through the game menu exposes a new tile-only confirmation', async () => {
  const { calls, controls, request, exit } = fixture();
  const { token } = controls.state();
  exit();
  assert.equal(controls.state().stage, 'menu');
  assert.notEqual(controls.state().token, token);
  assert.equal(await request('finish', { token }), false);
  assert.equal(await request('close'), false);
  assert.deepEqual(calls, []);
  assert.equal(await request('finish'), true);
  assert.equal(await request('finish'), false);
  assert.deepEqual(calls, ['release-' + tile]);
});

test('Desktop launches, replaced sessions and removed shares cannot be stopped remotely', async () => {
  const { calls, controls, request, session, store, running } = fixture();
  const previous = controls.state();
  session.streaming = false;
  assert.equal(controls.state(), undefined);
  assert.equal(await request('close', previous), false);
  session.streaming = true;
  running.set(game.id, { ...session });
  assert.equal(await request('close', previous), false);
  controls.started('example', game.id, session.pid);
  assert.equal(await request('close', previous), false);
  assert.equal(await controls.control({ ...controls.state(), action: 'close' }, () => false), false);
  store.shared = async () => [];
  assert.equal(await request('close'), false);
  assert.deepEqual(calls, []);
});

test('A confirmed exit cannot roll over to a new Sunshine session', async () => {
  const { calls, controls, request, exit } = fixture();
  await request('close');
  controls.leave(tile);
  controls.open(other);
  exit();
  assert.equal(controls.state().stage, 'menu');
  assert.deepEqual(calls, ['close']);
});

test('Force checks the original session again after pending persistence', async () => {
  const { calls, running, request, session, advance } = fixture();
  await request('close');
  advance(13000);
  session.persisting = {
    then: (resolve) => {
      running.set(game.id, { ...session });
      resolve();
    },
  };
  assert.equal(await request('force'), false);
  assert.deepEqual(calls, ['close']);
});
