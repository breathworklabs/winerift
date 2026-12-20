const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const version = '3.2.1';

const digest = '18798917339c189a6b310f7f72a52fb85bbffc3b2c947b7934b5d271e522405c';
const maxBytes = 32 * 1024 * 1024;
const pinned = { version, digest };
const archiveName = (v) => 'dxvk-' + v + '.tar.gz';
const source = (v) => 'https://github.com/doitsujin/dxvk/releases/download/v' + v + '/' + archiveName(v);
function newer(a, b) {
  const left = a.split('.').map(Number),
    right = b.split('.').map(Number);
  return (left[0] - right[0] || left[1] - right[1] || (left[2] || 0) - (right[2] || 0)) > 0;
}
async function latest(fetchRelease = global.fetch) {
  const response = await fetchRelease('https://api.github.com/repos/doitsujin/dxvk/releases/latest', {
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
    headers: { 'User-Agent': 'WineGameManager' },
  });
  if (!response.ok) throw new Error('Nie udało się sprawdzić aktualizacji DXVK.');
  const info = await response.json();
  const v = /^v(\d{1,3}\.\d{1,3}(?:\.\d{1,3})?)$/.exec(info.tag_name)?.[1];
  const asset =
    v && info.assets?.find((a) => a.name === archiveName(v) && a.browser_download_url === source(v));
  const sha = /^sha256:([a-f0-9]{64})$/.exec(asset?.digest)?.[1];
  if (!sha || info.draft || info.prerelease || newer(version, v) || (v === version && sha !== digest))
    throw new Error('Nie można potwierdzić wydania DXVK.');
  return { version: v, digest: sha };
}
function verified(data, digest) {
  return data && createHash('sha256').update(data).digest('hex') === digest;
}
async function loadArchive({
  progress = () => {},
  allowNetwork,
  fetchPackage = global.fetch,
  home = os.homedir(),
  release = pinned,
}) {
  const archive = archiveName(release.version),
    url = source(release.version);
  const cache = path.join(home, '.cache', 'winetricks', 'dxvk', archive);
  progress('cache');
  const stat = await fs.lstat(cache).catch(() => null);
  if (stat?.isFile() && stat.size <= maxBytes) {
    const local = await fs.readFile(cache);
    if (verified(local, release.digest)) return local;
  }
  if (!allowNetwork) throw new Error('Brak zweryfikowanej kopii DXVK w pamięci podręcznej.');
  progress('download', 0);
  const response = await fetchPackage(url, { signal: AbortSignal.timeout(90000) });
  if (!response.ok || !response.body) throw new Error('Nie udało się pobrać pakietu DXVK.');
  const length = Number(response.headers?.get('content-length'));
  const total = length > 0 && length <= maxBytes ? length : undefined;
  let size = 0,
    last = 0;
  const chunks = [];
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > maxBytes) throw new Error('Pakiet DXVK jest zbyt duży.');
    chunks.push(chunk);
    if (size === total || Date.now() - last >= 100) {
      progress('download', size, total);
      last = Date.now();
    }
  }
  progress('verify');
  const data = Buffer.concat(chunks);
  if (!verified(data, release.digest)) throw new Error('Nieprawidłowa suma SHA-256 pakietu DXVK.');
  return data;
}

// The game directory replaces HOME in Firejail. Stage only verified data in
// a private temporary directory outside HOME, never a script from the game.
async function withDxvkPackage(options, task) {
  const archive = archiveName((options.release || pinned).version);
  const data = await loadArchive(options);
  const root = await fs.mkdtemp('/tmp/wgm-package-');
  try {
    const dir = path.join(root, 'dxvk');
    const verb = path.join(root, 'dxvk.verb');
    await fs.mkdir(dir);
    await fs.writeFile(path.join(dir, archive), data, { flag: 'wx' });
    // Reuse Winetricks' own DLL/registry logic without its latest-release lookup.
    await fs.writeFile(
      verb,
      `load_dxvk() {
  helper_dxvk "${archive}" "7.1" "1.3.204" "dxgi,d3d8,d3d9,d3d10core,d3d11"
}
`,
      { flag: 'wx' }
    );
    return await task({ root, verb });
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
}
module.exports = { withDxvkPackage, loadArchive, version, latest, newer };
