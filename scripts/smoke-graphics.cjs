// Exercise the renderer, preload and real filesystem handlers against disposable INI files.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
if (!process.versions.electron) {
  const flags = require('./smoke-display.cjs')();
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'graphics-smoke-'));
  try {
    const result = require('node:child_process').spawnSync(
      require('electron'),
      [...flags, '--user-data-dir=' + root, __filename],
      { stdio: 'inherit', timeout: 35000, env: { ...process.env, VITE_DEV_SERVER_URL: '' } }
    );
    if (result.error) throw result.error;
    assert.equal(result.status, 0);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
} else {
  const { app, ipcMain } = require('electron');
  const root = app.getPath('userData');
  assert.ok(path.basename(root).startsWith('graphics-smoke-'));
  const dir = path.join(root, 'private', 'game');
  const exe = path.join(dir, 'Demo.exe');
  const ini = path.join(dir, 'ReShade.ini');
  const original =
    '[GENERAL]\nCurrentPresetPath=Original.ini\n[INPUT]\nKeyOverlay=36,0,0,0\nKeyEffects=0,0,0,0\n';
  fs.mkdirSync(path.join(dir, '.steam-reshade-backup'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.steam-reshade-backup', 'installed'), 'firejail-game-manager\n');
  fs.writeFileSync(exe, require('./pe-fixture.cjs')());
  fs.writeFileSync(path.join(dir, 'dxgi.dll'), require('./pe-fixture.cjs')(true));
  fs.writeFileSync(ini, original);
  fs.writeFileSync(path.join(dir, 'Original.ini'), 'Techniques=Test@Test.fx\n');
  fs.writeFileSync(path.join(dir, 'ReShade.log'), "Successfully compiled 'C:\\Test.fx'\n");
  for (const name of ['Shaders', 'Textures'])
    fs.mkdirSync(path.join(dir, 'reshade-shaders', name), { recursive: true });
  const target = path.join(root, 'second');
  fs.mkdirSync(target);
  fs.writeFileSync(path.join(target, 'Other.exe'), require('./pe-fixture.cjs')());
  fs.writeFileSync(path.join(target, 'dxgi.dll'), 'unrelated');
  fs.writeFileSync(
    path.join(root, 'library.json'),
    JSON.stringify({
      version: 1,
      games: [
        {
          id: 'fixture',
          name: 'Fixture',
          executable: exe,
          wizardManaged: true,
          winePrefix: path.join(path.dirname(dir), 'prefix'),
          firejail: { enabled: true, privateDir: path.dirname(dir) },
          installedVersion: 'test',
          hltb: {},
          steam: { name: 'Test' },
        },
        {
          id: 'target',
          name: 'Other',
          executable: path.join(target, 'Other.exe'),
          hltb: {},
          steam: { name: 'Other' },
        },
      ],
    })
  );
  const prefix = path.join(path.dirname(dir), 'prefix');
  for (const folder of ['system32', 'syswow64']) {
    const system = path.join(prefix, 'drive_c/windows', folder);
    fs.mkdirSync(system, { recursive: true });
    for (const dll of ['dxgi', 'd3d11'])
      fs.writeFileSync(path.join(system, dll + '.dll'), 'DXVK: \x003.2.1\x00');
  }
  fs.writeFileSync(
    path.join(prefix, 'user.reg'),
    '[Software\\Wine\\DllOverrides]\n"*dxgi"="native"\n"*d3d11"="native"\n'
  );
  const fetchLive = global.fetch;
  global.fetch = async (url) => {
    if (url === 'https://api.github.com/repos/doitsujin/dxvk/releases/latest') {
      if (process.env.CHECK_DXVK) return fetchLive(url);
      return {
        ok: true,
        json: async () => ({
          tag_name: 'v3.3',
          assets: [
            {
              name: 'dxvk-3.3.tar.gz',
              browser_download_url:
                'https://github.com/doitsujin/dxvk/releases/download/v3.3/dxvk-3.3.tar.gz',
              digest: 'sha256:' + 'a'.repeat(64),
            },
          ],
        }),
      };
    }
    throw Error('Offline');
  };
  app.once('browser-window-created', (_, win) =>
    win.webContents.once('did-finish-load', async () => {
      const run = (expr) =>
        win.webContents.executeJavaScript(expr).catch((error) => {
          console.error(expr);
          throw error;
        });
      async function until(expr) {
        for (let i = 0; i < 100; i++) {
          if (await run('Boolean(' + expr + ')')) return;
          await new Promise((resolve) => setTimeout(resolve, 60));
        }
        throw Error(expr + ' ' + (await run('document.body.innerText.slice(-1600)')));
      }
      try {
        await until('document.querySelector(".game-row")');
        await run('document.querySelector(".first-choice .privacy-actions .secondary")?.click()');
        await until('!document.querySelector(".first-choice")');
        await run('window.confirm=()=>true;document.querySelector(".game-row").click()');
        await until('document.querySelector(".detail-tabs")');
        await run(
          '[...document.querySelectorAll(".detail-tabs button")].find(b=>b.textContent.includes("ReShade")).click()'
        );
        await until('document.querySelector(".graphics-report")?.innerText.includes("1/1")');
        await until('document.querySelector(".reshade-panel select")?.options.length>=5');
        await run(
          `const fold=[...document.querySelectorAll(".graphics-report details")].find(d=>d.querySelector("summary").textContent.includes("DXVK"));fold.open=true;fold.querySelector("button").click()`
        );
        await until('document.querySelector(".graphics-report").innerText.match(/DXVK [0-9]+[.][0-9]+/)');
        await run('fold.open=false');
        // Check the actions and tabs stay clickable above the game artwork.
        await until('document.querySelector(".launch-check:not([data-status=loading])")');
        assert.equal(await run('document.querySelectorAll(".launch-actions button").length'), 3);
        await run(`
        document.querySelector(".detail-layout").style.minHeight="180vh";
        document.querySelector(".content").scrollTop=600;
      `);
        await until(`document.querySelector(".content").scrollTop>500 &&
        [...document.querySelectorAll(".launch-actions button, .detail-tabs button")].every(button=>{
          const r=button.getBoundingClientRect();
          return button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
        })`);
        await run(`
        document.querySelector(".launch-actions button").click();
        document.querySelector(".launch-actions button:nth-child(2)").click();
      `);
        await until(
          'document.querySelector(".launch-actions button[aria-expanded=true]") && document.querySelector(".launch-path")'
        );
        await run(`
        document.querySelector(".launch-actions button").click();
        document.querySelector(".content").scrollTop=0;
        document.querySelector(".detail-layout").style.minHeight="";
      `);
        const names = await run(
          'Array.from(document.querySelector(".reshade-panel select").options,o=>o.value)'
        );
        for (const name of ['Natural', 'Balanced', 'Vivid', 'Sharp'])
          assert.ok(names.includes(name + '.ini'));
        assert.equal(await run('document.querySelectorAll(".rs-fold[open]").length'), 0);
        assert.deepEqual(
          await run('Array.from(document.querySelectorAll(".rs-shortcuts select"),s=>s.value)'),
          ['36', '0']
        );
        await run('document.querySelector(".graphics-report .rs-title button").click()');
        await until('document.querySelector(".rs-shortcuts button:enabled")');
        await run('document.querySelector(".rs-shortcuts button").click()');
        await until(
          'document.querySelector(".rs-restore") && document.querySelector(".rs-shortcuts select").value==="46"'
        );
        const changed = fs.readFileSync(ini, 'utf8');
        assert.match(changed, /\[INPUT\][\s\S]*KeyOverlay=46,0,0,0/);
        assert.match(changed, /KeyEffects=35,0,0,0/);
        assert.match(changed, /CurrentPresetPath=Original.ini/);
        await run('document.querySelector(".rs-maintenance summary").click()');
        await run('document.querySelector(".rs-restore").click()');
        await until('document.querySelector(".rs-shortcuts select").value==="36"');
        assert.equal(fs.readFileSync(ini, 'utf8'), original);
        await run('document.querySelector(".rs-maintenance .rs-body button").click()');
        await until('document.querySelector(".rs-restore")');
        await run('document.querySelector(".rs-restore").click()');
        await until('!document.querySelector(".rs-restore")');
        await run(
          `const preset=document.querySelector(".reshade-panel select");preset.value="Sharp.ini";preset.dispatchEvent(new Event("change",{bubbles:true}))`
        );
        await run('document.querySelector(".reshade-panel button").click()');
        await until('document.querySelector(".reshade-panel .rs-title")?.innerText.includes("Sharp.ini")');
        assert.match(fs.readFileSync(ini, 'utf8'), /CurrentPresetPath=ReShadePreset.ini/);
        assert.equal(
          fs.readFileSync(path.join(dir, 'ReShadePreset.ini'), 'utf8'),
          fs.readFileSync(path.join(root, 'presets', 'Sharp.ini'), 'utf8')
        );
        // Simulate the installer, keeping real preload and IPC progress delivery.
        const dxvk = require('../electron/dxvk.cjs');
        dxvk.inspectDxvk = async () => ({ detected: false, canInstall: true, backup: false });
        let finish,
          started = 0;
        dxvk.installDxvk = async (_, options) => {
          started++;
          options.progress('download', 2500000, 5000000);
          await new Promise((resolve) => {
            finish = resolve;
          });
        };
        await run('document.querySelector(".graphics-report .rs-title button").click()');
        await until('document.querySelector(".rs-shortcuts button:enabled")');
        await run('document.querySelector(".rs-shortcuts button").click()');
        await until('document.querySelector(".rs-restore")');
        await run(
          `const dxFold=[...document.querySelectorAll(".graphics-report details")].find(d=>d.querySelector("summary").textContent.includes("DXVK"));dxFold.open=true`
        );
        await until(
          'dxFold.querySelector("button:enabled")?.textContent.match(/Instaluj DXVK|Install DXVK/)'
        );
        await run('dxFold.querySelector("button").click()');
        await until('document.querySelector(".dxvk-dialog[open]")');
        assert.equal(
          await run('document.activeElement===document.querySelector(".dxvk-dialog button")'),
          true
        );
        await run('document.querySelector(".dxvk-dialog button").click()');
        await until('!document.querySelector(".dxvk-dialog")');
        assert.equal(started, 0);
        await run('dxFold.querySelector("button").click()');
        await until('document.querySelector(".dxvk-dialog[open]")');
        await run('document.querySelector(".dxvk-dialog .rs-primary").click()');
        await until('document.querySelector(".dxvk-dialog progress")?.value===50');
        assert.equal(started, 1);
        finish();
        await until('document.querySelector(".dxvk-dialog .rs-primary")');
        assert.equal(await run('document.querySelector(".dxvk-dialog [role=alert]")'), null);
        await run('document.querySelector(".dxvk-dialog button").click()');
        await until('!document.querySelector(".dxvk-dialog")');
        fs.writeFileSync(
          path.join(dir, 'ReShade.log'),
          'DXGI_ERROR_UNSUPPORTED\n| ERROR | Failed to create empty texture resource!'
        );
        await run('document.querySelectorAll(".detail-tabs button")[0].click()');
        await until('document.querySelector(".diagnosis article button")');
        await run('document.querySelector(".diagnosis article button").click()');
        await until('document.querySelector(".dxvk-dialog[open]")');
        await run('document.querySelector(".dxvk-dialog button").click()');
        assert.equal(started, 1);
        await run(
          '[...document.querySelectorAll(".detail-tabs button")].find(b=>/Diagnost/.test(b.textContent)).click()'
        );
        await until(
          'document.querySelector(".diagnosis article code")?.textContent.includes("texture resource")'
        );
        fs.writeFileSync(path.join(dir, 'ReShade.log'), 'normal launch');
        await run('document.querySelector(".diagnosis .diagnostics-card-heading button").click()');
        await until(
          '!document.querySelector(".diagnosis article") && document.querySelector(".diagnosis small")'
        );
        await run('document.querySelectorAll(".game-row")[1].click()');
        await run(
          '[...document.querySelectorAll(".detail-tabs button")].find(b=>b.textContent.includes("ReShade")).click()'
        );
        await until(
          'document.querySelector(".reshade-workflow label select")?.options[1]?.value==="d3d9.dll"'
        );
        await run(`const proxySelect=document.querySelector(".reshade-workflow label select");
        proxySelect.value="d3d9.dll";proxySelect.dispatchEvent(new Event("change",{bubbles:true}))`);
        await until('document.querySelector(".rs-card .rs-primary:enabled")');
        await run('document.querySelector(".rs-card .rs-primary").click()');
        await until('document.querySelector(".rs-diagnostics")?.textContent.includes("D3D9")');
        assert.deepEqual(fs.readFileSync(path.join(target, 'd3d9.dll')), require('./pe-fixture.cjs')(true));
        await run('document.querySelector(".reshade-panel .rs-danger").click()');
        await until('document.querySelector(".rs-inactive")');
        assert.equal(fs.existsSync(path.join(target, 'd3d9.dll')), false);
        assert.equal(fs.readFileSync(path.join(target, 'dxgi.dll'), 'utf8'), 'unrelated');
        console.log('PASS D3D9 copy and uninstall');
        console.log('PASS graphics report, repair, restore, presets, DXVK progress and launch diagnosis');
        app.exit(0);
      } catch (e) {
        console.error(e);
        app.exit(1);
      }
    })
  );
  require('../electron/main.cjs');
  ipcMain.removeHandler('metadata:steam-details');
  ipcMain.handle('metadata:steam-details', () => null);
}
