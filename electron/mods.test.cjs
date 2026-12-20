const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { storeFor, rootFor } = require('./mods.cjs');

async function fixture(t) {
  const d = await fs.mkdtemp(path.join(os.tmpdir(), 'wgm-mod-test-'));
  t.after(() => fs.rm(d, { recursive: true, force: true }));
  const root = d + '/private/game';
  await fs.mkdir(root + '/Data', { recursive: true });
  await fs.writeFile(root + '/Demo.exe', 'fixture');
  await fs.writeFile(root + '/Data/Asset.txt', 'original');
  const game = {
    id: 'demo',
    wizardManaged: true,
    executable: root + '/Demo.exe',
    winePrefix: d + '/private/prefix',
    firejail: { privateDir: d + '/private', enabled: true },
  };
  const store = storeFor(d + '/manager', d + '/home');
  async function zip(name, names, link = false) {
    const file = d + '/' + name + '.zip';
    execFileSync('/usr/bin/python3', [
      '-I',
      '-c',
      `import sys,zipfile,json
with zipfile.ZipFile(sys.argv[1],"w") as out:
 for n in json.loads(sys.argv[2]):
  z=zipfile.ZipInfo(n)
  if sys.argv[3]=='true':z.external_attr=0o120777 << 16
  out.writestr(z,sys.argv[4])`,
      file,
      JSON.stringify(names),
      String(link),
      name,
    ]);
    return file;
  }
  async function add(name) {
    const preview = await store.preview(game, await zip(name, ['Wrapper/data/asset.txt']));
    assert.equal(preview.strip, 1);
    assert.deepEqual(preview.paths, [{ name: 'Data/Asset.txt', exists: true }]);
    await store.change(game, 'add', { ...preview, confirm: true });
    return preview;
  }
  return { d, game, store, root, zip, add };
}

test('ZIP rejects traversal, links, Windows aliases, executables and collisions without corrupting a previous pack', async (t) => {
  const { d, game, store, zip, add, root } = await fixture(t);
  await add('Safe');
  for (const names of [
    ['../outside.txt'],
    ['/abs.txt'],
    ['C:/bad.txt'],
    ['bad\\thing.txt'],
    ['CON.txt'],
    ['mod.dll'],
    ['tool.EXE'],
    ['script.ps1'],
    ['X.txt', 'x.txt'],
    ['foo.txt', 'foo.txt/nested.txt'],
  ]) {
    await assert.rejects(store.preview(game, await zip('bad', names)));
  }
  await assert.rejects(store.preview(game, await zip('link', ['link.txt'], true)));
  await assert.rejects(store.preview(game, await zip('MZmasked', ['look.txt'])));
  await fs.mkdir(d + '/folder');
  await fs.symlink(root + '/Data/Asset.txt', d + '/folder/x.txt');
  await assert.rejects(store.preview(game, d + '/folder'));
  assert.equal((await store.read(game.id)).mods.length, 1);
  assert.equal(await fs.readFile(root + '/Data/Asset.txt', 'utf8'), 'original');
  await assert.rejects(fs.access(d + '/outside.txt'));
});

test('folder mapping, cancel, conflict winner, reordered layers and disabled mods', async (t) => {
  const { d, game, store, add, root } = await fixture(t);
  const a = await add('Blue');
  await fs.mkdir(d + '/other');
  await fs.writeFile(d + '/other/asset.txt', 'other');
  await store.preview(game, d + '/other');
  await assert.rejects(store.map(game, 0, '../escape'));
  assert.equal((await store.map(game, 0, 'data')).replaced, 1);
  await store.change(game, 'cancel');
  const b = await add('Green');
  assert.equal((await store.inspect(game)).conflicts[0].winner, 'Green');
  assert.equal((await store.change(game, 'up', b)).conflicts[0].winner, 'Blue');
  const scan = async () => ({ files: [] });
  await assert.rejects(
    store.prepare(game, async () => ({ files: [{ path: root + '/save.sav' }] })),
    /zapisy/
  );
  const setup = await store.prepare(game, scan);
  assert.equal(await fs.readFile(setup.entry.stage + '/assets/Data/Asset.txt', 'utf8'), 'Blue');
  assert.equal(setup.executable, d + '/home/game/Demo.exe');
  await fs.writeFile(setup.entry.stage + '/writes/unknown', 'keep');
  await store.recover(game);
  assert.equal(await fs.readFile(setup.entry.stage + '/writes/unknown', 'utf8'), 'keep');
  await store.change(game, 'toggle', a);
  await store.change(game, 'remove', b);
  assert.equal(await store.prepare(game, scan), null);
  assert.equal(await fs.readFile(root + '/Data/Asset.txt', 'utf8'), 'original');
});

