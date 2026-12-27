import test from 'node:test';
import assert from 'node:assert/strict';
import { exactMatch, savedMatch, steamTitle, manualHours } from './completion.ts';

const match = { id: '74', name: 'Game: A', mainStoryHours: 2, checkedAt: '2026-01-01T00:00:00.000Z' };
test('Steam automatic completion matches are exact, unique and preserve distinct editions', () => {
  const edition = { ...match, id: '33', name: 'Game: A Remastered' };
  assert.equal(steamTitle(' Game™  A®   '), 'Game A');
  assert.equal(steamTitle('A'.repeat(300)).length, 200);
  assert.equal(steamTitle('Steam #1234'), '');
  assert.equal(exactMatch('Game® – A', [edition, match]), match);
  assert.equal(exactMatch('Game: A', [edition]), undefined);
  assert.equal(exactMatch('Game: A', [match, { ...match, id: '81' }]), undefined);
  assert.equal(exactMatch('Game: A Demo', [edition, match]), undefined);
  assert.equal(exactMatch('Game: A+', [match]), undefined);
});
test('Steam saved times contain only validated completion fields', () => {
  assert.deepEqual(savedMatch({ ...match, imageUrl: 'https://example.org', secret: 'private' }), match);
  assert.equal(savedMatch({ ...match, id: 'manual' })?.mainStoryHours, 2);
  for (const invalid of [
    null,
    {},
    { ...match, name: [] },
    { ...match, checkedAt: 'oops' },
    { ...match, id: 'invalid' },
    { ...match, mainExtraHours: -2 },
    { ...match, allStylesHours: NaN },
    { ...match, completionistHours: '15' },
    { ...match, id: 'manual', mainStoryHours: undefined },
  ])
    assert.equal(savedMatch(invalid), undefined);
});
test('manual estimates accept Polish and English decimals and reject zero or nonsensical values', () => {
  assert.equal(manualHours(' 12,5 '), 12.5);
  assert.equal(manualHours('0.25'), 0.25);
  assert.equal(manualHours(''), undefined);
  for (const value of ['-1', '0', '0.0', 'NaN', '1e3', '9,3,3', '12 godzin', '0.001'])
    assert.ok(Number.isNaN(manualHours(value)));
});
