// Run with a fresh --user-data-dir=/tmp/wgm-sandbox-XXXXXX under Xvfb.
const { app, ipcMain, session } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const dir = app.getPath('userData');
assert.match(dir, /^\/tmp\/wgm-sandbox-[a-zA-Z0-9]+$/);
assert.ok(!app.commandLine.hasSwitch('no-sandbox'));
const preload = path.join(dir, 'sandbox-test.cjs');
fs.writeFileSync(
  preload,
  `require('electron').ipcRenderer.send('sandbox:test',process.sandboxed,process.contextIsolated)`,
  { flag: 'wx' }
);
let flags;
ipcMain.once('sandbox:test', (_, sandbox, isolated) => {
  flags = { sandbox, isolated };
});
app.whenReady().then(() => {
  session.defaultSession.registerPreloadScript({ type: 'frame', filePath: preload });
});
app.once('browser-window-created', (_, win) => {
  win.webContents.once('did-finish-load', async () => {
    try {
      const ui = await win.webContents.executeJavaScript(
        "Boolean(window.gameManager && document.querySelector('.sidebar'))"
      );
      console.log({ flags, ui, version: process.versions.electron });
      assert.deepEqual(flags, { sandbox: true, isolated: true });
      assert.ok(ui);
      app.exit(0);
    } catch (e) {
      console.error(e);
      app.exit(1);
    }
  });
});
global.fetch = async () => {
  throw Error('offline');
};
require('../electron/main.cjs');