test('no whole-prefix mounts, no alias to another directory, no changes through a linked target', async (t) => {
  const { root, game, store, d, zip } = await fixture(t);
  await assert.rejects(rootFor({ ...game, launchScript: 'custom' }, d + '/manager'));
  await assert.rejects(
    rootFor({ ...game, executable: d + '/private/prefix/drive_c/demo.exe' }, d + '/manager')
  );
  await fs.symlink(d, root + '/linked');
  await assert.rejects(store.preview(game, await zip('bad', ['linked/item.txt'])), /dowiązanie/);
  await assert.rejects(rootFor(game, root + '/mods'));
});

test('full disk during manifest commit preserves state and allows retry, damaged data stops before launch', async (t) => {
  const { d, game, store, add, zip } = await fixture(t);
  await add('Blue');
  const next = await store.preview(game, await zip('Yellow', ['Data/new.txt']));
  const rename = fs.rename;
  const spy = t.mock.method(fs, 'rename', async (from, to) => {
    if (to.endsWith('manifest.json')) throw Object.assign(new Error('disk full'), { code: 'ENOSPC' });
    return rename(from, to);
  });
  await assert.rejects(store.change(game, 'add', { ...next, confirm: true }), { code: 'ENOSPC' });
  spy.mock.restore();
  assert.equal((await store.read(game.id)).mods.length, 1);
  await store.change(game, 'add', { ...next, confirm: true });
  const dir =
    d + '/manager/mods/' + require('node:crypto').createHash('sha256').update(game.id).digest('hex');
  await fs.writeFile(path.join(dir, next.id, '0'), 'damaged');
  await assert.rejects(
    store.prepare(game, async () => ({ files: [] })),
    /SHA256/
  );
  assert.deepEqual(
    (await fs.readdir(d)).filter((p) => p.startsWith('.wgm-mods-')),
    []
  );
});

test('recovery removes abandoned drafts but keeps confirmed mods', async (t) => {
  const { game, store, add, zip } = await fixture(t);
  await add('Blue');
  const preview = await store.preview(game, await zip('Draft', ['Data/file.txt']));
  const d = path.dirname(game.firejail.privateDir);
  const other = storeFor(d + '/manager', d + '/home');
  await other.recover(game);
  const dir =
    d + '/manager/mods/' + require('node:crypto').createHash('sha256').update(game.id).digest('hex');
  await assert.rejects(fs.stat(path.join(dir, 'draft-' + preview.id)), { code: 'ENOENT' });
  assert.equal((await other.inspect(game)).mods.length, 1);
});

test('mod launches bind dedicated automatic and manual saves and reject collisions', async (t) => {
  const { d, game, store, root, add } = await fixture(t);
  const saves = require('./save-backups.cjs').createSaveStore(d + '/manager', d + '/home');
  await add('Textures');
  await fs.mkdir(root + '/Saves');
  await fs.mkdir(root + '/Custom');
  await saves.setFolder(game.id, root + '/Custom');
  const setup = await store.prepare(game, saves.scan);
  const bindings = setup.args.flatMap((arg, i) => (arg === '--bind' ? [setup.args.slice(i + 1, i + 3)] : []));
  assert.deepEqual(
    bindings,
    ['Custom', 'Saves'].map((name) => [root + '/' + name, d + '/home/game/' + name])
  );
  await store.finish(game.id, setup.entry);
  await saves.setFolder(game.id, root + '/Data');
  await assert.rejects(store.prepare(game, saves.scan), /zapisy/);
  await saves.setFolder(game.id, root);
  await assert.rejects(store.prepare(game, saves.scan), /zapisy/);
  await saves.setFolder(game.id, '');
  await fs.writeFile(root + '/slot.sav', 'progress');
  await assert.rejects(store.prepare(game, saves.scan), /zapisy/);
  await assert.rejects(
    store.prepare(game, async () => ({ files: [], saveDirs: [root + '/../game/Saves'] })),
    /zapisy/
  );
});
test('moved EXE permits removal and disabling but requires explicit reassignment to activate', async (t) => {
  const { game, store, root, add } = await fixture(t);
  const first = await add('A'),
    second = await add('B');
  await fs.mkdir(root + '/new');
  await fs.writeFile(root + '/new/game.exe', 'file');
  const moved = { ...game, executable: root + '/new/game.exe' };
  await store.change(moved, 'remove', second);
  const state = await store.change(moved, 'toggle', first);
  assert.equal(state.previousRoot, root);
  await assert.rejects(store.change(moved, 'toggle', first));
  await assert.rejects(store.change(moved, 'rebind', { ...state, confirm: false }));
  await store.change(moved, 'rebind', { ...state, confirm: true });
  assert.equal((await store.change(moved, 'toggle', first)).mods[0].enabled, true);
});

