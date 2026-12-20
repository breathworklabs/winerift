const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { constants, createReadStream } = require('node:fs');
const { pipeline } = require('node:stream/promises');
const { createWriteStream } = require('node:fs');
const invalid = () => new Error('Niebezpieczna ścieżka zapisu lub dowiązanie.');
const savePattern = /(^|\/)(saves?|savegames?|saved games|save files|savedata|steamdata|profiles?)\//i;
const ext = /\.(sav|save|lsv|timber|savegame|ess|sl2|rpgsave|autosave)(\.bak)?$/i;
const safe =
  /\.(dat|bin|json|ini|cfg|txt|xml|profile|bak|slot|srm|rpgsave|sav|save|lsv|timber|savegame|ess|sl2|autosave)$/i;
async function filesIn(writes) {
  if ((await fs.realpath(writes)) !== writes) throw invalid();
  const files = [];
  let count = 0;
  async function visit(dir, depth) {
    if (depth > 32) throw invalid();
    for (const item of await fs.readdir(dir, { withFileTypes: true })) {
      if (++count > 100000) throw invalid();
      if (item.name.startsWith('.') || /[\\:\x00-\x1f]/.test(item.name)) continue;
      const file = path.join(dir, item.name);
      if (item.isDirectory()) await visit(file, depth + 1);
      if (!item.isFile() || !safe.test(item.name)) continue;
      const name = path.relative(writes, file);
      const stat = await fs.lstat(file);
      if (stat.nlink !== 1) continue;
      files.push({ name, size: stat.size, save: savePattern.test(name) || ext.test(name) });
    }
  }
  await visit(writes, 0);
  return files;
}
function validSession(session, root, priv) {
  return (
    !!session &&
    session.bytes > 0 &&
    session.root === root &&
    typeof session.stage === 'string' &&
    /^\.wgm-mods-[a-zA-Z0-9]{6}$/.test(path.basename(session.stage)) &&
    [priv, path.dirname(priv)].includes(path.dirname(session.stage))
  );
}
async function candidates(writes) {
  const files = await filesIn(writes);
  return files.sort((a, b) => Number(b.save) - Number(a.save)).slice(0, 500);
}
async function checksum(file) {
  const hash = require('node:crypto').createHash('sha256');
  for await (const chunk of createReadStream(file, { flags: constants.O_RDONLY | constants.O_NOFOLLOW }))
    hash.update(chunk);
  return hash.digest('hex');
}
async function hasChanges(session, files) {
  if (
    !/^\.wgm-mods-[a-zA-Z0-9]{6}$/.test(path.basename(session.stage)) ||
    (await fs.realpath(session.stage)) !== session.stage
  )
    throw invalid();
  const writes = path.join(session.stage, 'writes');
  for (const item of files ?? (await filesIn(writes))) {
    if (!item.save) continue;
    const name = item.name;
    if (
      !session.root ||
      typeof name !== 'string' ||
      path.resolve(session.root, name) !== session.root + '/' + name
    )
      throw invalid();
    const src = path.join(writes, name),
      target = path.join(session.root, name);
    const exists = await fs.lstat(src).catch((e) => {
      if (e.code !== 'ENOENT') throw e;
    });
    if (!exists) continue;
    if (!exists.isFile() || exists.nlink !== 1 || (await fs.realpath(src)) !== src) throw invalid();
    const current = await fs.lstat(target).catch((e) => {
      if (e.code !== 'ENOENT') throw e;
    });
    if (
      !current ||
      !current.isFile() ||
      current.size !== exists.size ||
      (await fs.realpath(target)) !== target ||
      (await checksum(src)) !== (await checksum(target))
    )
      return true;
  }
  return false;
}
async function describeSessions(sessions, root, priv) {
  let pending = false;
  for (const session of sessions) {
    if (!validSession(session, root, priv)) continue;
    if (!Array.isArray(session.recovery))
      session.recovery = await candidates(path.join(session.stage, 'writes')).catch(() => []);
    if (!pending) pending = await hasChanges(session, session.recovery).catch(() => true);
  }
  return pending;
}
async function restoreFile(game, store, saves, id, name, confirm, verifyStopped) {
  const session = (await store.listSessions(game.id)).find((e) => e.id === id && e.bytes > 0);
  const root = (await store.inspect(game)).root;
  const priv = game.firejail.privateDir;
  if (!validSession(session, root, priv)) throw invalid();
  const writes = path.join(session.stage, 'writes');
  const found = (await filesIn(writes)).find((f) => f.name === name);
  if (!found) throw invalid();
  const src = path.join(writes, name),
    target = path.join(root, name);
  const original = await fs.lstat(target).catch((e) => {
    if (e.code !== 'ENOENT') throw e;
  });
  if (original && (!original.isFile() || !found.save)) throw invalid();
  if (!(await confirm(target, !!original))) return false;
  if (!(await verifyStopped())) throw invalid();
  if ((await store.inspect(game)).root !== root || (await fs.realpath(src)) !== src) throw invalid();
  let dir = root;
  for (const part of name.split('/').slice(0, -1)) {
    dir = path.join(dir, part);
    await fs.mkdir(dir, { mode: 0o700 }).catch((e) => {
      if (e.code !== 'EEXIST') throw e;
    });
    if ((await fs.realpath(dir)) !== dir || !(await fs.lstat(dir)).isDirectory()) throw invalid();
  }
  if (original) {
    if (
      !(await saves.scan(game)).files.some((file) => file.path === target) ||
      !(await saves.backup(game, 'restore'))
    )
      throw invalid();
  }
  const tmp = path.join(dir, '.wgm-' + randomUUID());
  try {
    await pipeline(
      createReadStream(src, { flags: constants.O_RDONLY | constants.O_NOFOLLOW }),
      createWriteStream(tmp, { mode: 0o600, flags: 'wx' })
    );
    if (
      (await fs.stat(tmp)).size !== found.size ||
      (await fs.realpath(dir)) !== dir ||
      !(await verifyStopped())
    )
      throw invalid();
    if (original) {
      const current = await fs.lstat(target);
      if (current.ino !== original.ino || current.ctimeMs !== original.ctimeMs) throw invalid();
      await fs.rename(tmp, target);
    } else await fs.link(tmp, target);
  } finally {
    await fs.rm(tmp, { force: true });
  }
  return true;
}
module.exports = { candidates, describeSessions, restoreFile, hasChanges };
