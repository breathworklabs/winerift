import test from 'node:test';
import assert from 'node:assert/strict';
import { factReader } from './factReader.ts';
import type { Fact } from './types.ts';

const game = { id: 'local', name: 'Local', executable: '/games/game.exe' };
const other = { id: 'script', name: 'Script', launchScript: '/bin/run' };
test('hover and filters share in-flight hints and completed results, including a negative ReShade check', async () => {
  const calls: unknown[] = [];
  const reader = factReader(
    async (requests) => {
      calls.push(requests);
      return requests.map((r) => (r.offline ? { runtime: 'proton' } : { reshade: false }));
    },
    { script: 'offline' }
  );
  const one = reader.one(game);
  const all = reader.batch([game, other, { id: 'store', name: 'Remote' }]);
  assert.deepEqual(await one, { reshade: false });
  assert.deepEqual(await all, [{ reshade: false }, { runtime: 'proton' }, {}]);
  assert.deepEqual(await reader.batch([other, game]), [{ runtime: 'proton' }, { reshade: false }]);
  assert.deepEqual(calls, [[{ id: 'local', offline: false }], [{ id: 'script', offline: true }]]);
  reader.clear();
  await reader.one(game);
  assert.equal(calls.length, 3);
});

test('errors and incomplete offline probes stay retryable, successful results expire', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000 });
  let calls = 0;
  const reader = factReader(async () => {
    calls++;
    if (calls === 1) throw Error('unavailable');
    if (calls === 2) return [{ incomplete: true }];
    return [{ reshade: calls === 3 }];
  }, {});
  assert.deepEqual(await reader.one(game), {});
  assert.deepEqual(await reader.one(game), { incomplete: true });
  assert.deepEqual(await reader.one(game), { reshade: true });
  t.mock.timers.tick(29999);
  assert.deepEqual(await reader.one(game), { reshade: true });
  t.mock.timers.tick(1);
  assert.deepEqual(await reader.one(game), { reshade: false });
  assert.equal(calls, 4);
});

test('a late response cannot replace a fresh result after invalidation', async () => {
  let resolve!: (rows: Fact[]) => void;
  let first = true;
  const reader = factReader(async () => {
    if (!first) return [{ runtime: 'proton' }];
    first = false;
    return new Promise<Fact[]>((done) => {
      resolve = done;
    });
  }, {});
  const stale = reader.one(other);
  reader.clear();
  assert.deepEqual(await reader.one(other), { runtime: 'proton' });
  resolve([{ runtime: 'wine' }]);
  await stale;
  assert.deepEqual(await reader.one(other), { runtime: 'proton' });
});
