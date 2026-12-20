const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createSaveStore } = require('./save-backups.cjs');

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'save-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const home = path.join(root, 'home'),
    data = path.join(home, 'app');
  const game = {
    id: 'one',
    name: 'Test',
    winePrefix: path.join(root, 'prefix'),
    executable: path.join(root, 'game', 'game.exe'),
  };
  const dir = path.join(game.winePrefix, 'drive_c/users/bart/AppData/Local/Game/Saved/SaveGames');
  const slot = path.join(dir, 'slot.sav');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(slot, 'level 1');
  return { store: createSaveStore(data, home), root, game, slot, dir, data };
}

test('Wine and game saves are verified and restore creates an independent recovery point', async (t) => {
  const { store, game, slot, root, data } = await fixture(t);
  const assets = path.join(root, 'game', 'Data', 'StreamingAssets', 'DevQuickSaves');
  await fs.mkdir(assets, { recursive: true });
  await fs.writeFile(path.join(assets, 'sample.sav'), 'ignore');
  const local = path.join(root, 'game', 'slot.sav');
  await fs.writeFile(local, 'other');
  const id = await store.backup(game, 'manual');
  assert.equal((await store.history(game.id))[0].count, 2);
  await fs.writeFile(slot, 'level 2');
  await fs.unlink(local);
  await store.restore(game, id);
  assert.equal(await fs.readFile(slot, 'utf8'), 'level 1');
  assert.equal(await fs.readFile(local, 'utf8'), 'other');
  const history = await createSaveStore(data, path.dirname(data)).history();
  assert.equal(history.length, 2);
  const recovery = history.find((x) => x.reason === 'restore');
  await store.restore(game, recovery.id);
  assert.equal(await fs.readFile(slot, 'utf8'), 'level 2');
});

test('Proton and manual paths are deduplicated, symbolic links and other games rejected', async (t) => {
  const { store, game, root, dir, slot } = await fixture(t);
  await fs.mkdir(path.join(root, 'compat'));
  const prefix = path.join(root, 'compat', 'pfx');
  await fs.rename(game.winePrefix, prefix);
  game.protonCompatDataPath = path.dirname(prefix);
  const folder = dir.replace(game.winePrefix, prefix);
  await store.setFolder(game.id, folder);
  assert.equal((await store.scan(game)).files.length, 1);
  const id = await store.backup(game, 'manual');
  await assert.rejects(store.restore({ ...game, id: 'two' }, id), /Niebezpieczna/);
  await fs.symlink(slot, path.join(folder, 'alias'));
  await assert.rejects(store.backup(game, 'manual'), /Niebezpieczna/);
  await store.setFolder(game.id, '');
  await assert.rejects(store.read('../outside'), /uszkodzona/);
});

test('corrupt payload or manifest never overwrites a current save', async (t) => {
  const { store, game, slot } = await fixture(t);
  const id = await store.backup(game, 'manual');
  const info = await store.read(id);
  await fs.writeFile(slot, 'level 3');
  await fs.writeFile(path.join(store.location(id), info.entries[0].name), 'broken');
  await assert.rejects(store.restore(game, id), /uszkodzona/);
  await fs.writeFile(path.join(store.location(id), 'manifest.json'), '{}');
  await assert.rejects(store.restore(game, id), /uszkodzona/);
  assert.equal(await fs.readFile(slot, 'utf8'), 'level 3');
});

test('disk space check fails before publishing a backup', async (t) => {
  const { store, game } = await fixture(t);
  t.mock.method(fs, 'statfs', async () => ({ bavail: 0, bsize: 4096 }));
  await assert.rejects(store.backup(game, 'delete'), /Brak miejsca/);
  assert.deepEqual(await store.history(), []);
});

test('restore recreates missing subfolders without following redirected paths', async (t) => {
  const { store, game, dir, root, slot } = await fixture(t);
  const id = await store.backup(game, 'manual');
  await fs.rm(dir, { recursive: true });
  await store.restore(game, id);
  assert.equal(await fs.readFile(slot, 'utf8'), 'level 1');
  await fs.rm(dir, { recursive: true });
  await fs.symlink(root, dir);
  await assert.rejects(store.restore(game, id), /Niebezpieczna/);
  await assert.rejects(fs.stat(path.join(root, 'slot.sav')), { code: 'ENOENT' });
});

test('partial restore failure rolls back every replaced file', async (t) => {
  const { store, game, dir, slot } = await fixture(t);
  const second = path.join(dir, 'two.sav');
  await fs.writeFile(second, 'old');
  const id = await store.backup(game, 'manual');
  await fs.writeFile(slot, 'current');
  await fs.writeFile(second, 'current');
  const rename = fs.rename;
  t.mock.method(fs, 'rename', async (from, to) => {
    if (from.includes('.restore-') && to === second) throw Error('interrupted');
    return rename(from, to);
  });
  await assert.rejects(store.restore(game, id), /interrupted/);
  for (const file of [slot, second]) assert.equal(await fs.readFile(file, 'utf8'), 'current');
  assert.equal((await store.history(game.id)).length, 2);
});

