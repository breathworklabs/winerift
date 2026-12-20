// A durable intent precedes the first live rename. The commit marker follows
// fsync of every affected directory. Both recovery paths are idempotent.
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

async function sync(file) {
  const handle = await fs.open(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}
function createJournal({ vault, hash, digest, stat, directory, unsafe, targets }) {
  const filename = (id) => path.join(vault, hash(id) + '.restore.json');
  const pending = async (id) => !!(await stat(filename(id)));
  async function pendingGames(games) {
    const names = new Set(
      await fs.readdir(vault).catch((error) => {
        if (error.code === 'ENOENT') return [];
        throw error;
      })
    );
    return new Set(games.filter((g) => names.has(path.basename(filename(g.id)))).map((g) => g.id));
  }
  async function ensureReady(id) {
    if (
      id
        ? await pending(id)
        : (await stat(vault)) && (await fs.readdir(vault)).some((f) => f.endsWith('.restore.json'))
    )
      throw new Error('Niedokończone przywracanie zapisów. Zamknij gry i uruchom ponownie WineRift.');
  }
  async function write(id, record) {
    const file = filename(id),
      tmp = file + '.' + randomUUID();
    try {
      await fs.writeFile(tmp, JSON.stringify(record), { mode: 0o600, flag: 'wx' });
      await sync(tmp);
      await fs.rename(tmp, file);
      await sync(vault);
    } finally {
      await fs.rm(tmp, { force: true });
    }
  }
  async function checksum(file) {
    const s = await stat(file);
    if (!s) return null;
    if (!s.isFile() || s.nlink !== 1) throw unsafe();
    return digest(file);
  }
  function paths(file, nonce) {
    if (!/^[a-f0-9-]{36}$/.test(nonce)) throw unsafe();
    const dir = path.dirname(file);
    return { file, tmp: path.join(dir, '.restore-' + nonce), old: path.join(dir, '.previous-' + nonce) };
  }
  async function recover(game) {
    if (!(await pending(game.id))) return false;
    await directory(vault);
    const journal = filename(game.id);
    if (!(await fs.lstat(journal)).isFile()) throw unsafe();
    const record = JSON.parse(await fs.readFile(journal, 'utf8'));
    const { id, transfer, entries, committed } = record;
    const files = await targets(game, id, transfer);
    if (typeof committed !== 'boolean' || files.length !== entries.length) throw unsafe();
    const actions = [];
    for (const [i, { path: file, sha }] of files.entries()) {
      const { nonce, before } = entries[i];
      if (entries[i].file !== file || (before !== null && !/^[a-f0-9]{64}$/.test(before))) throw unsafe();
      await directory(path.dirname(file));
      const { old, tmp } = paths(file, nonce);
      const saved = await checksum(old),
        staged = await checksum(tmp),
        current = await checksum(file);
      if ((saved !== null && saved !== before) || (staged !== null && staged !== sha)) throw unsafe();
      if (
        committed
          ? current !== sha
          : saved !== null || before === null
            ? current !== null && current !== sha
            : current !== before
      )
        throw unsafe();
      actions.push(async () => {
        await directory(path.dirname(file));
        if (
          (await checksum(file)) !== current ||
          (await checksum(old)) !== saved ||
          (await checksum(tmp)) !== staged
        )
          throw unsafe();
        if (committed) {
          if (saved !== null) await fs.unlink(old);
        } else if (saved !== null) await fs.rename(old, file);
        else if (before === null && current !== null) await fs.unlink(file);
        if (staged !== null) await fs.unlink(tmp);
      });
    }
    for (const apply of actions) await apply();
    for (const dir of new Set(files.map((f) => path.dirname(f.path)))) await sync(dir);
    await fs.unlink(journal);
    await sync(vault);
    return true;
  }
  async function apply(game, id, transfer, staged) {
    const dirs = new Set(staged.map((item) => path.dirname(item.file)));
    for (const dir of dirs) await sync(dir);
    const entries = staged.map(({ file, nonce, before }) => ({ file, nonce, before }));
    const record = { id, transfer, entries, committed: false };
    await write(game.id, record);
    try {
      for (const item of staged) {
        await directory(path.dirname(item.file));
        const now = await stat(item.file);
        if (
          now?.ino !== item.current?.ino ||
          now?.ctimeMs !== item.current?.ctimeMs ||
          (await stat(item.old))
        )
          throw unsafe();
        if (now) {
          await fs.rename(item.file, item.old);
          await sync(path.dirname(item.file));
        }
        await fs.rename(item.tmp, item.file);
      }
      for (const dir of dirs) await sync(dir);
      await write(game.id, { ...record, committed: true });
    } finally {
      await recover(game);
    }
  }
  return { paths, sync, apply, recover, pending, pendingGames, ensureReady };
}
module.exports = { createJournal };
