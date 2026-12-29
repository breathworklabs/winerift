import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as tick } from 'node:timers/promises';
import { artworkPool } from './artworkPool.ts';

test('GOG, Epic and Steam share four workers and discard covers no longer on screen', async () => {
  const pool = artworkPool();
  const calls: number[] = [];
  const shown: string[] = [];
  const finish: (() => void)[] = [];
  const sources = ['gog', 'steam', 'epic'] as const;
  const request = (i: number) =>
    pool.request(
      sources[i % 3],
      'cover-' + i,
      () =>
        new Promise((resolve) => {
          calls.push(i);
          finish.push(() => resolve(String(i)));
        }),
      (url) => shown.push(url)
    );
  const cancel = Array.from({ length: 40 }, (_, i) => request(i));
  request(1);
  request(39);
  cancel.slice(0, 39).forEach((stop) => stop?.());
  assert.deepEqual(calls, [0, 1, 2, 3]);
  finish.splice(0).forEach((resolve) => resolve());
  await tick();
  assert.deepEqual(calls, [0, 1, 2, 3, 39]);
  finish[0]();
  await tick();
  assert.deepEqual(shown, ['1', '39', '39']);
});

test('eviction respects recency, count and total data size and skips oversized results', async () => {
  const pool = artworkPool(2, 5);
  const loads: string[] = [];
  async function show(key: string) {
    let result;
    pool.request(
      'gog',
      key,
      async () => {
        loads.push(key);
        return key;
      },
      (url) => (result = url)
    );
    await tick();
    assert.equal(result, key);
  }
  for (const key of ['a', 'b', 'a', 'c', 'a', 'b']) await show(key);
  assert.deepEqual(loads, ['a', 'b', 'c', 'b']);
  for (const key of ['12345', '12345', '123456', '12345', 'b']) await show(key);
  assert.deepEqual(loads.slice(4), ['12345', '123456', 'b']);
});

test('clearing a store or all artwork ignores late replies, respects other sources and permits retries', async () => {
  const pool = artworkPool();
  const seen: string[] = [];
  const show = (url: string) => seen.push(url);
  let finish!: (value: string) => void;
  pool.request('steam', 'id', () => new Promise((resolve) => (finish = resolve)), show);
  pool.request('gog', 'id', async () => 'gog', show);
  pool.clear('steam');
  pool.request('steam', 'id', async () => 'new steam', show);
  finish('stale steam');
  await tick();
  pool.request('gog', 'id', async () => 'unexpected reload', show);
  pool.request('steam', 'id', async () => 'unexpected reload', show);
  assert.deepEqual(seen, ['gog', 'new steam', 'gog', 'new steam']);
  pool.request('epic', 'id', () => new Promise((resolve) => (finish = resolve)), show);
  pool.clear();
  finish('stale epic');
  pool.request(
    'gog',
    'id',
    async () => {
      throw Error('offline');
    },
    show
  );
  await tick();
  pool.request('gog', 'id', async () => null, show);
  await tick();
  pool.request('gog', 'id', async () => 'recovered', show);
  await tick();
  assert.deepEqual(seen.slice(4), ['recovered']);
});
