// Xvfb only, with a new --user-data-dir=/tmp/wgm-path-XXXXXX.
const assert = require('node:assert/strict');
const { app } = require('electron');
assert.match(app.getPath('userData'), /^\/tmp\/wgm-path-[a-zA-Z0-9]+$/);
app.once('browser-window-created', (_, win) => {
  const run = (code) => win.webContents.executeJavaScript(code);
  async function wait(expr) {
    for (let i = 0; i < 100; i++) {
      if (await run('Boolean(' + expr + ')')) return;
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
    throw Error(expr);
  }
  win.webContents.once('did-finish-load', async () => {
    try {
      await wait('document.querySelector("button.side-add[aria-label=\'Dodaj grę\']")');
      await run('document.querySelector("button.side-add[aria-label=\'Dodaj grę\']").click()');
      await wait('document.querySelector(".wizard-mode button")');
      for (const index of [0, 1]) {
        await run('document.querySelectorAll(".wizard-mode button")[' + index + '].click()');
        for (const [file, warning] of [
          ['/var/tmp/Test.exe', true],
          ['/srv/Test.exe', false],
        ]) {
          await run(`(()=>{
        const field=document.querySelector('.wizard-path input');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field,${JSON.stringify(file)});
        field.dispatchEvent(new Event('input',{bubbles:true}));
     })()`);
          await wait('!!document.querySelector(".wizard-temp-warning") === ' + warning);
        }
      }
      console.log('PASS temp path warning in both wizard modes');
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
