const fs = require('node:fs/promises');
const path = require('node:path');
const { fetchSteamImage } = require('./image-cache.cjs');
const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', avif: 'image/avif' };
function registerImageCacheIpc(ipcMain, policy) {
  async function local(id, kind) {
    const file = path.join(
      path.dirname(policy.cacheRoot),
      'covers',
      id + (kind === 'poster' ? '.poster.png' : kind === 'logo' ? '.logo.png' : '.jpg')
    );
    try {
      const info = await fs.lstat(file);
      if (!info.isFile() || info.size > 4 * 1024 * 1024) return null;
      const bytes = await fs.readFile(file);
      if (kind === 'logo' || kind === 'poster') {
        if (!bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return null;
        return 'data:image/png;base64,' + bytes.toString('base64');
      }
      if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
      return 'data:image/jpeg;base64,' + bytes.toString('base64');
    } catch (error) {
      if (error.code !== 'ENOENT') console.warn('Local cover unavailable', error.code);
      return null;
    }
  }
  ipcMain.handle('artwork:local', async (_event, id) => {
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,200}$/.test(id)) return {};
    const [logo, poster, cover] = await Promise.all([local(id, 'logo'), local(id, 'poster'), local(id)]);
    return { logo, poster, cover };
  });
  ipcMain.handle('image-cache:steam', (_event, url, kind) =>
    policy.run('images', [url, kind], async (fetchImpl, persist, signal) => {
      const result = await fetchSteamImage(url, {
        cacheRoot: policy.cacheRoot,
        kind,
        fetchImpl,
        persist,
        signal,
      });
      if (!persist) return result;
      const mime = MIME[path.extname(result).slice(1).toLowerCase()];
      if (!mime) throw Error('Invalid image format');
      return 'data:' + mime + ';base64,' + (await fs.readFile(result)).toString('base64');
    })
  );
}
module.exports = { registerImageCacheIpc };
