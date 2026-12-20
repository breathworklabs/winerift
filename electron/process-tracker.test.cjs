const test = require('node:test');
const assert = require('node:assert/strict');
const { parseProcStat, isTrackingReliable, watchProcessGroup } = require('./process-tracker.cjs');
test('parses process group when command name contains spaces and parentheses', () => {
  assert.deepEqual(parseProcStat('42 (wine (game).exe) S 1 77 77 0 0'), { state: 'S', pgrp: 77 });
  assert.equal(parseProcStat('bad'), null);
});
test('waits while group lives and finishes after it disappears', async () => {
  let members = [100, 101],
    ended,
    now = 1000;
  const done = new Promise((resolve) => {
    watchProcessGroup({
      pgid: 100,
      list: async () => members,
      intervalMs: 5,
      graceMs: 10,
      now: () => now,
      onEnd: (result) => {
        ended = result;
        resolve();
      },
    });
  });
  await new Promise((resolve) => setTimeout(resolve, 12));
  assert.equal(ended, undefined);
  members = [];
  await new Promise((resolve) => setTimeout(resolve, 7));
  now = 1012;
  await done;
  assert.equal(ended.reason, 'process-group-exited');
  assert.equal(ended.trackingReliable, true);
  assert.equal(ended.endedAt, 1000);
});
test('tracks a Firejail wrapper which waits for a child game then exits', async () => {
  let members = [100],
    ended,
    now = 2000,
    index = 0;
  const states = [[100], [100, 101], [101], [101], []];
  const done = new Promise((resolve) =>
    watchProcessGroup({
      pgid: 100,
      list: async () => {
        now += 5;
        members = states[Math.min(index++, states.length - 1)];
        return members;
      },
      intervalMs: 5,
      graceMs: 10,
      now: () => now,
      onEnd: (r) => {
        ended = r;
        resolve();
      },
    })
  );
  await done;
  assert.equal(ended.reason, 'process-group-exited');
  assert.equal(ended.sawDescendant, true);
  assert.equal(ended.trackingReliable, true);
  assert.equal(ended.endedAt, 2020);
});
test('reports commands which never start a child after grace period', async () => {
  let ended;
  const done = new Promise((resolve) =>
    watchProcessGroup({
      pgid: 1,
      list: async () => [],
      intervalMs: 5,
      graceMs: 10,
      onEnd: (r) => {
        ended = r;
        resolve();
      },
    })
  );
  await done;
  assert.equal(ended.reason, 'no-game-process');
  assert.equal(ended.trackingReliable, false);
});
test('marks process scan errors unreliable', async () => {
  let ended;
  const done = new Promise((resolve) =>
    watchProcessGroup({
      pgid: 1,
      list: async () => {
        throw new Error('proc unavailable');
      },
      onEnd: (r) => {
        ended = r;
        resolve();
      },
    })
  );
  await done;
  assert.equal(ended.reason, 'process-check-failed');
  assert.equal(ended.trackingReliable, false);
});
test('nonzero wrapper exit is reliable only when a game descendant was seen', () => {
  assert.equal(isTrackingReliable({ trackingReliable: true, exitCode: 1, sawDescendant: true }), true);
  assert.equal(isTrackingReliable({ trackingReliable: true, exitCode: 1, sawDescendant: false }), false);
  assert.equal(isTrackingReliable({ trackingReliable: false, exitCode: 0, sawDescendant: true }), false);
});
test('cancelled watcher does not finish after an in-flight process scan', async () => {
  let resolveList,
    ended = false;
  const stop = watchProcessGroup({
    pgid: 1,
    list: () =>
      new Promise((resolve) => {
        resolveList = resolve;
      }),
    onEnd: () => {
      ended = true;
    },
  });
  await new Promise((resolve) => setTimeout(resolve, 1));
  stop();
  resolveList([]);
  await new Promise((resolve) => setTimeout(resolve, 1));
  assert.equal(ended, false);
});
test('recovers from transient process inspection failures without ending a live session', async () => {
  let calls = 0,
    ended;
  const stop = watchProcessGroup({
    pgid: 50,
    intervalMs: 3,
    graceMs: 10,
    list: async () => {
      calls++;
      if (calls === 2) throw new Error('temporary');
      return [50, 51];
    },
    onEnd: (r) => {
      ended = r;
    },
  });
  await new Promise((resolve) => setTimeout(resolve, 35));
  stop();
  assert.ok(calls >= 3);
  assert.equal(ended, undefined);
});
test('reports a persistent inspection failure only after retries', async () => {
  let calls = 0;
  const result = await new Promise((resolve) =>
    watchProcessGroup({
      pgid: 1,
      intervalMs: 3,
      maxScanFailures: 3,
      list: async () => {
        calls++;
        throw new Error('unavailable');
      },
      onEnd: resolve,
    })
  );
  assert.equal(calls, 3);
  assert.equal(result.reason, 'process-check-failed');
});
test('supervised game keeps lock through an extended outage and ends only on a verified empty group', async () => {
  let calls = 0,
    warnings = 0,
    alive = 0;
  const result = await new Promise((resolve) =>
    watchProcessGroup({
      pgid: 5,
      intervalMs: 1,
      graceMs: 0,
      list: async () => {
        calls++;
        if (calls >= 2 && calls <= 6) throw Error('unavailable');
        return calls <= 7 ? [5] : [];
      },
      onUncertain: () => warnings++,
      onAlive: () => alive++,
      onEnd: resolve,
    })
  );
  assert.equal(warnings, 1);
  assert.equal(alive, 2);
  assert.equal(result.reason, 'process-group-exited');
});
