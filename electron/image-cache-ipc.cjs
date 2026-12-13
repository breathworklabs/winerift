const fs = require('node:fs/promises');
const path = require('node:path');
const { fetchSteamImage } = require('./image-cache.cjs');
const MIME = { jpg:'image/jpeg', png:'image/png', webp:'image/webp', avif:'image/avif' };
function registerImageCacheIpc(ipcMain,policy) {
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
