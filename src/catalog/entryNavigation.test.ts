import { test } from 'node:test';
import assert from 'node:assert/strict';
import { entryTarget, entryScroll } from './entryNavigation.ts';

test('keys use the full filtered library across grid, list and sidebar windows', () => {
  assert.equal(entryTarget('End', 0, 600, 5, 2), 599);
  assert.equal(entryTarget('Home', 599, 600, 5, 2), 0);
  assert.equal(entryTarget('PageDown', 5, 600, 5, 2), 15);
  assert.equal(entryTarget('PageUp', 5, 600, 5, 2), 0);
  assert.equal(entryTarget('PageDown', 79, 81, 5, 0), 80);
  assert.equal(entryTarget('ArrowDown', 79, 81, 5, 2), 80);
  assert.equal(entryTarget('ArrowUp', 80, 81, 5, 2), 75);
  assert.equal(entryTarget('ArrowUp', 3, 81, 5, 2), 3);
  assert.equal(entryTarget('ArrowRight', 1, 81, 5, 2), 2);
  assert.equal(entryTarget('ArrowLeft', 1, 81, 5, 2), 0);
  assert.equal(entryTarget('ArrowDown', 11, 80, 1, 9), 12);
  assert.equal(entryTarget('ArrowUp', 0, 80, 1, 9), 0);
  assert.equal(entryTarget('ArrowRight', 4, 80, 1, 9), undefined);
  assert.equal(entryTarget('Enter', 4, 80, 5, 2), undefined);
  assert.equal(entryTarget('Tab', 4, 80, 5, 2), undefined);
  assert.equal(entryTarget('End', -1, 0, 2, 1), undefined);
});

test('move only as far as necessary and keep a visible anchor across size changes', () => {
  assert.equal(entryScroll(273, 312, 0, 660), 0);
  assert.equal(entryScroll(611, 312, 0, 660), 263);
  assert.equal(entryScroll(147, 66, 350, 660), 147);
  assert.equal(entryScroll(350, 698, 150, 660), 350);
  assert.equal(entryScroll(8520, 312, 1100, 660, 25), 8495);
  assert.equal(entryScroll(8520, 312, 1100, 660, -17), 8537);
  assert.equal(entryScroll(8520, 312, 1100, 660, -400), 8520);
  assert.equal(entryScroll(8520, 312, 1100, 660, 675), 8172);
  assert.equal(entryScroll(200, 312, 0, 660, 235), 0);
  assert.equal(entryScroll(30000, 331, 11200, 620, 304, true), 29711);
  assert.equal(entryScroll(30000, 331, 11200, 620, -18, true), 30000);
});
