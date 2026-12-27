const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs/promises');
const { execFileSync } = require('node:child_process');
const { androidKey, shareStore } = require('./stream-shares.cjs');
const { createCatalog } = require('./stream-catalog.cjs');
const { virtualBounds } = require('./streaming.cjs');
const { registerLibrary } = require('./library.cjs');
const host = { version: 1, name: 'Test host', uuid: '12345678-0000-0000-0000-000000000000', appId: 147 };
const dave = {
  id: 'local-one',
  name: 'Diver',
  executable: '/private/DaveTheDiver.exe',
  playtimeSeconds: 194,
};
const script = { id: 'legacy-Two', name: 'Example', launchScript: '/private/script', playtimeSeconds: 5379 };
async function fixture(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'winerift-stream-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const library = registerLibrary({ app: { getPath: () => dir }, ipcMain: { handle: () => {} } });
  const save = (games) => fs.writeFile(library.DATA_FILE(), JSON.stringify({ version: 1, games }));
  await save([dave, script]);
  const store = shareStore(dir, library.readLibrary, library.serializeLibrary);
  const setup = () => fs.writeFile(path.join(dir, 'sunshine.json'), JSON.stringify(host));
  return { dir, store, save, setup, shareFile: path.join(dir, 'streaming.json') };
}
test('Only explicit shares survive a restart and deletion revokes access', async (t) => {
  const { store, save, dir, shareFile } = await fixture(t);
  const before = await fs.readFile(path.join(dir, 'library.json'));
  assert.deepEqual(await store.list(), []);
  await Promise.all([store.set(dave.id, true), store.set(script.id, true)]);
  assert.deepEqual(new Set(await store.list()), new Set([dave.id, script.id]));
  assert.equal((await fs.stat(shareFile)).mode & 0o077, 0);
  assert.deepEqual(await store.set(dave.id, false), [script.id]);
  assert.deepEqual(await fs.readFile(path.join(dir, 'library.json')), before);
  const second = shareStore(
    dir,
    async () => JSON.parse(await fs.readFile(path.join(dir, 'library.json'), 'utf8')),
    (task) => task()
  );
  assert.deepEqual(await second.shared(), [script]);
  await save([dave]);
  assert.deepEqual(await second.shared(), []);
  assert.deepEqual(await store.list(), []);
  await save([dave, script]);
  assert.deepEqual(await second.shared(), []);
});
test('Reject unknown, invalid and ambiguous Android keys without changing existing shares', async (t) => {
  const { store, save, shareFile } = await fixture(t);
  assert.equal(androidKey(dave), 'dave');
  assert.equal(androidKey(script), 'legacy-two');
  await store.set(script.id, true);
  await assert.rejects(store.set(dave.id, 'yes'));
  await assert.rejects(store.set('../../target', true));
  await assert.rejects(store.set(undefined, true));
  await save([script, dave, { ...dave, id: 'another' }]);
  await assert.rejects(store.set(dave.id, true), /unikalny/);
  assert.deepEqual(await store.list(), [script.id]);
  await fs.writeFile(shareFile, 'invalid');
  await assert.rejects(store.set(script.id, false));
  assert.equal(await fs.readFile(shareFile, 'utf8'), 'invalid');
});
test('Catalog has no paths, commands or unshared titles, and revisions follow playtime, artwork and removal', async (t) => {
  const { dir, store, setup, save } = await fixture(t);
  let resized = 0;
  const { snapshot } = createCatalog(dir, store, async (pic) => {
    if (!pic) return '';
    resized++;
    return (await fs.readFile(pic.file)).toString('base64');
  });
  assert.equal(await snapshot(), null);
  await setup();
  assert.deepEqual((await snapshot()).catalog.games, []);
  await store.set(script.id, true);
  const first = await snapshot();
  assert.deepEqual(first.catalog.games, [{ key: 'legacy-two', title: 'Example', seconds: 5379 }]);
  assert.doesNotMatch(JSON.stringify(first), /private|script|launchScript|Diver|exe/);
  await fs.mkdir(path.join(dir, 'covers'));
  await fs.writeFile(path.join(dir, 'covers/legacy-Two.poster.png'), 'picture');
  const poster = await snapshot();
  assert.notEqual(poster.revision, first.revision);
  assert.equal(poster.catalog.games[0].cover, Buffer.from('picture').toString('base64'));
  assert.deepEqual(await snapshot(), poster);
  assert.equal(resized, 1);
  await save([dave, { ...script, playtimeSeconds: 5500 }]);
  assert.notEqual((await snapshot()).revision, poster.revision);
  await store.set(script.id, false);
  assert.equal((await snapshot()).catalog.games.length, 0);
});
test('A cancelled Wi-Fi start releases only a display created for that request', () => {
  execFileSync('/usr/bin/python3', [path.join(__dirname, '../tests/sunshine-monitor.py')], { stdio: 'pipe' });
});
test('Streamed games get private Wayland and X11 outputs without leaking the desktop or Gamescope WSI', () => {
  execFileSync('/usr/bin/python3', [path.join(__dirname, '../tests/stream-game.py')], { stdio: 'pipe' });
});
test('Display selector refuses primary output, missing virtual display, scale mismatch and wrong position', () => {
  const listing =
    'Monitors: 2\n 0: +*DP-3 2560/600x1440/340+0+0  DP-3\n 1: +DP-1 1920/600x1080/340+2560+0  DP-1\n';
  const display = { id: 81, bounds: { x: 2560, y: 0, width: 1920, height: 1080 } };
  const items = [{ id: 85, bounds: { x: 0, y: 0, width: 2560, height: 1440 } }, display];
  assert.deepEqual(virtualBounds(items, 85, listing), display.bounds);
  assert.throws(() => virtualBounds(items, 81, listing));
  assert.throws(() => virtualBounds(items, 85, listing.replaceAll('DP-1', 'DP-4')));
  assert.throws(() => virtualBounds(items, 85, listing.replace('1920/', '1280/')));
  assert.throws(() => virtualBounds(items, 85, listing.replace('+2560+0', '+0+0')));
  assert.throws(() => virtualBounds(items, 85, listing.replace('+DP-1', '+*DP-1')));
});
