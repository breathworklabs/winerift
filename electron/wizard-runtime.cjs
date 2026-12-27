const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');

const previousRoot = path.join('/media', os.userInfo().username, 'Data', 'Gry Wine');
let defaultRoot =
  process.env.WGM_GAMES_ROOT && path.isAbsolute(process.env.WGM_GAMES_ROOT)
    ? path.resolve(process.env.WGM_GAMES_ROOT)
    : require('node:fs').existsSync(previousRoot)
      ? previousRoot
      : path.join(os.homedir(), 'Games', 'Wine');
// Probe only known local locations; never execute discovered files.
async function discoverRuntimes({
  home = os.homedir(),
  gameRoot = defaultRoot,
  includeLegacy = false,
  standaloneProton = false,
  toolsRoot = '/opt',
} = {}) {
  const candidates = [
    { kind: 'wine', label: 'Wine', path: '/usr/local/bin/wine' },
    { kind: 'wine', label: 'Wine (system)', path: '/usr/bin/wine' },
  ];
  const managed = path.join(gameRoot, '.runtimes');
  const roots = [
    managed,
    ...[...protectedRoots]
      .filter((r) => gameRoot === defaultRoot && r !== gameRoot)
      .map((r) => path.join(r, '.runtimes')),
    ...(includeLegacy ? [gameRoot] : []),
    toolsRoot,
    path.join(home, '.steam/steam/steamapps/common'),
    path.join(home, '.local/share/Steam/steamapps/common'),
    path.join(home, '.steam/steam/compatibilitytools.d'),
    path.join(home, '.local/share/Steam/compatibilitytools.d'),
  ];
  // Steam stores additional libraries outside its primary installation.
  for (const base of [
    '.local/share/Steam',
    '.steam/steam',
    '.var/app/com.valvesoftware.Steam/.local/share/Steam',
  ]) {
    const file = path.join(home, base, 'steamapps/libraryfolders.vdf');
    try {
      const stat = await fs.stat(file);
      if (!stat.isFile() || stat.size > 1024 * 1024) continue;
      const vdf = await fs.readFile(file, 'utf8');
      for (const [, library] of vdf.matchAll(/^\s*"path"\s+"(\/[^"\n\r]+)"\s*$/gm)) {
        roots.push(path.join(library, 'steamapps/common'));
      }
    } catch {
      /* Steam may be absent or an external drive offline. */
    }
  }
  for (const root of new Set(roots)) {
    let entries;
    try {
      entries = await fs.readdir(root, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const dir = path.join(root, entry.name);
      if (root === managed || path.basename(root) === '.runtimes') {
        const wine = entry.name.match(/^wine-(stable|devel|staging)-([\w.+~-]+)$/);
        const proton = entry.name.match(/^proton-(1493710|3658110|2805730)-(\d+)$/);
        if (wine)
          candidates.push({
            kind: 'wine',
            label: 'Wine ' + wine[1] + ' ' + wine[2].replace('~resolute-', ' r'),
            path: path.join(dir, 'bin/wine'),
          });
        if (proton)
          candidates.push({
            kind: 'proton',
            label:
              'Proton ' +
              { 1493710: 'Experimental', 3658110: '10.0', 2805730: '9.0' }[proton[1]] +
              ' #' +
              proton[2],
            path: path.join(dir, 'proton'),
          });
        continue;
      }
      if (root === toolsRoot && /^wine-\d/.test(entry.name))
        candidates.push({ kind: 'wine', label: entry.name, path: path.join(dir, 'bin', 'wine') });
      if (/^(proton|ge-proton)/i.test(entry.name))
        candidates.push({ kind: 'proton', label: entry.name, path: path.join(dir, 'proton') });
      if (root === gameRoot) {
        let children;
        try {
          children = await fs.readdir(dir, { withFileTypes: true });
        } catch {
          continue;
        }
        for (const child of children) {
          if (!child.isDirectory() || dir === managed) continue;
          if (/^wine[-\d]/i.test(child.name))
            candidates.push({
              kind: 'wine',
              label: `${child.name} — ${entry.name}`,
              path: path.join(dir, child.name, 'bin', 'wine'),
            });
          if (/^(proton|ge-proton)/i.test(child.name))
            candidates.push({
              kind: 'proton',
              label: `${child.name} — ${entry.name}`,
              path: path.join(dir, child.name, 'proton'),
            });
        }
      }
    }
  }
  const found = [];
  const seen = new Set();
  for (const candidate of candidates) {
    if (standaloneProton && candidate.kind !== 'proton') continue;
    try {
      await fs.access(candidate.path, fs.constants.X_OK);
      const real = await fs.realpath(candidate.path);
      if (!(await fs.stat(real)).isFile()) continue;
      // Firejail --private replaces HOME; Firejail's whitelist does not make
      // Steam compatibility-tool trees reliably visible. Do not offer those
      // Proton runtimes as supported; local tools outside HOME remain usable.
      // A direct Steam game launch does not replace HOME with a Firejail private directory.
      if (!standaloneProton && [candidate.path, real].some((p) => inHome(home, p))) continue;
      if (!seen.has(real)) {
        seen.add(real);
        found.push(candidate);
      }
    } catch {}
  }
  if (includeLegacy) return found;
  const choices = new Map();
  for (const item of found) {
    if (item.kind === 'wine') {
      const version = (await fs.realpath(item.path)).match(/\/wine-(\d+(?:\.\d+)+)\/bin\/wine$/i)?.[1];
      if (version) item.label = 'Wine ' + version;
      else if (item.path === '/usr/bin/wine') {
        const query = require('node:util').promisify(require('node:child_process').execFile);
        const pkg = await query('/usr/bin/dpkg-query', ['-W', '-f=${Version}', 'wine'], {
          timeout: 1500,
        }).catch(() => null);
        const number = pkg?.stdout.match(/^(?:\d+:)?(\d+(?:\.\d+)+)/)?.[1];
        if (number) item.label = 'Wine ' + number;
      }
    } else {
      const file = path.join(path.dirname(item.path), 'version');
      const stat = await fs.stat(file).catch(() => null);
      const build = stat?.isFile() && stat.size < 1024 ? await fs.readFile(file, 'utf8').catch(() => '') : '';
      const release = build.match(/(?:cachyos|experimental)-(\d+\.\d+)/i)?.[1];
      if (/^proton-cachyos$/i.test(item.label))
        item.label = 'Proton CachyOS' + (release ? ' ' + release : '');
      if (/^proton - experimental$/i.test(item.label))
        item.label = 'Proton Experimental' + (release ? ' ' + release : '');
    }
    const key = item.kind + ':' + item.label.toLowerCase();
    if (!choices.has(key)) choices.set(key, item);
    else {
      const prior = choices.get(key);
      if (!prior.label.endsWith(' · ' + prior.path)) prior.label += ' · ' + prior.path;
      item.label += ' · ' + item.path;
      choices.set(key + ':' + item.path, item);
    }
  }
  return [...choices.values()].sort((a, b) => Number(a.kind === 'proton') - Number(b.kind === 'proton'));
}
async function resolveInstallParent(installDir, home = os.homedir()) {
  const parent = path.dirname(installDir);
  const builtin = path.join(home, 'Games', 'Wine');
  // Only create the built-in location. A missing custom mount must fail closed.
  if (parent === builtin) await fs.mkdir(builtin, { recursive: true, mode: 0o700 });
  return fs.realpath(parent);
}
async function createGameDirectory(base, name) {
  if (
    typeof base !== 'string' ||
    !path.isAbsolute(base) ||
    typeof name !== 'string' ||
    !name.trim() ||
    name.trim() === '.' ||
    name.trim() === '..' ||
    name.includes('/') ||
    name.includes('\0')
  )
    throw new Error('Nieprawidłowa lokalizacja lub nazwa katalogu.');
  const parent = await fs.realpath(base);
  const dest = path.join(parent, name.trim());
  await fs.mkdir(dest); // Exclusive: never modify an existing directory.
  return dest;
}

