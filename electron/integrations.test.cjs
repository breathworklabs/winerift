const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { integrations } = require('./integrations.cjs');
function fixture(t) {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'wgm-opt-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
test('integrations are off before consent, after disabling and on damaged settings', async (t) => {
  const dir = fixture(t);
  const policy = integrations(dir);
  for (const k of ['news', 'images', 'metadata', 'hltb'])
    await assert.rejects(
      policy.run(k, 'x', () => assert.fail()),
      /disabled/
    );
  const off = policy.get();
  policy.save({ ...off, hltb: true });
  const again = integrations(dir);
  assert.equal(again.get().hltb, true);
  assert.equal(again.get().news, false);
  again.save(off);
  await assert.rejects(
    integrations(dir).run('hltb', 'x', () => assert.fail()),
    /disabled/
  );
  fs.writeFileSync(path.join(dir, 'integrations.json'), '{"hltb":true}');
  assert.equal(integrations(dir).get().hltb, false);
});
test('separate service limits, identical requests share work and Retry-After blocks requests', async (t) => {
  let calls = 0;
  const policy = integrations(fixture(t), async () => {
    calls++;
    return new Response('', { status: 429, headers: { 'Retry-After': '120' } });
  });
  policy.save({ ...policy.get(), news: true, metadata: true });
  const work = (fetch) => fetch('https://example.org');
  await Promise.all([policy.run('news', 1, work), policy.run('news', 1, work)]);
  assert.equal(calls, 1);
  await assert.rejects(policy.run('news', 2, work), /Retry later/);
  await policy.run('metadata', 1, work);
  assert.equal(calls, 2);
});
test('turning off HLTB aborts work in progress', async (t) => {
  const policy = integrations(fixture(t));
  const off = policy.get();
  policy.save({ ...off, hltb: true });
  const result = policy.run(
    'hltb',
    'g',
    (_, cache, signal) => new Promise((resolve) => signal.addEventListener('abort', resolve))
  );
  await Promise.resolve();
  policy.save(off);
  await assert.rejects(result, { name: 'AbortError' });
});
test('memory-only artwork leaves no files and clearing preserves the library', async (t) => {
  const dir = fixture(t);
  const policy = integrations(
    dir,
    async () => new Response('art', { headers: { 'content-type': 'image/png' } }),
    0
  );
  let handler;
  require('./image-cache-ipc.cjs').registerImageCacheIpc({ handle: (_, fn) => (handler = fn) }, policy);
  const load = () => handler(null, 'https://cdn.akamai.steamstatic.com/a.png', 'hero');
  policy.save({ ...policy.get(), images: true });
  assert.equal(await load(), 'data:image/png;base64,YXJ0');
  assert.ok(!fs.existsSync(policy.cacheRoot));
  policy.save({ ...policy.get(), cache: true });
  await load();
  assert.ok(fs.existsSync(policy.cacheRoot));
  fs.writeFileSync(path.join(dir, 'library.json'), 'kept');
  await policy.clear();
  assert.ok(!fs.existsSync(policy.cacheRoot));
  assert.equal(fs.readFileSync(path.join(dir, 'library.json'), 'utf8'), 'kept');
});

test('restricted package ignores saved opt-ins without overwriting them', async (t) => {
  const dir = fixture(t);
  const prefs = { metadata: true, images: true, news: true, hltb: true, cache: true };
  integrations(dir).save(prefs);
  const locked = integrations(dir, () => assert.fail('unexpected request'), 0, true);
  assert.equal(locked.get().restricted, true);
  assert.throws(() => locked.save(prefs), /disabled/);
  for (const service of ['metadata', 'images', 'news', 'hltb']) {
    assert.equal(locked.get()[service], false);
    await assert.rejects(
      locked.run(service, 'demo', () => assert.fail('unexpected task')),
      /disabled/
    );
  }
  assert.deepEqual(integrations(dir).get(), { ...prefs, configured: true });
});

test('game lookups share in-flight work, persist across restart and keep separate providers and privacy settings', async (t) => {
  const dir = fixture(t);
  const policy = integrations(dir);
  policy.save({ ...policy.get(), cache: true, metadata: true, hltb: true });
  let calls = 0;
  const id = ['search', 'example'];
  const search = async () => {
    calls++;
    return [{ appId: 7, name: 'Demo' }];
  };
  const [a, b] = await Promise.all([
    policy.lookup('metadata', id, search),
    policy.lookup('metadata', id, search),
  ]);
  assert.deepEqual(a, b);
  const again = integrations(dir);
  assert.deepEqual(await again.lookup('metadata', id, search), a);
  assert.equal(calls, 1);
  const root = path.join(dir, 'metadata-cache');
  const [entry] = fs.readdirSync(root);
  assert.match(entry, /^[a-f0-9]{64}\.json$/);
  assert.equal(fs.statSync(path.join(root, entry)).mode & 0o777, 0o600);
  assert.doesNotMatch(fs.readFileSync(path.join(root, entry), 'utf8'), /example/);
  assert.deepEqual(await again.lookup('hltb', id, async () => []), []);
  assert.deepEqual(await integrations(dir).lookup('hltb', id, search), []);
  again.save({ ...again.get(), metadata: false });
  await assert.rejects(again.lookup('metadata', id, search), /disabled/);
  await again.clear();
  assert.ok(!fs.existsSync(root));
  await again.lookup('hltb', id, search);
  assert.equal(calls, 2);
  again.save({ ...again.get(), cache: false });
  await again.clearLookups();
  await again.lookup('hltb', id, search);
  assert.equal(calls, 3);
  assert.ok(!fs.existsSync(root));
});
test('failed, cancelled, damaged and expired data never suppress a subsequent lookup', async (t) => {
  const dir = fixture(t),
    policy = integrations(dir);
  policy.save({ ...policy.get(), cache: true, metadata: true });
  const root = path.join(dir, 'metadata-cache');
  const lookup = (fn) => policy.lookup('metadata', ['details', 12], fn);
  await assert.rejects(
    lookup(async () => {
      throw Error('offline');
    }),
    /offline/
  );
  assert.equal(await lookup(async () => null), null);
  assert.ok(!fs.existsSync(root));
  let calls = 0;
  const read = async () => ({ appId: 12, name: 'match ' + ++calls });
  await lookup(read);
  const file = path.join(root, fs.readdirSync(root)[0]);
  const older = (days) => JSON.stringify({ checked: Date.now() - days * 86400000, value: [] });
  for (const bad of [
    '{',
    older(2),
    older(-1),
    JSON.stringify({ checked: Date.now(), value: { appId: 888, name: 'wrong entry' } }),
  ]) {
    fs.writeFileSync(file, bad);
    assert.match((await lookup(read)).name, /match/);
  }
  assert.equal(calls, 5);
  const { promise, resolve } = Promise.withResolvers();
  await policy.clear();
  const started = Promise.withResolvers();
  const op = lookup(async () => {
    started.resolve();
    return promise;
  });
  await started.promise;
  const clearing = policy.clear();
  resolve({ appId: 12, name: 'aborted' });
  await assert.rejects(op, { name: 'AbortError' });
  await clearing;
  assert.ok(!fs.existsSync(root));
});

test('preview links accounts but saves only cache consent and preserves source preferences', async (t) => {
  const dir = fixture(t);
  const prefs = { metadata: true, images: true, news: true, hltb: true, cache: true };
  const source = integrations(dir).save(prefs);
  const preview = () => integrations(dir, () => assert.fail('unexpected network'), 0, true, true);
  const policy = preview();
  assert.equal(policy.accountsEnabled, true);
  assert.equal(policy.get().cache, false);
  assert.throws(() => policy.save(prefs), /disabled/);
  policy.save({ ...policy.get(), cache: true, restricted: false, accountsEnabled: false });
  const next = preview();
  assert.equal(next.get().cache, true);
  assert.equal(next.get().restricted, true);
  for (const key of ['images', 'metadata', 'news', 'hltb']) {
    assert.equal(next.get()[key], false);
    await assert.rejects(
      next.run(key, 'demo', () => assert.fail()),
      /disabled/
    );
  }
  next.save({ ...next.get(), cache: false });
  assert.equal(preview().get().cache, false);
  assert.deepEqual(integrations(dir).get(), source);
  assert.equal(integrations(dir, undefined, 0, true).accountsEnabled, false);
});
