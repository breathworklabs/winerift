const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { install } = require('./dependency-install.cjs');

async function fixture(t) {
  const dir = await fs.mkdtemp('/tmp/deps-test-');
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const prefix = path.join(dir, 'prefix');
  for (const name of ['system32', 'syswow64'])
    await fs.mkdir(path.join(prefix, 'drive_c/windows', name), { recursive: true });
  for (const name of ['system.reg', 'user.reg']) await fs.writeFile(path.join(prefix, name), 'fixture');
  return {
    wizardManaged: true,
    runtimeKind: 'wine',
    wineBinary: '/usr/bin/false',
    winePrefix: prefix,
    firejail: { enabled: true, privateDir: dir },
  };
}
const reject = () => assert.fail('unexpected operation');
test('rejects custom commands, Proton, scripts, disabled isolation and redirected files', async (t) => {
  const game = await fixture(t);
  const options = { verifyStopped: reject, confirm: reject };
  for (const key of ['--force', 'constructor', '__proto__', 'dxvk', 'd3dx9;exit', null])
    await assert.rejects(install(game, key, options), /Firejail/);
  for (const patch of [
    { runtimeKind: 'proton' },
    { launchScript: 'start.sh' },
    { wizardManaged: false },
    { firejail: { enabled: false } },
  ])
    await assert.rejects(install({ ...game, ...patch }, 'd3dx9', options), /Firejail/);
  await fs.symlink('/dev/null', path.join(game.winePrefix, 'winetricks.log'));
  await assert.rejects(install(game, 'd3dx9', options), /Firejail/);
});
test('active game, cancellation and exact verb history prevent downloads', async (t) => {
  const game = await fixture(t);
  t.mock.method(global, 'fetch', reject);
  await assert.rejects(
    install(game, 'd3dx9', { confirm: reject, verifyStopped: async () => false }),
    /Zamknij/
  );
  await fs.writeFile(path.join(game.winePrefix, 'winetricks.log'), 'vcrun2013\n');
  const options = {
    verifyStopped: async () => true,
    confirm: async (name, prefix) => {
      assert.equal(name, 'Visual C++ 2015–2022');
      assert.equal(prefix, game.winePrefix);
      return false;
    },
  };
  await assert.rejects(install(game, 'vcrun2013', options), /odnotował/);
  assert.equal(await install(game, 'vcrun2022', options), false);
  assert.equal(
    await install(game, 'd3dcompiler_43', {
      ...options,
      confirm: async (name) => {
        assert.equal(name, 'DirectX 9 (D3DCompiler 43)');
        return false;
      },
    }),
    false
  );
});
test('corrupt Microsoft download stops before launch', async (t) => {
  const game = await fixture(t);
  t.mock.method(global, 'fetch', async (url) => {
    assert.equal(new URL(url).hostname, 'download.microsoft.com');
    return new Response('wrong digest');
  });
  await assert.rejects(
    install(game, 'd3dx9', { verifyStopped: async () => true, confirm: async () => true }),
    /pakiet Microsoft/
  );
  assert.equal(await fs.readFile(path.join(game.winePrefix, 'user.reg'), 'utf8'), 'fixture');
});
