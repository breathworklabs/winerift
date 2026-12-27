import test from 'node:test';
import assert from 'node:assert/strict';
import { sortLibrary, readSort, duration } from './librarySort.ts';

test('library order is stable, respects missing data and never reorders saved games', () => {
  const games = [
    { id: 'a' },
    { id: 'b', playtimeSeconds: 35 },
    { id: 'c', playtimeSeconds: 45 },
    { id: 'd', playtimeSeconds: 35 },
  ];
  const order = (key: string) =>
    sortLibrary(games, readSort(key), {
      launches: { b: 9, c: 1 },
      updates: { a: '', d: '1 → 2' },
      disk: { c: 0, b: 1024, d: 8192 },
    })
      .map((g) => g.id)
      .join('');
  assert.equal(order('playtime'), 'cbda');
  assert.equal(order('recent'), 'bcad');
  assert.equal(order('updates'), 'dabc');
  assert.equal(order('disk'), 'dbca');
  assert.equal(order('unknown'), 'abcd');
  assert.equal(order('default'), 'abcd');
  assert.equal(duration(3599), '59 min');
  assert.equal(duration(3601), '1 h 0 min');
});
