const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { saveLibraryFile, history, snapshot } = require('./library-history.cjs');
test('rotation includes playtime, keeps damaged originals, and rejects corrupt backups', async (t) => {
  const dir = await fs.mkdtemp('/tmp/wgm-history-'),
    file = dir + '/library.json';
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  for (let i = 0; i < 7; i++)
    await saveLibraryFile(file, { version: 1, games: [{ id: 'game', name: 'Game ' + i }] });
  await require('./playtime.cjs').setPlaytime({ file, gameId: 'game', seconds: 17 });
  const list = await history(file);
  assert.equal(list.length, 5);
  const old = await snapshot(file, list[0].id);
  assert.equal(old.games[0].name, 'Game 6');
  await fs.writeFile(file, '{broken');
  await assert.rejects(saveLibraryFile(file, old));
  await saveLibraryFile(file, old, { restore: true });
  assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf8')), old);
  const backupDir = dir + '/library-history/';
  assert.ok((await fs.readdir(backupDir)).some((name) => name.startsWith('damaged-')));
  await fs.writeFile(backupDir + list[0].id, '{}');
  await assert.rejects(snapshot(file, list[0].id));
  await assert.rejects(snapshot(file, '../library.json'));
});
