const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

// These are local user records, separate from both Steam's installation and the
// optional account cache. Serialize updates so late writes cannot revert a session.
function playStore(directory, filename) {
  const file = path.join(directory, filename);
  let data = {},
    loaded,
    pending = Promise.resolve();
  async function read() {
    const info = await fs.lstat(file).catch((e) => {
      if (e.code !== 'ENOENT') throw e;
    });
    if (!info) return;
    if (!info.isFile() || info.size > 32 * 1024 * 1024) throw Error('Invalid local Steam records');
    const state = JSON.parse(await fs.readFile(file, 'utf8'));
    if (state?.version !== 1 || !state.games || typeof state.games !== 'object' || Array.isArray(state.games))
      throw Error('Invalid local Steam records');
    data = state.games;
  }
  const ready = () => (loaded ??= read());
  function update(id, change) {
    const task = pending.then(async () => {
      await ready();
      const next = { ...data, [id]: change(data[id]) };
      const tmp = file + '.' + randomUUID();
      try {
        await fs.mkdir(directory, { mode: 0o700, recursive: true });
        await fs.writeFile(tmp, JSON.stringify({ version: 1, games: next }), {
          flag: 'wx',
          mode: 0o600,
          flush: true,
        });
        await fs.rename(tmp, file);
        data = next;
      } finally {
        await fs.rm(tmp, { force: true }).catch(() => {});
      }
    });
    pending = task.catch(() => {});
    return task;
  }
  return { ready, get: (id) => data[id], ids: () => Object.keys(data).map(Number), update };
}

module.exports = { playStore };
