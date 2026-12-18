const fs = require('node:fs/promises');
const path = require('node:path');
const { fetchSteamImage } = require('./image-cache.cjs');
const MIME = { jpg:'image/jpeg', png:'image/png', webp:'image/webp', avif:'image/avif' };
function registerImageCacheIpc(ipcMain,policy) {
  ipcMain.handle('artwork:local', async (_event, id) => {
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,200}$/.test(id)) return null;
    const file = path.join(path.dirname(policy.cacheRoot), 'covers', id + '.jpg');
    try {
      const info = await fs.lstat(file);
      if (!info.isFile() || info.size > 4 * 1024 * 1024) return null;
      const bytes = await fs.readFile(file);
      if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
      return 'data:image/jpeg;base64,' + bytes.toString('base64');
    } catch (error) {
      if (error.code !== 'ENOENT') console.warn('Local cover unavailable', error.code);
      return null;
    }
  });
  ipcMain.handle('image-cache:steam', (_event,url,kind) =>
    policy.run('images',[url,kind],async (fetchImpl,persist,signal)=>{
      const result = await fetchSteamImage(url,{cacheRoot:policy.cacheRoot,kind,fetchImpl,persist,signal});
      if(!persist) return result;
      const mime=MIME[path.extname(result).slice(1).toLowerCase()];
      if(!mime) throw Error('Invalid image format');
      return 'data:'+mime+';base64,'+(await fs.readFile(result)).toString('base64');
    }));
}
module.exports = {registerImageCacheIpc};
