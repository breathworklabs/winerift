const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { configureGraphics } = require('./wizard-graphics.cjs');

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wizard-dx-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const prefix = path.join(root, 'prefix');
  const system = path.join(prefix, 'drive_c/windows/system32');
  await fs.mkdir(system, { recursive: true });
  await fs.writeFile(path.join(prefix, 'user.reg'), 'WINE REGISTRY Version 2\n');
  await fs.writeFile(path.join(system, 'dxgi.dll'), 'builtin');
  const dll = Buffer.alloc(128);
  dll.write('MZ');
  dll.writeUInt32LE(64, 60);
  dll.write('PE', 64);
  dll.writeUInt16LE(0x8664, 68);
  for (const name of ['dxgi', 'd3d11', 'd3d12', 'd3d12core']) {
    const dir = path.join(
      root,
      'files/lib/wine',
      name.startsWith('d3d12') ? 'vkd3d-proton' : 'dxvk',
      'x86_64-windows'
    );
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, name + '.dll'), dll);
  }
  return {
    prefix,
    system,
    runtimes: [{ kind: 'proton', path: path.join(root, 'proton'), label: 'fixture' }],
  };
}

test('graphics uses one complete package, keeps originals and sets native overrides', async (t) => {
  const { prefix, system, runtimes } = await fixture(t);
  const result = await configureGraphics(prefix, runtimes);
  assert.equal(result.source, 'fixture');
  assert.equal(
    await fs.readFile(path.join(result.backup, 'drive_c/windows/system32/dxgi.dll'), 'utf8'),
    'builtin'
  );
  assert.match(await fs.readFile(path.join(prefix, 'user.reg'), 'utf8'), /"d3d12core"="native,builtin"/);
  assert.equal((await fs.stat(path.join(system, 'd3d12.dll'))).size, 128);
});

test('missing Proton and a linked target leave original Wine files intact', async (t) => {
  const { prefix, system, runtimes } = await fixture(t);
  assert.ok((await configureGraphics(prefix, [])).error);
  await fs.symlink('dxgi.dll', path.join(system, 'd3d12.dll'));
  assert.ok((await configureGraphics(prefix, runtimes)).error);
  assert.equal(await fs.readFile(path.join(system, 'dxgi.dll'), 'utf8'), 'builtin');
  assert.equal(await fs.readFile(path.join(prefix, 'user.reg'), 'utf8'), 'WINE REGISTRY Version 2\n');
});
