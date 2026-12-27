const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { createSteamSessions } = require('./steam-sessions.cjs');
const { gameProgram, findGameProcess } = require('./steam-process.cjs');
const { playStore } = require('./steam-play-store.cjs');
const uiText = (pl, en) => en;
const game = { appId: 42, install: '/demo/steamapps/common/Sample' };
const processA = { pid: 394, key: 'boot:50' },
  processB = { pid: 394, key: 'other:98' };
async function temporary(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'wgm-steam-sessions-'));
  t.after(() => fs.rm(dir, { force: true, recursive: true }));
  return dir;
}
function timer(directory, overrides = {}) {
  let now = 100000,
    next,
    found;
  const events = [];
  const sessions = createSteamSessions({
    directory,
    uiText,
    now: () => now,
    find: async () => {
      if (found instanceof Error) throw found;
      return found;
    },
    changed: () => events.push(sessions.state(42)),
    schedule: (fn) => {
      next = fn;
      return {};
    },
    ...overrides,
  });
  async function tick(at, value) {
    now = at;
    found = value;
    assert.ok(next, 'a check was scheduled');
    const work = next;
    next = undefined;
    await work();
  }
  return {
    sessions,
    events,
    tick,
    state: () => sessions.state(42),
    busy: () => sessions.busy(42),
    set: (v) => {
      found = v;
    },
  };
}
test('Steam timer ignores the client, counts confirmed seconds once and saves independently of Steam', async (t) => {
  const directory = await temporary(t);
  const { sessions, tick, state, busy } = timer(directory);
  await sessions.recover([game]);
  assert.equal(await sessions.start(game, async () => 'client'), 'client');
  await assert.rejects(
    sessions.start(game, () => assert.fail()),
    /already/
  );
  await tick(104000, null);
  assert.deepEqual(state(), { tracking: 'starting' });
  await tick(110000, processA);
  assert.equal(state().sessionStartedAt, 110000);
  await tick(116420, processA);
  await tick(117000, null);
  assert.equal(state().sessionLastSeen, 116420);
  await tick(118000, processA);
  assert.equal(state().sessionLastSeen, undefined);
  await tick(122100, null);
  assert.equal(busy(), false);
  assert.deepEqual(state(), { playSessions: [{ startedAt: 110000, seconds: 8 }] });
  const second = timer(directory);
  await second.sessions.recover([game]);
  assert.deepEqual(second.state(), state());
  assert.equal((await fs.stat(path.join(directory, 'steam-sessions.json'))).mode & 0o077, 0);
  assert.deepEqual(await fs.readdir(directory), ['steam-sessions.json']);
});
test('failed, cancelled, very short and already-running games never earn time', async (t) => {
  const { sessions, state, tick, set, busy } = timer(await temporary(t));
  await sessions.recover([game]);
  set(processA);
  await assert.rejects(
    sessions.start(game, () => assert.fail()),
    /already/
  );
  set(null);
  await assert.rejects(
    sessions.start(game, () => {
      throw Error('no client');
    }),
    /no client/
  );
  assert.equal(busy(), false);
  await sessions.start(game, async () => 'background');
  await tick(221000, null);
  assert.deepEqual(state(), { timerIssue: 'unconfirmed' });
  await sessions.start(game, async () => 'direct');
  await tick(222000, processA);
  await tick(223000, processA);
  await tick(229000, null);
  assert.deepEqual(state(), {});
});
test('recovery matches PID, boot and start ticks, then discards the previous checkpoint', async (t) => {
  for (const same of [true, false]) {
    const dir = await temporary(t);
    const store = playStore(dir, 'steam-sessions.json');
    await store.update(42, () => ({
      sessions: [],
      active: { startedAt: 5000, last: 10000, process: processA },
    }));
    const { sessions, state, tick, set } = timer(dir);
    set(same ? processA : processB);
    await sessions.recover([game]);
    if (same) {
      assert.equal(state().tracking, 'running');
      await tick(101000, processA);
      await tick(106000, null);
    }
    assert.deepEqual(state(), { playSessions: [{ startedAt: 5000, seconds: same ? 96 : 5 }] });
    const again = timer(dir);
    await again.sessions.recover([game]);
    assert.deepEqual(again.state(), state());
  }
});
test('unreliable process checks freeze the display, a later unrelated process cannot fill the gap', async (t) => {
  const { sessions, tick, state } = timer(await temporary(t));
  await sessions.start(game, async () => 'direct');
  await tick(102000, processA);
  await tick(105000, processA);
  for (const at of [106000, 107000, 108000]) await tick(at, Error('cannot read proc'));
  assert.equal(state().timerIssue, 'tracking');
  assert.equal(state().sessionLastSeen, 105000);
  await tick(185000, processB);
  assert.deepEqual(state(), { playSessions: [{ startedAt: 102000, seconds: 3 }] });
});
test('session save failures stay visible, block duplicates, and retry without double-counting', async (t) => {
  const directory = await temporary(t);
  const store = playStore(directory, 'steam-sessions.json');
  const update = store.update;
  const { sessions, state, tick } = timer(directory, { store });
  await sessions.start(game, async () => 'direct');
  await tick(102000, processA);
  await tick(107000, processA);
  store.update = async () => {
    throw Error('full');
  };
  await tick(112000, null);
  assert.deepEqual(state(), { tracking: 'saving', timerIssue: 'write' });
  await assert.rejects(
    sessions.start(game, () => assert.fail()),
    /already/
  );
  store.update = update;
  await tick(117000, null);
  assert.deepEqual(state(), { playSessions: [{ startedAt: 102000, seconds: 5 }] });
});
test('serialized per-app writes survive rejected changes and refuse symlinked records', async (t) => {
  const dir = await temporary(t),
    store = playStore(dir, 'records.json');
  const writes = await Promise.allSettled([
    store.update(1, () => 1),
    store.update(2, () => {
      throw Error('stop');
    }),
    store.update(3, () => 3),
  ]);
  assert.deepEqual(
    writes.map((w) => w.status),
    ['fulfilled', 'rejected', 'fulfilled']
  );
  const saved = playStore(dir, 'records.json');
  await saved.ready();
  assert.deepEqual(saved.ids(), [1, 3]);
  await fs.symlink('records.json', path.join(dir, 'link.json'));
  await assert.rejects(playStore(dir, 'link.json').ready(), /Invalid/);
});
test('real Linux executable is identified, unrelated PID and launcher clients are excluded', async (t) => {
  const install = await temporary(t);
  const binary = path.join(install, 'sleep');
  await fs.copyFile('/bin/sleep', binary);
  const child = spawn(binary, ['10'], { stdio: 'ignore' });
  t.after(() => {
    if (child.exitCode === null && !child.signalCode) child.kill();
  });
  await once(child, 'spawn');
  const found = await findGameProcess(install);
  assert.equal(found.pid, child.pid);
  assert.deepEqual(await findGameProcess(install, found), found);
  assert.equal(await findGameProcess(install + '-sibling', found), null);
  const finished = once(child, 'exit');
  child.kill();
  await finished;
  assert.equal(await findGameProcess(install, found), null);
  assert.ok(gameProgram('/game', '/tools/wine64-preloader', ['Z:\\game\\Game.exe']));
  assert.ok(gameProgram('/game', '/tools/wine', ['wine', 'A B.exe'], '/game/Bin'));
  for (const exe of [
    '../game-other/Foo.exe',
    'dowser.exe',
    '2KLauncher.exe',
    'Launcher.exe',
    'UnityCrashHandler64.exe',
    'steam.exe',
  ])
    assert.equal(gameProgram('/game', '/tools/wine64', [exe], '/game'), false);
  assert.equal(gameProgram('/game', '/usr/bin/python3', ['proton', '/game/Game.exe']), false);
});
