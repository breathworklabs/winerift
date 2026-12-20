const test = require('node:test');
const assert = require('node:assert/strict');
const { fpsOverlay } = require('./fps-overlay.cjs');
test('FPS is opt-in per game and never edits the process environment', async () => {
  const before = process.env.MANGOHUD_CONFIG;
  for (const runtimeKind of ['wine', 'proton']) {
    const enabled = await fpsOverlay({ runtimeKind, showFps: true }, async () => {});
    assert.deepEqual(enabled.prefix, ['/usr/bin/mangohud']);
    assert.equal(enabled.env.MANGOHUD, '1');
    assert.match(enabled.env.MANGOHUD_CONFIG, /fps_only/);
    for (const showFps of [false, undefined, 'true']) {
      const off = await fpsOverlay({ runtimeKind, showFps }, () => assert.fail());
      assert.deepEqual(off, { prefix: [], env: {}, missing: false });
    }
  }
  assert.equal(process.env.MANGOHUD_CONFIG, before);
});
test('custom scripts keep their own command and missing MangoHud allows launch', async () => {
  const script = await fpsOverlay({ showFps: true, launchScript: 'start.sh' }, async () => {});
  assert.deepEqual(script.prefix, []);
  assert.equal(script.env.MANGOHUD, '1');
  assert.deepEqual(
    await fpsOverlay({ showFps: true }, async () => {
      throw Error('ENOENT');
    }),
    { prefix: [], env: {}, missing: true }
  );
});