test('first save in the overlay can be recovered individually after confirmation', async (t) => {
  const { game, d, root, store, add } = await fixture(t);
  const saves = require('./save-backups.cjs').createSaveStore(d + '/manager', d + '/home');
  const { restoreFile } = require('./mod-recovery.cjs');
  await add('X');
  const { entry } = await store.prepare(game, saves.scan);
  const where = entry.stage + '/writes';
  await fs.mkdir(where + '/Saves');
  await fs.writeFile(where + '/Saves/slot.sav', 'new');
  await fs.writeFile(where + '/run.exe', 'no');
  await fs.symlink('/missing', where + '/Saves/other.sav');
  assert.equal(await store.finish(game.id, entry), 1);
  const inspected = await store.inspect(game);
  assert.equal(inspected.pendingSaves, true);
  const [session] = inspected.sessions;
  const legacy = { ...session };
  delete legacy.recovery;
  assert.equal(
    await require('./mod-recovery.cjs').describeSessions([legacy], root, game.firejail.privateDir),
    true
  );
  assert.deepEqual(legacy.recovery, session.recovery);
  assert.deepEqual(session.recovery, [{ name: 'Saves/slot.sav', size: 3, save: true }]);
  const restore = (name, ok = true) =>
    restoreFile(
      game,
      store,
      saves,
      entry.id,
      name,
      async () => ok,
      async () => true
    );
  await assert.rejects(restore('run.exe'));
  await assert.rejects(restore('../slot.sav'));
  assert.equal(await restore('Saves/slot.sav', false), false);
  await assert.rejects(fs.access(root + '/Saves/slot.sav'));
  assert.equal(await restore('Saves/slot.sav'), true);
  assert.equal(await fs.readFile(root + '/Saves/slot.sav', 'utf8'), 'new');
  assert.equal((await store.inspect(game)).pendingSaves, false);
  await fs.writeFile(root + '/Saves/slot.sav', 'old');
  assert.equal((await store.inspect(game)).pendingSaves, true);
  await fs.writeFile(root + '/Saves/slot.sav', 'current');
  await restore('Saves/slot.sav');
  const [backup] = await saves.history(game.id);
  assert.equal(await fs.readFile(saves.location(backup.id) + '/00000/slot.sav', 'utf8'), 'current');
});

test('under HOME the overlay, working directory and persistent saves use the private mount', async (t) => {
  const { game, root, add, d } = await fixture(t);
  await add('Blue');
  await fs.mkdir(root + '/Saves');
  const store = storeFor(d + '/manager', d);
  const result = await store.prepare(game, async () => ({ files: [], saveDirs: [root + '/Saves'] }));
  const { args, entry } = result;
  assert.equal(result.executable, d + '/game/Demo.exe');
  assert.equal(result.cwd, '/');
  assert.equal(path.dirname(entry.stage), game.firejail.privateDir);
  assert.equal(args[args.indexOf('--chdir') + 1], d + '/game');
  assert.equal(args[args.indexOf('--bind') + 1], d + '/game/Saves');
  assert.ok(!args.some((a) => a.startsWith(game.firejail.privateDir + '/')));
  await store.finish(game.id, entry);
  await assert.rejects(fs.access(entry.stage));
});
