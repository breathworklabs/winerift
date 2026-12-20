// Run in Xvfb with an empty disposable directory outside HOME. No library access.
const fs = require('node:fs/promises');
const assert = require('node:assert/strict');
const path = require('node:path');
const { promisify } = require('node:util');
const exec = promisify(require('node:child_process').execFile);
const { storeFor } = require('../electron/mods.cjs');
async function run() {
  assert.ok(process.env.XAUTHORITY?.includes('xvfb-run.'));
  const dir = await fs.mkdtemp(path.join(process.argv[2], 'mods-'));
  console.log(dir);
  const home = process.env.HOME,
    store = storeFor(path.join(dir, 'manager'), home);
  const wine = await fs.realpath('/usr/local/bin/wine');
  const proton = process.argv[3];
  const cmd = path.resolve(wine, '../../lib/wine/x86_64-windows/cmd.exe');
  const saves = require('../electron/save-backups.cjs').createSaveStore(path.join(dir, 'manager'), home);
  const scan = saves.scan;
  for (const runtimeKind of ['wine', 'proton']) {
    const priv = path.join(dir, runtimeKind),
      isProton = runtimeKind === 'proton';
    await fs.mkdir(priv);
    const prefix = isProton ? 'proton-prefix/pfx' : 'prefix';
    const env = { ...process.env, WINEDEBUG: '-all', WINEDLLOVERRIDES: 'mscoree,mshtml=' };
    const command = isProton ? [proton, 'run'] : [wine];
    const jail = ['--noprofile', '--private=' + priv, '--net=none'];
    if (isProton) {
      for (const name of ['proton-prefix', 'proton-client']) await fs.mkdir(path.join(priv, name));
      Object.assign(env, {
        STEAM_COMPAT_DATA_PATH: home + '/proton-prefix',
        STEAM_COMPAT_CLIENT_INSTALL_PATH: home + '/proton-client',
      });
    } else env.WINEPREFIX = home + '/prefix';
    const fire = (args) => exec('/usr/bin/firejail', [...jail, ...args], { env, cwd: dir, timeout: 90000 });
    await fire([...command, 'cmd.exe', '/c', 'echo init']);
    for (const layout of ['drive', 'copy', 'external']) {
      const root =
        layout === 'drive'
          ? path.join(priv, prefix, 'drive_c/Games/Mod Demo')
          : layout === 'copy'
            ? path.join(priv, 'game')
            : path.join(dir, 'external-' + runtimeKind);
      const game = {
        id: runtimeKind + '-' + layout,
        runtimeKind,
        firejail: { enabled: true, privateDir: priv },
        wizardManaged: true,
        executable: path.join(root, 'test.exe'),
        winePrefix: priv + '/prefix',
        protonCompatDataPath: priv + '/proton-prefix',
      };
      await fs.mkdir(root + '/Data', { recursive: true });
      await fs.copyFile(cmd, game.executable);
      await fs.writeFile(root + '/Data/asset.txt', 'ORIGINAL');
      await fs.mkdir(root + '/Saves');
      const slot = root + '/Saves/slot.sav';
      await fs.writeFile(slot, 'initial');
      const backup = await saves.backup(game, 'manual');
      const before = await fs.readFile(game.executable);
      const packs = [];
      for (const name of ['Blue', 'Green']) {
        const src = path.join(dir, game.id + name);
        await fs.mkdir(src + '/data', { recursive: true });
        await fs.writeFile(src + '/data/Asset.txt', name);
        const preview = await store.preview(game, src);
        await store.change(game, 'add', { ...preview, confirm: true });
        packs.push(preview);
      }
      const drive = path.join(priv, prefix, 'drive_c');
      await fs.writeFile(drive + '/progress.txt', 'old');
      for (const [i, expected] of ['Green', 'Blue'].entries()) {
        if (i) await store.change(game, 'up', packs[1]);
        const setup = await store.prepare(game, scan);
        const start = Date.now();
        const absolute = layout === 'drive' ? 'C:\\Games\\Mod Demo\\Data\\asset.txt' : 'Data\\asset.txt';
        await fs.writeFile(
          drive + '/check.bat',
          '@echo off\r\ntype "' +
            absolute +
            '" >C:\\seen.txt\r\ntype C:\\progress.txt >C:\\old.txt\r\necho SAVE >C:\\progress.txt\r\ntype Saves\\slot.sav >C:\\previous.txt\r\necho PROGRESS >Saves\\slot.sav\r\necho WRITE >local.txt\r\n'
        );
        const result = await fire([...setup.args, ...command, setup.executable, '/c', 'C:\\check.bat']);
        if (result.stderr.includes('File not found')) console.error(result.stderr.slice(-500));
        const read = async (name) => (await fs.readFile(drive + '/' + name + '.txt', 'utf8')).trim();
        assert.equal(await read('seen'), expected);
        assert.equal(await read('previous'), i ? 'PROGRESS' : 'initial');
        assert.equal((await fs.readFile(slot, 'utf8')).trim(), 'PROGRESS');
        assert.equal(await read('old'), i ? 'SAVE' : 'old');
        assert.ok(await fs.stat(setup.entry.stage + '/writes/local.txt'));
        assert.equal(await fs.readFile(root + '/Data/asset.txt', 'utf8'), 'ORIGINAL');
        assert.deepEqual(await fs.readFile(game.executable), before);
        assert.deepEqual((await fs.readdir(root)).sort(), ['Data', 'Saves', 'test.exe']);
        await store.recover(game);
        assert.ok((await store.listSessions(game.id)).every((e) => e.bytes > 0));
        console.log(game.id, expected, Date.now() - start, 'ms');
      }
      for (const pack of packs) await store.change(game, 'toggle', pack);
      assert.equal(await store.prepare(game, scan), null);
      await fs.writeFile(
        drive + '/check.bat',
        '@echo off\r\ntype "Z:' + root.replaceAll('/', '\\') + '\\Data\\asset.txt" >C:\\base.txt\r\n'
      );
      await fire([...command, game.executable, '/c', 'C:\\check.bat']);
      assert.equal((await fs.readFile(drive + '/base.txt', 'utf8')).trim(), 'ORIGINAL');
      assert.equal((await fs.readFile(slot, 'utf8')).trim(), 'PROGRESS');
      await saves.restore(game, backup);
      assert.equal(await fs.readFile(slot, 'utf8'), 'initial');
      for (const pack of packs) await store.change(game, 'remove', pack);
      assert.equal((await store.read(game.id)).mods.length, 0);
    }
  }
  await fs.rm(dir, { recursive: true, force: true });
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
