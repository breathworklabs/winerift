import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as tick } from 'node:timers/promises';
import { artworkQueue, libraryArtwork, localArtworkQueue } from './libraryArtwork.ts';

test('only the game in details needs a Steam backdrop and local overrides take precedence', () => {
  const games = ['a', 'b', 'c'].map((id, i) => ({
    id,
    name: id,
    steam: {
      appId: 2 + i,
      name: id,
      heroImage: id + '-hero',
      portraitImage: id + '-poster',
      headerImage: id + '-header',
      steamUrl: '',
      steamDbUrl: '',
    },
  }));
  const wanted = { portraits: new Set(['a', 'b']), headers: new Set(['a', 'b']) };
  const local = { a: {}, b: {} };
  assert.deepEqual(libraryArtwork(games, wanted, undefined, {}), []);
  const grid = libraryArtwork(games, wanted, undefined, local);
  assert.deepEqual(grid, [
    ['a-poster', 'portrait'],
    ['b-poster', 'portrait'],
    ['a-header', 'header'],
    ['b-header', 'header'],
  ]);
  assert.deepEqual(libraryArtwork(games, wanted, 'b', local), [['b-hero', 'hero'], ...grid]);
  assert.deepEqual(libraryArtwork(games, wanted, 'b', { b: { cover: 'local' }, a: { poster: 'local' } }), [
    ['a-header', 'header'],
  ]);
  assert.deepEqual(libraryArtwork(games, wanted, 'b', { b: { logo: 'local' }, a: { cover: 'local' } }), [
    ['b-hero', 'hero'],
  ]);
  const surfaces = { portraits: new Set(['b']), headers: new Set(['a']) };
  assert.deepEqual(libraryArtwork(games, surfaces, 'c', { ...local, c: {} }), [
    ['c-hero', 'hero'],
    ['b-poster', 'portrait'],
    ['a-header', 'header'],
  ]);
});

test('local scans remember missing and existing files and evict unused oversized covers', async () => {
  const calls: string[] = [];
  let visible: string[] = [];
  const queue = localArtworkQueue(
    async (id) => {
      calls.push(id);
      return id === 'big' ? { poster: 'x'.repeat(5 * 1024 * 1024), cover: 'y'.repeat(4 * 1024 * 1024) } : {};
    },
    (values) => (visible = Object.keys(values))
  );
  const ids = Array.from({ length: 24 }, (_, i) => 'game' + i);
  queue.update([...ids, 'big']);
  await tick();
  assert.equal(visible.length, 25);
  queue.update([]);
  assert.deepEqual(visible, ids);
  queue.update([...ids, 'big']);
  await tick();
  assert.deepEqual(calls, [...ids, 'big', 'big']);
  queue.clear();
  queue.update(['game1']);
  await tick();
  assert.deepEqual(visible, ['game1']);
});

test('the recent set of Steam images is bounded independently of active cards', async () => {
  let keys: string[] = [];
  const queue = artworkQueue(
    async (url) => url,
    (images) => (keys = Object.keys(images)),
    () => {}
  );
  queue.update(Array.from({ length: 72 }, (_, i) => ['img' + i, 'portrait']));
  await tick();
  assert.equal(keys.length, 72);
  queue.update([['img0', 'portrait']]);
  assert.equal(keys.length, 65);
  assert.ok(keys.includes('img0'));
  assert.ok(!keys.includes('img1'));
  queue.update([]);
  assert.equal(keys.length, 64);
  assert.ok(keys.includes('img0'));
});

test('an in-flight hero survives a viewport change once, and fast scrolling keeps the four worker limit', async () => {
  const loads: string[] = [];
  const finish: Array<() => void> = [];
  let visible: Record<string, string> = {};
  const queue = artworkQueue(
    (url) =>
      new Promise((resolve) => {
        loads.push(url);
        finish.push(() => resolve('data:' + url));
      }),
    (images) => (visible = images),
    () => {}
  );
  queue.update([
    ['hero', 'hero'],
    ['a', 'header'],
    ['b', 'portrait'],
    ['c', 'header'],
    ['d', 'portrait'],
  ]);
  queue.update([
    ['hero', 'hero'],
    ['hero', 'hero'],
    ['z', 'portrait'],
  ]);
  assert.deepEqual(loads, ['hero', 'a', 'b', 'c']);
  finish.splice(0).forEach((done) => done());
  await tick();
  assert.deepEqual(visible, { hero: 'data:hero' });
  assert.deepEqual(loads, ['hero', 'a', 'b', 'c', 'z']);
  queue.update([
    ['hero', 'hero'],
    ['z', 'portrait'],
  ]);
  finish.splice(0).forEach((done) => done());
  await tick();
  assert.deepEqual(visible, { hero: 'data:hero', z: 'data:z' });
  assert.equal(loads.length, 5);
});

test('clearing artwork drops late replies and a failed lookup can be retried', async () => {
  const calls: Array<(v: string) => void> = [];
  const shown: Array<Record<string, string>> = [];
  let failures = 0;
  const queue = artworkQueue(
    (url) => {
      if (url === 'missing') return Promise.reject(Error('unavailable'));
      return new Promise((resolve) => calls.push(resolve));
    },
    (result) => shown.push(result),
    (_, __, failed) => (failures = failed)
  );
  queue.update([['art', 'hero']]);
  queue.clear();
  queue.update([
    ['art', 'hero'],
    ['missing', 'portrait'],
  ]);
  calls[0]('old');
  await tick();
  assert.equal(shown.length, 0);
  assert.equal(failures, 1);
  calls[1]('current');
  await tick();
  assert.deepEqual(shown, [{ art: 'current' }]);
  queue.update([['missing', 'portrait']]);
  assert.equal(failures, 0);
  await tick();
  assert.equal(failures, 1);
});
