import test from 'node:test';
import assert from 'node:assert/strict';
import { createNavigationHistory } from './navigation-history.ts';
test('back and forward traverse detail pages in order', () => {
  const h = createNavigationHistory('library');
  h.navigate('game-a');
  h.navigate('game-b');
  assert.equal(h.getSnapshot().canBack, true);
  assert.equal(h.back(), 'game-a');
  assert.equal(h.forward(), 'game-b');
  assert.equal(h.getSnapshot().canForward, false);
});
test('new navigation truncates forward history; replace does not add a page', () => {
  const h = createNavigationHistory('library');
  h.navigate('game');
  h.navigate('settings');
  h.back();
  h.navigate('another-game');
  assert.equal(h.getSnapshot().canForward, false);
  h.replace('another-game-edit');
  assert.equal(h.back(), 'game');
});
test('back and forward at boundaries are no-ops', () => {
  const h = createNavigationHistory(1);
  assert.equal(h.back(), undefined);
  h.navigate(2);
  h.forward();
  assert.equal(h.forward(), undefined);
  h.reset(7);
  assert.deepEqual(h.getSnapshot(), { current: 7, canBack: false, canForward: false });
});