test('a damaged manifest does not prevent access to valid history', async (t) => {
  const { store, game } = await fixture(t);
  const old = await store.backup(game, 'manual');
  const good = await store.backup(game, 'delete');
  await fs.writeFile(path.join(store.location(old), 'manifest.json'), 'broken');
  assert.deepEqual(
    (await store.history(game.id)).map((item) => item.id),
    [good]
  );
  assert.equal((await store.history()).filter((item) => item.reason === 'damaged').length, 1);
});
test('Unreal bootstrapper and shipping EXE include project saves for backups and mounts', async (t) => {
  const { root, game, store } = await fixture(t);
  const project = root + '/game/Demo',
    dir = project + '/Saved/SaveGames',
    exe = project + '/Binaries/Win64/Demo-Win64-Shipping.exe';
  await fs.mkdir(path.dirname(exe), { recursive: true });
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(exe, 'exe');
  await fs.writeFile(root + '/game/Demo.exe', 'exe');
  await fs.writeFile(dir + '/slot.sav', 'ok');
  for (const executable of [exe, root + '/game/Demo.exe']) {
    const target = { ...game, executable };
    assert.ok((await store.scan(target)).saveDirs.includes(dir));
    assert.equal((await store.read(await store.backup(target, 'delete'))).entries.length, 2);
  }
});
test('explicit transfer to a reinstalled game preserves current files and rejects a changed plan', async (t) => {
  const { root, game, store, slot } = await fixture(t);
  const id = await store.backup(game, 'delete');
  const target = { ...game, id: 'new', winePrefix: root + '/new' };
  const dest = slot.replace(game.winePrefix, target.winePrefix);
  await fs.mkdir(path.dirname(dest), { recursive: true });
  await fs.writeFile(dest, 'recent');
  const plan = await store.planTransfer(target, id);
  assert.deepEqual(plan, [dest]);
  await assert.rejects(store.restore(target, id, [slot]));
  await store.restore(target, id, plan);
  assert.equal(await fs.readFile(dest, 'utf8'), 'level 1');
  await store.restore(target, (await store.history(target.id))[0].id);
  assert.equal(await fs.readFile(dest, 'utf8'), 'recent');
});

test('Wine ↔ Proton maps profile names without copying a second Windows user', async (t) => {
  const { store, game, slot, root } = await fixture(t);
  const proton = { id: 'two', name: 'Proton', protonCompatDataPath: root + '/compat' };
  const dest = slot.replace(
    game.winePrefix + '/drive_c/users/bart',
    root + '/compat/pfx/drive_c/users/steamuser'
  );
  await fs.mkdir(root + '/compat/pfx/drive_c/users/steamuser', { recursive: true });
  const id = await store.backup(game, 'manual');
  assert.equal(await store.verify(id), 1);
  assert.deepEqual(await store.planTransfer(proton, id), [dest]);
  await store.restore(proton, id, [dest]);
  assert.equal(await fs.readFile(dest, 'utf8'), 'level 1');
  const back = await store.backup(proton, 'manual');
  assert.deepEqual(await store.planTransfer(game, back), [slot]);
});
test('transfer preserves the Unreal project root in either launcher direction', async (t) => {
  const { root, store } = await fixture(t);
  async function make(dir) {
    const project = dir + '/Demo',
      shipping = project + '/Binaries/Win64/Demo-Win64-Shipping.exe';
    await fs.mkdir(path.dirname(shipping), { recursive: true });
    await fs.writeFile(shipping, 'demo');
    await fs.writeFile(dir + '/Demo.exe', 'stub');
    return [dir + '/Demo.exe', shipping];
  }
  const old = await make(root + '/old'),
    next = await make(root + '/next');
  const slot = '/Demo/Saved/SaveGames/slot.sav';
  await fs.mkdir(path.dirname(root + '/old' + slot), { recursive: true });
  await fs.writeFile(root + '/old' + slot, 'one');
  for (const i of [0, 1]) {
    const id = await store.backup({ id: 'old', executable: old[i] }, 'manual');
    const game = { id: 'next', executable: next[1 - i] };
    const plan = await store.planTransfer(game, id);
    assert.deepEqual(plan, [root + '/next' + slot]);
    await store.restore(game, id, plan);
    assert.equal(await fs.readFile(plan[0], 'utf8'), 'one');
  }
});
test('explicit folder wins over an overlapping installation when transferring nested data', async (t) => {
  const { root, store } = await fixture(t);
  const a = root + '/old/slots',
    b = root + '/new/progress';
  await fs.mkdir(a + '/01', { recursive: true });
  await fs.mkdir(b, { recursive: true });
  await fs.writeFile(a + '/01/player.dat', 'value');
  await store.setFolder('old', a);
  await store.setFolder('next', b);
  const id = await store.backup({ id: 'old', executable: root + '/old/demo.exe' }, 'manual');
  const game = { id: 'next', executable: root + '/new/demo.exe' };
  assert.deepEqual(await store.planTransfer(game, id), [b + '/01/player.dat']);
  await store.restore(game, id, [b + '/01/player.dat']);
  assert.equal(await fs.readFile(b + '/01/player.dat', 'utf8'), 'value');
});
test('verification detects same-size corruption without attempting a restore', async (t) => {
  const { store, game, slot } = await fixture(t);
  const id = await store.backup(game, 'manual');
  await fs.writeFile(store.location(id) + '/00000/slot.sav', 'level 2');
  await assert.rejects(store.verify(id));
  assert.equal(await fs.readFile(slot, 'utf8'), 'level 1');
});
test('low space and I/O errors during restore leave the current slot and backup intact', async (t) => {
  const { store, game, slot, dir } = await fixture(t);
  const id = await store.backup(game, 'manual');
  await fs.writeFile(slot, 'live');
  const disk = t.mock.method(fs, 'statfs', async () => ({ bavail: 0, bsize: 4096 }));
  await assert.rejects(store.restore(game, id), /Brak miejsca/);
  disk.mock.restore();
  const copy = fs.copyFile;
  t.mock.method(fs, 'copyFile', async (...args) => {
    await copy(...args);
    if (args[1].includes('/.restore-')) throw Object.assign(Error('disk'), { code: 'EIO' });
  });
  await assert.rejects(store.restore(game, id), { code: 'EIO' });
  assert.deepEqual(await fs.readdir(dir), ['slot.sav']);
  assert.equal(await fs.readFile(slot, 'utf8'), 'live');
  assert.equal(await store.verify(id), 1);
});

