const fs = require('node:fs/promises');
const test = require('node:test');
const assert = require('node:assert/strict');
const { registerStorage } = require('./storage.cjs');
const { randomUUID } = require('node:crypto');

async function setup(t) {
  const base = await fs.mkdtemp('/tmp/wgm-storage-');
  t.after(() => fs.rm(base, { force: true, recursive: true }));
  const priv = base + '/private';
  const stage = await fs.mkdtemp(base + '/.wgm-mods-');
  const prefix = priv + '/prefix';
  const update = priv + '/.dxvk-update-1';
  const session = randomUUID();
  const save = base + '/save';
  const games = [
    { id: 'one', name: 'One', winePrefix: prefix, wizardManaged: true, firejail: { privateDir: priv } },
  ];
  for (const dir of [prefix, stage + '/writes', update, priv + '/.dxvk-backup', save])
    await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  await fs.writeFile(
    update + '/manifest.json',
    JSON.stringify({ version: 1, files: { 'user.reg': 'a'.repeat(64) } })
  );
  const ipc = {},
    trashed = [],
    forgot = [];
  const options = { stopped: true, confirm: async () => ({ response: 0 }) };
  registerStorage({
    ipcMain: { handle: (key, fn) => (ipc[key] = fn) },
    readLibrary: async () => ({ games }),
    saves: { history: async () => [{ id: 's1', gameName: 'One', gameId: 'one' }], location: () => save },
    modStore: {
      location: () => base + '/mods',
      listSessions: async () => [{ id: session, stage, bytes: 100 }],
      forgetSession: (g, id) => forgot.push([g, id]),
    },
    shell: { trashItem: async (file) => trashed.push(file) },
    gate: { write: (fn) => fn },
    serializeLibrary: (fn) => fn(),
    dialog: { showMessageBox: () => options.confirm() },
    verifyGameStopped: () => options.stopped,
    uiText: (s) => s,
  });
  return {
    stage,
    update,
    save,
    games,
    options,
    session,
    trashed,
    forgot,
    list: ipc['storage:list'],
    trash: (id) => ipc['storage:trash']({}, id),
  };
}
test('storage allows only selected backups and completed mod sessions, after confirmation', async (t) => {
  const { list, trash, stage, save, session, options, trashed, forgot } = await setup(t);
  const rows = await list();
  assert.deepEqual(
    rows
      .filter((r) => r.removable)
      .map((r) => r.kind)
      .sort(),
    ['dxvk', 'save', 'session']
  );
  assert.ok(rows.every((r) => !r.file && Number.isFinite(r.bytes) && r.bytes >= 0));
  for (const r of rows.filter((r) => !r.removable)) await assert.rejects(trash(r.id));
  const id = rows.find((r) => r.kind === 'save').id;
  await assert.rejects(trash(save));
  options.stopped = false;
  await assert.rejects(trash(id));
  options.stopped = true;
  options.confirm = async () => ({ response: 1 });
  assert.equal(await trash(id), false);
  assert.deepEqual(trashed, []);
  options.confirm = async () => ({ response: 0 });
  await trash(id);
  await trash(rows.find((r) => r.kind === 'session').id);
  assert.deepEqual(trashed, [save, stage]);
  assert.deepEqual(forgot, [['one', session]]);
});
test('refuses changed directories, game paths, unrecognized DXVK backups and unexpected mod contents', async (t) => {
  const { list, trash, stage, save, update, games, options, trashed } = await setup(t);
  const id = (await list()).find((r) => r.kind === 'save').id;
  options.confirm = async () => {
    await fs.rename(save, save + '.old');
    await fs.symlink(save + '.old', save);
    return { response: 0 };
  };
  await assert.rejects(trash(id));
  assert.deepEqual(trashed, []);
  games.push({ id: 'two', name: 'Two', executable: stage + '/writes/game.exe' });
  await fs.writeFile(update + '/manifest.json', '{}');
  assert.ok((await list()).every((r) => !r.removable));
  games.pop();
  await fs.writeFile(stage + '/other', 'preserve');
  assert.ok((await list()).every((r) => !r.removable));
});
