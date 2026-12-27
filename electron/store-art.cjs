const fs = require('node:fs/promises');
const path = require('node:path');
const { artUrl } = require('./store-catalog.cjs');
const { digest, fetchBytes, save } = require('./store-tools.cjs');

function format(bytes) {
  if (!bytes || bytes.length < 12) return;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  if (bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'png';
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (bytes.toString('ascii', 4, 12) === 'ftypavif') return 'avif';
}

function storeArt(root, find, readLibrary) {
  const pending = new Map();
  let controller = new AbortController(),
    clearing;
  async function load(file, url, online, signal) {
    let bytes = await fs.readFile(file).catch(() => null);
    if (!format(bytes)) {
      if (!online) return null;
      bytes = await fetchBytes(url, {
        redirect: 'error',
        signal: AbortSignal.any([signal, AbortSignal.timeout(45000)]),
      });
      if (!format(bytes)) return null;
      signal.throwIfAborted();
      await save(file, bytes);
    }
    return 'data:image/' + format(bytes) + ';base64,' + bytes.toString('base64');
  }
  async function cover(id, kind) {
    if (clearing || !['header', 'portrait'].includes(kind)) return null;
    const { signal } = controller;
    const entry = find(id);
    // Disconnected profiles can still use the downloaded files, without contacting the store.
    const product = entry || (await readLibrary()).games.find((g) => g.id === id)?.store;
    if (signal.aborted || !product || !['gog', 'epic'].includes(product.store)) return null;
    const url = artUrl(product.store, product[kind] || product.header || product.portrait);
    if (!url) return null;
    const file = path.join(root, product.store, 'art', digest(url));
    if (!pending.has(file)) {
      pending.set(
        file,
        load(file, url, !!entry, signal).finally(() => pending.delete(file))
      );
    }
    return pending.get(file);
  }
  async function clear() {
    if (clearing) return clearing;
    controller.abort();
    clearing = Promise.allSettled([...pending.values()])
      .then(() =>
        Promise.all(
          ['gog', 'epic'].map((k) => fs.rm(path.join(root, k, 'art'), { recursive: true, force: true }))
        )
      )
      .finally(() => {
        controller = new AbortController();
        clearing = undefined;
      });
    return clearing;
  }
  return { cover, clear };
}
module.exports = { storeArt };