test('beta.3 overlapping roots retain the selected source subfolder during migration', async (t) => {
  const { store, root } = await fixture(t);
  const source = root + '/demo/Data',
    target = root + '/new/slots';
  await fs.mkdir(source, { recursive: true });
  await fs.mkdir(target, { recursive: true });
  await fs.writeFile(source + '/old.sav', 'legacy');
  const id = await store.backup({ id: 'old', executable: root + '/demo/Test.exe' }, 'manual');
  assert.equal((await store.read(id)).entries[0].mode, 'game');
  await store.setFolder('old', source);
  await store.setFolder('new', target);
  const plan = await store.planTransfer({ id: 'new', executable: root + '/new/Test.exe' }, id);
  assert.deepEqual(plan, [target + '/old.sav']);
});
test('transfer stops when the Proton user has not been created', async (t) => {
  const { store, root, game } = await fixture(t);
  const id = await store.backup(game, 'manual');
  await fs.mkdir(root + '/compat/pfx/drive_c/users/Public', { recursive: true });
  await assert.rejects(
    store.planTransfer({ id: 'next', protonCompatDataPath: root + '/compat' }, id),
    /profilu Windows/
  );
});
test('a killed restore rolls back every slot on restart and preserves unexpected edits', async (t) => {
  const { store, game, slot, dir, data, root } = await fixture(t);
  const second = path.join(dir, 'z.sav');
  await fs.writeFile(second, 'old');
  const id = await store.backup(game, 'manual');
  await fs.writeFile(slot, 'before');
  await fs.writeFile(second, 'other');
  const script = [
    "const fs=require('node:fs/promises'),rename=fs.rename;",
    "fs.rename=async (src,dst)=>{await rename(src,dst);if(src===process.argv[1]&&dst.includes('/.previous-'))process.exit(71)};",
    "require('./save-backups.cjs').createSaveStore(process.argv[2],process.argv[3]).restore(JSON.parse(process.argv[4]),process.argv[5]);",
  ].join('\n');
  const child = require('node:child_process').spawnSync(
    process.execPath,
    ['-e', script, second, data, root + '/home', JSON.stringify(game), id],
    { cwd: __dirname, timeout: 10000 }
  );
  assert.equal(child.status, 71, String(child.stderr));
  const restarted = createSaveStore(data, root + '/home');
  await assert.rejects(restarted.ensureReady(game.id));
  await fs.writeFile(slot, 'outside edit');
  await assert.rejects(restarted.recover(game));
  assert.equal(await fs.readFile(slot, 'utf8'), 'outside edit');
  await fs.writeFile(slot, 'level 1');
  assert.equal(await restarted.recover(game), true);
  assert.equal(await restarted.recover(game), false);
  assert.deepEqual((await fs.readdir(dir)).sort(), ['slot.sav', 'z.sav']);
  assert.equal(await fs.readFile(slot, 'utf8'), 'before');
  assert.equal(await fs.readFile(second, 'utf8'), 'other');
});
test('restart completes cleanup after the committed restore without undoing it', async (t) => {
  const { store, slot, game, root, data, dir } = await fixture(t);
  const id = await store.backup(game, 'manual');
  await fs.writeFile(slot, 'replace this');
  const unlink = fs.unlink;
  const stub = t.mock.method(fs, 'unlink', async (file) => {
    if (file.includes('/.previous-')) throw Error('stop cleanup');
    return unlink(file);
  });
  await assert.rejects(store.restore(game, id), /stop cleanup/);
  stub.mock.restore();
  const next = createSaveStore(data, root + '/home');
  assert.ok((await next.pendingGames([game])).has(game.id));
  await next.recover(game);
  assert.deepEqual(await fs.readdir(dir), ['slot.sav']);
  assert.equal(await fs.readFile(slot, 'utf8'), 'level 1');
});
