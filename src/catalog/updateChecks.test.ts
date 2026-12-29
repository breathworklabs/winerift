import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as tick } from 'node:timers/promises';
import { updateChecks } from './updateChecks.ts';
import { saveNewsCache } from '../updates.ts';

const patch = [
  { title: 'Patch', url: 'https://example.invalid/1', summary: '', date: 2000, windowsVersion: '2.0' },
];
const game = (i: number, appId = i + 1) => ({
  id: 'g' + i,
  name: 'Demo ' + i,
  executable: '/tmp/demo.exe',
  steam: { appId, name: 'Demo', headerImage: '', steamUrl: '', steamDbUrl: '' },
});
function storage(t: TestContext) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const cache = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => cache.get(k), setItem: (k: string, v: string) => cache.set(k, v) },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  });
  return cache;
}

test('automatic checks group version reads, keep manual and legacy versions and skip store games', async (t) => {
  const cache = storage(t);
  let now = 50000;
  t.mock.method(Date, 'now', () => now);
  const calls: string[][] = [],
    remote: number[] = [];
  const games = [
    { ...game(0), installedVersion: '1.0', versionSource: 'manual' },
    { ...game(1), installedVersion: '3.0' },
    ...Array.from({ length: 32 }, (_, i) => game(i + 2)),
    { ...game(34), store: { id: 'g34', store: 'gog' as const, name: 'GOG', key: '34' } },
  ];
  let version = '1.5';
  const scan = updateChecks(
    games,
    {
      detectGameVersions: async (ids) => {
        calls.push(ids);
        return ids.map(() => version);
      },
      getSteamNews: async (id) => {
        remote.push(id);
        return patch;
      },
    },
    true
  );
  const badges = new Map<string, string>();
  const check = () => scan(new AbortController().signal, (key, value) => badges.set(key, value));
  await check();
  assert.deepEqual(
    calls.map((row) => row.length),
    [14, 16, 2]
  );
  assert.equal(badges.get('g0'), '1.0 → 2.0');
  assert.equal(badges.get('g1'), '');
  assert.equal(badges.get('g2'), '1.5 → 2.0');
  assert.ok(!badges.has('g34'));
  assert.equal(cache.size, 34);
  version = '2.0';
  now += 29999;
  await check();
  assert.equal(calls.length, 3);
  assert.equal(remote.length, 34);
  now++;
  await check();
  assert.equal(calls.length, 6);
  assert.equal(badges.get('g2'), '');
  assert.equal(remote.length, 34);
});

test('two profiles share one news request per scan without saving data when storage is disabled', async (t) => {
  const cache = storage(t);
  let reads = 0,
    fetches = 0;
  const scan = updateChecks(
    [game(0), game(1, 1)],
    {
      detectGameVersions: async () => {
        if (++reads === 1) throw Error('offline');
        return ['1.0', '3.0'];
      },
      getSteamNews: async () => {
        fetches++;
        return patch;
      },
    },
    false
  );
  const badges = new Map();
  const check = () => scan(new AbortController().signal, (id, value) => badges.set(id, value));
  await check();
  assert.equal(fetches, 0);
  await check();
  assert.equal(reads, 2);
  assert.equal(fetches, 1);
  assert.equal(badges.get('g0'), '1.0 → 2.0');
  assert.equal(badges.get('g1'), '');
  await check();
  assert.equal(fetches, 2);
  assert.equal(cache.size, 0);
});

test('hiding the library interrupts a sweep and late responses cannot write cache or badges', async (t) => {
  const cache = storage(t);
  const cancel = new AbortController();
  let reads = 0;
  const finish: Array<() => void> = [];
  const badges: string[] = [];
  const scan = updateChecks(
    Array.from({ length: 40 }, (_, i) => game(i)),
    {
      detectGameVersions: async (ids) => {
        reads++;
        return ids.map(() => '1.0');
      },
      getSteamNews: () => new Promise((resolve) => finish.push(() => resolve(patch))),
    },
    true
  );
  const running = scan(cancel.signal, (id) => badges.push(id));
  await tick();
  assert.equal(finish.length, 2);
  cancel.abort();
  finish.forEach((resolve) => resolve());
  await running;
  assert.equal(reads, 1);
  assert.equal(cache.size, 0);
  assert.deepEqual(badges, []);
});

test('a failed refresh preserves cached release information', async (t) => {
  storage(t);
  saveNewsCache(1, patch, 1);
  let calls = 0;
  const scan = updateChecks(
    [game(0)],
    {
      detectGameVersions: async () => ['1.2'],
      getSteamNews: async () => {
        calls++;
        throw Error('offline');
      },
    },
    true
  );
  const seen: string[] = [];
  await scan(new AbortController().signal, (_, value) => seen.push(value));
  assert.deepEqual(seen, ['1.2 → 2.0']);
  assert.equal(calls, 1);
});