function inHome(home, file) {
  return file === home || file.startsWith(home + path.sep);
}
const protectedRoots = new Set([defaultRoot]);
function loadRoot(data, home) {
  try {
    const roots = JSON.parse(require('node:fs').readFileSync(path.join(data, 'game-roots.json'), 'utf8'));
    if (
      !Array.isArray(roots) ||
      !roots.length ||
      !roots.every(
        (r) =>
          typeof r === 'string' &&
          path.isAbsolute(r) &&
          path.resolve(r) === r &&
          !inHome(home, r) &&
          r !== '/'
      )
    )
      return;
    for (const r of roots) protectedRoots.add(r);
    if (!process.env.WGM_GAMES_ROOT) defaultRoot = roots.at(-1);
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn(error.message);
  }
}
async function chooseRoot(data, home, dir) {
  dir = await fs.realpath(dir);
  if (dir === '/' || inHome(home, dir) || inHome(dir, home) || !(await fs.stat(dir)).isDirectory())
    throw new Error('Wybierz katalog docelowy poza katalogiem domowym.');
  await fs.access(dir, fs.constants.W_OK | fs.constants.X_OK);
  const file = path.join(data, 'game-roots.json'),
    tmp = file + '.' + require('node:crypto').randomUUID();
  const roots = [...[...protectedRoots].filter((r) => !inHome(home, r) && r !== dir), dir];
  try {
    await fs.writeFile(tmp, JSON.stringify(roots), { flag: 'wx', mode: 0o600, flush: true });
    await fs.rename(tmp, file);
  } finally {
    await fs.rm(tmp, { force: true });
  }
  defaultRoot = dir;
  protectedRoots.add(dir);
}
module.exports = {
  resolveInstallParent,
  discoverRuntimes,
  createGameDirectory,
  get defaultRoot() {
    return defaultRoot;
  },
  inHome,
  loadRoot,
  chooseRoot,
  protectedRoots,
};
