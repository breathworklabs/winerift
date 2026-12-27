import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as tick } from 'node:timers/promises';
import { clearSteamArt, requestSteamArt } from './steamArtwork.ts';

test('Steam art prefers the local cache, waits for consent and can use versioned store assets', async (t) => {
  const requests: string[] = [];
  const api = {
    steamLibrary: { cover: async (id: number) => (id === 1 ? 'local' : null) },
    cacheSteamImage: async (url: string) => {
      requests.push(url);
      if (url.endsWith('library_600x900.jpg')) throw Error('missing');
      return 'download';
    },
    getSteamArtwork: async (id: number) => ({
      portraitImage:
        'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/' + id + '/hash/cover.jpg',
    }),
  };
  Object.defineProperty(globalThis, 'window', { value: { gameManager: api }, configurable: true });
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'window');
    clearSteamArt();
  });
  const images: string[] = [];
  const receive = (s: string) => images.push(s);
  requestSteamArt(1, 'portrait', true, false, receive);
  requestSteamArt(2, 'portrait', false, false, receive);
  await tick();
  assert.deepEqual(images, ['local']);
  assert.deepEqual(requests, []);
  requestSteamArt(2, 'portrait', true, false, receive);
  requestSteamArt(2, 'portrait', true, false, (s) => images.push('same ' + s));
  await tick();
  assert.deepEqual(images, ['local', 'download', 'same download']);
  assert.equal(requests.length, 2);
  assert.match(requests[1], /\/2\/hash\/cover\.jpg$/);
  requestSteamArt(2, 'portrait', true, false, receive);
  assert.equal(images.length, 4);
  assert.equal(requests.length, 2);
  clearSteamArt();
  requestSteamArt(2, 'portrait', true, false, receive);
  await tick();
  assert.equal(requests.length, 4);
});
test('only four image jobs run simultaneously, and scrolling drops unused work', async (t) => {
  const resolvers: Array<() => void> = [];
  const cover = () => new Promise<string>((resolve) => resolvers.push(() => resolve('cover')));
  Object.defineProperty(globalThis, 'window', {
    value: { gameManager: { steamLibrary: { cover } } },
    configurable: true,
  });
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'window');
    clearSteamArt();
  });
  const shown: number[] = [];
  const handles = Array.from({ length: 250 }, (_, id) =>
    requestSteamArt(id, 'header', false, false, () => shown.push(id))
  );
  assert.equal(resolvers.length, 4);
  handles.slice(0, -1).forEach((abort) => abort?.());
  resolvers.splice(0).forEach((resolve) => resolve());
  await tick();
  assert.equal(resolvers.length, 1);
  resolvers[0]();
  await tick();
  assert.deepEqual(shown, [249]);
});
