const fs = require('node:fs/promises');
const path = require('node:path');
const { digest, read, save } = require('./store-tools.cjs');

const day = 86400000;
const maxBytes = 2 * 1024 * 1024;

// Cache only normalized results. Queries and account identifiers never appear in filenames.
function lookupCache(dir) {
  const filename = (key) => digest(JSON.stringify(key)) + '.json';
  const file = (key) => path.join(dir, filename(key));
  const writes = new Set();
  let generation = 0;
  async function entry(key) {
    const current = generation;
    try {
      const name = file(key);
      const stat = await fs.lstat(name);
      if (!stat.isFile() || stat.size > maxBytes) return;
      const data = await read(name);
      const age = Date.now() - data.checked;
      const ttl = Array.isArray(data.value) && !data.value.length ? day : 7 * day;
      if (current === generation && Number.isSafeInteger(data.checked) && age >= 0 && age < ttl)
        return { value: data.value, expiresAt: data.checked + ttl };
    } catch {
      // Missing or damaged entries are ordinary cache misses.
    }
  }
  async function get(key) {
    return (await entry(key))?.value;
  }
  // A large catalog usually has only a handful of entries saved on disk.
  async function index() {
    const files = new Set(await fs.readdir(dir).catch(() => []));
    return (key) => files.has(filename(key));
  }
  async function put(key, value, current) {
    if (current !== generation || value == null) return;
    const data = JSON.stringify({ checked: Date.now(), value });
    if (Buffer.byteLength(data) > maxBytes) return;
    const write = save(file(key), data).catch(() => {});
    writes.add(write);
    try {
      await write;
    } finally {
      writes.delete(write);
    }
  }
  async function clear() {
    generation++;
    await Promise.all([...writes]);
    await fs.rm(dir, { recursive: true, force: true });
  }
  return {
    get,
    entry,
    index,
    put,
    clear,
    get generation() {
      return generation;
    },
  };
}

module.exports = { lookupCache };
