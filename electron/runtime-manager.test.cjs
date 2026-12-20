const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { parseIndex } = require('./winehq.cjs');
const { publish, steamInfo, retainProton, registerRuntimes } = require('./runtime-manager.cjs');

async function temp(t) {
  const dir = await fs.mkdtemp(path.join(require('node:os').tmpdir(), 'runtime-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}
test('WineHQ index requires a matching package path and digest', () => {
  const data = [
    'Package: wine-stable',
    'Architecture: amd64',
    'Version: 11~resolute-1',
    'Filename: pool/main/w/wine/wine-stable_11~resolute-1_amd64.deb',
    'Size: 20',
    'Installed-Size: 2',
    'SHA256: ' + 'a'.repeat(64),
  ].join('\n');
  assert.equal(parseIndex(data)[0].installed, 2048);
  assert.throws(() => parseIndex(data.replace('pool', '..')));
  assert.throws(() => parseIndex(data.slice(0, -1)));
});
test('failed installation cleans staging and preserves installed versions', async (t) => {
  const root = await temp(t);
  await fs.mkdir(path.join(root, 'wine-old'));
  await assert.rejects(
    publish(root, 'wine-old', 0, () => assert.fail()),
    /zachowana/
  );
  await assert.rejects(
    publish(root, 'wine-new', 0, async () => {
      throw Error('broken');
    }),
    /broken/
  );
  assert.deepEqual(await fs.readdir(root), ['wine-old']);
});
test('Steam build survives replacement and excludes in-progress updates', async (t) => {
  const root = await temp(t);
  const folder = path.join(root, 'steamapps/common/Proton - Experimental');
  await fs.mkdir(folder, { recursive: true });
  const file = path.join(folder, 'proton');
  const manifest = path.join(root, 'steamapps/appmanifest_1493710.acf');
  const scan = async () => (await steamInfo([{ kind: 'proton', path: file }]))[0];
  await fs.writeFile(file, 'before', { mode: 0o755 });
  await fs.writeFile(path.join(folder, 'version'), '1');
  const metadata = '"buildid" "42" "installdir" "Proton - Experimental" "StateFlags" ';
  await fs.writeFile(manifest, metadata + '"4"');
  const dest = await retainProton(root, await scan());
  await fs.writeFile(file, 'after');
  assert.equal(await fs.readFile(path.join(dest, 'proton'), 'utf8'), 'before');
  await fs.writeFile(manifest, metadata + '"6"');
  assert.equal((await scan()).ready, false);
});
test('unknown packages and cancelled Steam prompts do not start installation', async () => {
  const handlers = {};
  registerRuntimes({
    app: { getPath: () => '/nonexistent' },
    ipcMain: { handle: (k, f) => (handlers[k] = f) },
    gate: { write: (f) => f },
    verifyGameStopped: async () => true,
    uiText: (x) => x,
    dialog: { showMessageBox: async () => ({ response: 1 }) },
    shell: { openExternal: () => assert.fail() },
  });
  await assert.rejects(handlers['runtime:change']({}, 'wine', 'unknown'));
  assert.equal(await handlers['runtime:change']({}, 'steam', 1493710), false);
});
