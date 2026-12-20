const fs = require('node:fs/promises');
const path = require('node:path');

const libraries = { dxgi: 'dxvk', d3d11: 'dxvk', d3d12: 'vkd3d-proton', d3d12core: 'vkd3d-proton' };

async function selectPackage(runtimes, targets) {
  const candidates = runtimes
    .filter((r) => r.kind === 'proton')
    .sort((a, b) => Number(/experimental/i.test(b.path)) - Number(/experimental/i.test(a.path)));
  for (const runtime of candidates) {
    for (const modern of [true, false]) {
      const files = [];
      try {
        for (const [dir, arch, machine] of targets) {
          for (const [name, component] of Object.entries(libraries)) {
            const base = modern
              ? ['lib', 'wine', component, arch]
              : [dir === 'system32' ? 'lib64' : 'lib', 'wine', component];
            const source = path.join(path.dirname(runtime.path), 'files', ...base, name + '.dll');
            const data = await fs.readFile(source);
            const pe = data.readUInt32LE(60);
            if (
              data.readUInt16LE() !== 0x5a4d ||
              data.readUInt32LE(pe) !== 0x4550 ||
              data.readUInt16LE(pe + 4) !== machine
            )
              throw new Error('Nieprawidłowa biblioteka DLL.');
            files.push({ relative: path.join('drive_c', 'windows', dir, name + '.dll'), data });
          }
        }
        return { files, source: runtime.label || runtime.path };
      } catch {
        /* Try another layout or complete Proton distribution. */
      }
    }
  }
  throw new Error('Brak kompletnego pakietu DXVK i VKD3D-Proton.');
}

// Only called for a fresh Wine prefix, before the installer can change its files.
async function configureGraphics(prefix, runtimes) {
  const changed = [];
  try {
    const windows = path.join(prefix, 'drive_c', 'windows');
    const targets = [['system32', 'x86_64-windows', 0x8664]];
    if (await fs.lstat(path.join(windows, 'syswow64')).catch(() => null))
      targets.push(['syswow64', 'i386-windows', 0x14c]);
    for (const [dir] of targets) {
      const target = path.join(windows, dir);
      if ((await fs.realpath(target)) !== target) throw new Error('Niebezpieczna ścieżka katalogu Wine.');
    }
    const { files, source } = await selectPackage(runtimes, targets);
    const registry = path.join(prefix, 'user.reg');
    if (!(await fs.lstat(registry)).isFile()) throw new Error('Nieprawidłowy plik user.reg.');
    const text = await fs.readFile(registry, 'utf8');
    const key = String.raw`[Software\\Wine\\DllOverrides]`;
    const lines = text.split('\n');
    let index = lines.findIndex((line) => line.startsWith(key));
    if (index < 0) {
      lines.push('', key, '');
      index = lines.length - 2;
    }
    index++;
    if (lines[index]?.startsWith('#time=')) index++;
    const entries = Object.keys(libraries).map((name) => '"' + name + '"="native,builtin"');
    lines.splice(index, 0, ...entries);
    files.push({ relative: 'user.reg', data: lines.join('\n') });
    const backup = await fs.mkdtemp(path.join(path.dirname(prefix), '.wine-graphics-'));
    for (const { relative, data } of files) {
      const target = path.join(prefix, relative);
      const saved = path.join(backup, relative);
      await fs.mkdir(path.dirname(saved), { recursive: true });
      const stat = await fs.lstat(target).catch((e) => {
        if (e.code !== 'ENOENT') throw e;
      });
      if (stat && !stat.isFile()) throw new Error('Unsafe Wine file: ' + relative);
      if (stat) await fs.copyFile(target, saved);
      await fs.writeFile(saved + '.new', data, { flag: 'wx', mode: 0o600 });
      await fs.rename(saved + '.new', target);
      changed.push({ target, saved, stat });
    }
    return { source, backup };
  } catch (error) {
    for (const { target, saved, stat } of changed.reverse()) {
      if (stat) await fs.rename(saved, target);
      else await fs.unlink(target);
    }
    return { error: error.message };
  }
}
module.exports = { configureGraphics };
