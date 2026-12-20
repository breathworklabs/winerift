// Install signed WineHQ builds side by side. No apt configuration, root access
// or package maintainer scripts are needed for the self-contained /opt tree.
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const { promisify } = require('node:util');
const run = promisify(require('node:child_process').execFile);
const gunzip = promisify(require('node:zlib').gunzip);
const origin = 'https://dl.winehq.org/wine-builds/';
const fingerprint = 'D43F640145369C51D786DDEA76F1A20FF987672F';
const invalid = () => new Error('Nie udało się potwierdzić wiarygodności pakietu WineHQ.');

async function download(file, limit, expected, output) {
  const response = await fetch(origin + file, {
    redirect: 'error',
    signal: AbortSignal.timeout(output ? 600000 : 30000),
  });
  if (!response.ok || !response.body) throw new Error('Nie udało się pobrać danych z WineHQ.');
  const sha = createHash('sha256'),
    chunks = [];
  const handle = output ? await fs.open(output, 'wx', 0o600) : null;
  let size = 0;
  try {
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > limit) throw invalid();
      sha.update(chunk);
      if (handle) await handle.writeFile(chunk);
      else chunks.push(chunk);
    }
    if (expected && (size !== limit || sha.digest('hex') !== expected)) throw invalid();
  } finally {
    await handle?.close();
  }
  if (!output) return Buffer.concat(chunks);
}
function parseIndex(text) {
  const releases = [];
  for (const stanza of text.split(/\n\n+/)) {
    const fields = Object.fromEntries([...stanza.matchAll(/^([\w-]+): (.+)$/gm)].map(([, k, v]) => [k, v]));
    const channel = fields.Package?.match(/^wine-(stable|devel|staging)$/)?.[1];
    if (!channel || fields.Architecture !== 'amd64' || releases.some((x) => x.channel === channel)) continue;
    const version = fields.Version;
    if (
      !/^\d[\w.+~-]*~resolute-\d+$/.test(version) ||
      fields.Filename !==
        'pool/main/w/' +
          (channel === 'staging' ? 'wine-staging' : 'wine') +
          '/' +
          fields.Package +
          '_' +
          version +
          '_amd64.deb' ||
      !/^[a-f0-9]{64}$/.test(fields.SHA256) ||
      !/^\d+$/.test(fields.Size) ||
      !/^\d+$/.test(fields['Installed-Size'])
    )
      throw invalid();
    const bytes = Number(fields.Size),
      installed = Number(fields['Installed-Size']) * 1024;
    if (!(bytes > 0 && bytes < 600e6 && installed > 0 && installed < 5e9)) throw invalid();
    const label = 'Wine ' + channel + ' ' + version.replace(/~resolute-\d+$/, '');
    releases.push({
      channel,
      version,
      bytes,
      installed,
      label,
      filename: fields.Filename,
      sha: fields.SHA256,
    });
  }
  if (!releases.length) throw invalid();
  return releases.sort(
    (a, b) =>
      ['stable', 'devel', 'staging'].indexOf(a.channel) - ['stable', 'devel', 'staging'].indexOf(b.channel)
  );
}
async function catalog() {
  const osRelease = await fs.readFile('/etc/os-release', 'utf8');
  if (
    process.arch !== 'x64' ||
    !/^ID=ubuntu$/m.test(osRelease) ||
    !/^VERSION_CODENAME=resolute$/m.test(osRelease)
  )
    throw new Error('Instalacja WineHQ jest dostępna dla Ubuntu 26.04 amd64.');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'winehq-'));
  const base = 'ubuntu/dists/resolute/';
  try {
    const [key, release] = await Promise.all([
      download('winehq.key', 65536),
      download(base + 'InRelease', 1048576),
    ]);
    await fs.writeFile(path.join(dir, 'key.asc'), key);
    await fs.writeFile(path.join(dir, 'InRelease'), release);
    const opts = { cwd: dir, timeout: 15000 };
    await run(
      '/usr/bin/gpg',
      ['--no-options', '--batch', '--homedir', dir, '--dearmor', '-o', 'key.gpg', 'key.asc'],
      opts
    );
    const { stdout } = await run(
      '/usr/bin/gpgv',
      [
        '--homedir',
        dir,
        '--keyring',
        path.join(dir, 'key.gpg'),
        '--output',
        'verified',
        '--status-fd',
        '1',
        'InRelease',
      ],
      opts
    );
    if (!stdout.includes('[GNUPG:] VALIDSIG ' + fingerprint + ' ')) throw invalid();
    const signed = await fs.readFile(path.join(dir, 'verified'), 'utf8');
    const entry = signed.match(/^ +([a-f0-9]{64}) +(\d+) +main\/binary-amd64\/Packages.gz$/m);
    if (!entry || !/^Codename: resolute$/m.test(signed) || Number(entry[2]) > 8388608) throw invalid();
    const index = await download(base + 'main/binary-amd64/Packages.gz', Number(entry[2]), entry[1]);
    return parseIndex((await gunzip(index, { maxOutputLength: 32 * 1024 * 1024 })).toString());
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}
async function extract(pkg, dir) {
  const archive = path.join(dir, 'package.deb');
  await download('ubuntu/' + pkg.filename, pkg.bytes, pkg.sha, archive);
  const target = path.join(dir, 'unpacked');
  await run('/usr/bin/dpkg-deb', ['--extract', archive, target], { timeout: 300000 });
  const tree = path.join(target, 'opt', 'wine-' + pkg.channel);
  for (const name of ['wine', 'wineboot', 'wineserver']) {
    const file = path.join(tree, 'bin', name);
    if (!(await fs.realpath(file)).startsWith(tree + path.sep)) throw invalid();
    await fs.access(file, fs.constants.X_OK);
  }
  return tree;
}
module.exports = { catalog, parseIndex, extract };
