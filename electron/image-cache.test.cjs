const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { fetchSteamImage } = require('./image-cache.cjs');

async function fixture(t) {
  const cacheRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'steam-image-cache-'));
  t.after(() => fs.rm(cacheRoot, { recursive: true, force: true }));
  return cacheRoot;
}
function response(status, headers = {}, body = Buffer.from('fake-image')) {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: new Headers(headers),
    body: Readable.from([body]),
  };
}
const { Readable } = require('node:stream');

test('caches validated Steam images by category and serves cache while offline', async (t) => {
  const cacheRoot = await fixture(t);
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    return response(200, { 'content-type': 'image/jpeg' });
  };
  const url = 'https://shared.akamai.steamstatic.com/store_item_assets/abc/capsule.jpg';
  const portrait = await fetchSteamImage(url, { cacheRoot, kind: 'portrait', fetchImpl });
  const header = await fetchSteamImage(url, { cacheRoot, kind: 'header', fetchImpl });
  assert.notEqual(portrait, header);
  assert.equal(
    await fetchSteamImage(url, {
      cacheRoot,
      kind: 'portrait',
      fetchImpl: async () => {
        throw Error('offline');
      },
    }),
    portrait
  );
  assert.equal(calls, 2);
});

test('rejects unsafe initial and redirected hosts', async (t) => {
  const cacheRoot = await fixture(t);
  await assert.rejects(
    fetchSteamImage('https://example.com/image.jpg', { cacheRoot, kind: 'hero' }),
    /dozwolonych hostów/
  );
  const redirect = async () => response(302, { location: 'https://evil.example/steal' });
  await assert.rejects(
    fetchSteamImage('https://cdn.akamai.steamstatic.com/steam/apps/1/header.jpg', {
      cacheRoot,
      kind: 'header',
      fetchImpl: redirect,
    }),
    /dozwolonych hostów/
  );
});

test('limits redirects, MIME type and response size', async (t) => {
  const cacheRoot = await fixture(t);
  const redirect = async () => response(302, { location: '/next' });
  await assert.rejects(
    fetchSteamImage('https://cdn.akamai.steamstatic.com/a.jpg', {
      cacheRoot,
      kind: 'header',
      fetchImpl: redirect,
    }),
    /przekierowań/
  );
  await assert.rejects(
    fetchSteamImage('https://cdn.akamai.steamstatic.com/a.jpg', {
      cacheRoot,
      kind: 'header',
      fetchImpl: async () => response(200, { 'content-type': 'text/html' }),
    }),
    /typ grafiki/
  );
  await assert.rejects(
    fetchSteamImage('https://cdn.akamai.steamstatic.com/a.jpg', {
      cacheRoot,
      kind: 'header',
      maxBytes: 4,
      fetchImpl: async () => response(200, { 'content-type': 'image/png' }),
    }),
    /rozmiar/
  );
  const noBody = { ...response(200, { 'content-type': 'image/png' }), body: null };
  await assert.rejects(
    fetchSteamImage('https://cdn.akamai.steamstatic.com/no-body.png', {
      cacheRoot,
      kind: 'header',
      fetchImpl: async () => noBody,
    }),
    /strumienia grafiki/
  );
});

test('concurrent requests for the same image return the winning cache entry', async (t) => {
  const cacheRoot = await fixture(t);
  let arrivals = 0;
  let release;
  const barrier = new Promise((resolve) => {
    release = resolve;
  });
  const fetchImpl = async () => {
    arrivals++;
    if (arrivals === 2) release();
    await barrier;
    return response(200, { 'content-type': 'image/webp' }, Buffer.from(`image-${arrivals}`));
  };
  const url = 'https://shared.fastly.steamstatic.com/game/hero.webp';
  const [first, second] = await Promise.all([
    fetchSteamImage(url, { cacheRoot, kind: 'hero', fetchImpl }),
    fetchSteamImage(url, { cacheRoot, kind: 'hero', fetchImpl }),
  ]);
  assert.equal(first, second);
  assert.match(await fs.readFile(first, 'utf8'), /^image-/);
  assert.deepEqual(
    (await fs.readdir(path.dirname(first))).filter((name) => name.endsWith('.webp')),
    [path.basename(first)]
  );
});
