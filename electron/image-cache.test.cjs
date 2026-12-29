const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { fetchSteamImage } = require('./image-cache.cjs');
const { registerImageCacheIpc } = require('./image-cache-ipc.cjs');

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

test('one local artwork query validates each file and only reads regular game covers', async (t) => {
  const dir = await fixture(t);
  const handlers = new Map();
  registerImageCacheIpc(
    { handle: (name, fn) => handlers.set(name, fn) },
    { cacheRoot: path.join(dir, 'image-cache') }
  );
  const load = (id) => handlers.get('artwork:local')(null, id);
  const covers = path.join(dir, 'covers');
  await fs.mkdir(covers);
  const png = Buffer.from('89504e470d0a1a0a', 'hex');
  const jpg = Buffer.from('ffd8ffe0', 'hex');
  await fs.writeFile(path.join(covers, 'demo.logo.png'), png);
  await fs.writeFile(path.join(covers, 'demo.poster.png'), png);
  await fs.writeFile(path.join(covers, 'demo.jpg'), jpg);
  assert.deepEqual(await load('demo'), {
    logo: 'data:image/png;base64,' + png.toString('base64'),
    poster: 'data:image/png;base64,' + png.toString('base64'),
    cover: 'data:image/jpeg;base64,' + jpg.toString('base64'),
  });
  await fs.writeFile(path.join(dir, 'outside.jpg'), jpg);
  await fs.symlink('../outside.jpg', path.join(covers, 'bad.jpg'));
  await fs.writeFile(path.join(covers, 'bad.logo.png'), jpg);
  await fs.copyFile(path.join(covers, 'demo.poster.png'), path.join(covers, 'bad.poster.png'));
  await fs.truncate(path.join(covers, 'bad.poster.png'), 4 * 1024 * 1024 + 1);
  assert.deepEqual(await load('bad'), { logo: null, poster: null, cover: null });
  for (const id of ['../outside', '', 'x'.repeat(201), null]) assert.deepEqual(await load(id), {});
});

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
