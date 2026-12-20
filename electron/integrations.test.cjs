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
