const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { discover, prepare } = require('./flatpak.cjs');

test('Flatpak games stay under Games and have independent persistent prefixes', async (t) => {
  const data = await fs.mkdtemp(path.join(os.tmpdir(), 'winerift-flatpak-'));
  t.after(() => fs.rm(data, { recursive: true, force: true }));
  const { root } = await discover(data);
  await fs.mkdir(path.join(root, 'A'));
  for (const name of ['A/g.EXE', 'b.exe', 'readme']) await fs.writeFile(path.join(root, name), '');
  await fs.symlink(data, path.join(root, 'link'));
  await fs.symlink('b.exe', path.join(root, 'alias.exe'));
  assert.deepEqual((await discover(data)).files, ['A/g.EXE', 'b.exe']);
  for (const name of ['alias.exe', '../outside.exe', 'readme', 'link/Games/b.exe'])
    await assert.rejects(prepare(data, name, []));
  const a = await prepare(data, 'A/g.EXE', []);
  const b = await prepare(data, 'b.exe', [a]);
  assert.notEqual(a.winePrefix, b.winePrefix);
  assert.equal(a.firejail.enabled, false);
  await fs.access(a.winePrefix);
  await assert.rejects(prepare(data, 'b.exe', [b]));
});
