const { contextBridge, ipcRenderer } = require('electron');
// No desktop API in the streamed view.
contextBridge.exposeInMainWorld('streamLibrary', {
  play: (key) => ipcRenderer.send('stream:play', key),
  listen(onLibrary, onStarting, onError) {
    ipcRenderer.on('stream:library', (_event, data) => onLibrary(data));
    ipcRenderer.on('stream:starting', (_event, key) => onStarting(key));
    ipcRenderer.on('stream:problem', (_event, message) => onError(message));
  },
});
