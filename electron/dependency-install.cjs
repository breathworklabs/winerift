const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { run } = require('./dxvk.cjs');
const redist = 'https://download.microsoft.com/download/0/5/6/056dcda9-d667-4e27-8001-8a0c6971d6b1/';
const vs = 'https://download.visualstudio.microsoft.com/download/pr/3d45ef10-4d79-4d96-ba6f-3b0615ee9602/';
function visual(arch, hash) {
  return ['vc_redist.' + arch + '.exe', vs + hash + '/VC_redist.' + arch + '.exe', hash.toLowerCase()];
}
const directx = {
  cache: 'directx9',
  files: [
    [
      'directx_Jun2010_redist.exe',
      'https://download.microsoft.com/download/8/4/A/84A35BF1-DAFE-4AE8-82AF-AD2AE20B6B14/directx_Jun2010_redist.exe',
      '053f76dcbb28802e23341b6a787e3b0791c0fa5c8d4d011b1044172dbf89c73b',
    ],
  ],
};
const packages = {
  d3dx9: { ...directx, name: 'DirectX 9 (D3DX9)' },
  d3dcompiler_43: { ...directx, name: 'DirectX 9 (D3DCompiler 43)' },
  vcrun2013: {
    name: 'Visual C++ 2013',
    files: [
      [
        'vcredist_x86.exe',
        redist + 'vcredist_x86.exe',
        '89f4e593ea5541d1c53f983923124f9fd061a1c0c967339109e375c661573c17',
      ],
      [
        'vcredist_x64.exe',
        redist + 'vcredist_x64.exe',
        '20e2645b7cd5873b1fa3462b99a665ac8d6e14aae83ded9d875fea35ffdd7d7e',
      ],
    ],
  },
  vcrun2022: {
    name: 'Visual C++ 2015–2022',
    files: [
      visual('x86', '0C09F2611660441084CE0DF425C51C11E147E6447963C3690F97E0B25C55ED64'),
      visual('x64', 'CC0FF0EB1DC3F5188AE6300FAEF32BF5BEEBA4BDD6E8E445A9184072096B713B'),
    ],
  },
};
async function download(dir, [file, url, digest]) {
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(180000) });
  if (!response.ok || !response.body) throw new Error('Nie udało się pobrać składnika z Microsoft.');
  const out = await fs.open(path.join(dir, file), 'wx', 0o600);
  const hash = createHash('sha256');
  let size = 0;
  try {
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > 110 * 1024 ** 2) throw new Error('Nieprawidłowy pakiet Microsoft.');
      hash.update(chunk);
      await out.writeFile(chunk);
    }
    if (hash.digest('hex') !== digest) throw new Error('Nieprawidłowy pakiet Microsoft.');
  } finally {
    await out.close();
  }
}

const invalid = () => new Error('Wymagana jest gra Wine z kreatora z włączonym Firejail i osobnym prefixem.');
async function validate(game, key) {
  if (
    typeof key !== 'string' ||
    !Object.hasOwn(packages, key) ||
    !game?.wizardManaged ||
    game.launchScript ||
    (game.runtimeKind ?? 'wine') !== 'wine' ||
    !game.firejail?.enabled
  )
    throw invalid();
  const dir = game.firejail.privateDir,
    prefix = game.winePrefix;
  if (
    !dir ||
    !path.isAbsolute(dir) ||
    prefix !== path.join(dir, 'prefix') ||
    !game.wineBinary ||
    !path.isAbsolute(game.wineBinary) ||
    (await fs.realpath(prefix)) !== prefix
  )
    throw invalid();
  for (const name of ['drive_c/windows/system32', 'drive_c/windows/syswow64', 'user.reg', 'system.reg']) {
    const file = path.join(prefix, name);
    if ((await fs.realpath(file)) !== file) throw invalid();
  }
  const log = path.join(prefix, 'winetricks.log');
  const stat = await fs.lstat(log).catch((e) => {
    if (e.code !== 'ENOENT') throw e;
  });
  if (stat && (!stat.isFile() || stat.size > 1024 * 1024)) throw invalid();
  const installed =
    !!stat && (await fs.readFile(log, 'utf8')).split(/\r?\n/).some((line) => line.trim() === key);
  for (const bin of [game.wineBinary, '/usr/bin/firejail', '/usr/bin/winetricks', '/usr/bin/cabextract'])
    await fs.access(bin, fs.constants.X_OK);
  return { installed, dir, prefix, wine: await fs.realpath(game.wineBinary) };
}
// Keep the system script intact. Match only the selected redistributables
// in a disposable copy so Winetricks verifies the same releases as the app.
async function prepare(root, key) {
  const pkg = packages[key];
  const cache = path.join(root, pkg.cache || key);
  await fs.mkdir(cache);
  let script = await fs.readFile('/usr/bin/winetricks', 'utf8');
  for (const file of pkg.files) {
    const [name, url, sha] = file;
    const lines = script.split('\n').map((line) => {
      const match = line.match(/^(\s*w_download(?:_to directx9)?) https:\/\/\S+\/([^/ ]+) [0-9a-f]{64}\s*$/);
      if (!match || match[2] !== name || key === 'vcrun2013') return line;
      if (key === 'vcrun2022' && !line.includes('https://aka.ms/vs/17/release/')) return line;
      return (
        match[1] + ' ' + (key === 'vcrun2022' ? 'https://aka.ms/vs/17/release/' + name : url) + ' ' + sha
      );
    });
    script = lines.join('\n');
    await download(cache, file);
  }
  const tool = path.join(root, 'winetricks');
  await fs.writeFile(tool, script, { flag: 'wx', mode: 0o700 });
  return tool;
}
async function install(game, key, { confirm, verifyStopped }) {
  const check = async () => {
    const state = await validate(game, key);
    if (state.installed) throw new Error('Winetricks odnotował już instalację tego składnika.');
    if (!(await verifyStopped()))
      throw new Error('Zamknij gry, Wine, Proton i Firejail przed zmianą środowiska.');
    return state;
  };
  const before = await check();
  if (!(await confirm(packages[key].name, before.prefix))) return false;
  const root = await fs.mkdtemp('/tmp/wgm-deps-');
  try {
    const tool = await prepare(root, key);
    const { dir, wine } = await check();
    if (wine !== before.wine) throw invalid();
    await run(
      '/usr/bin/firejail',
      await require('./private-home.cjs').guarded(
        [
          '--noprofile',
          '--net=none',
          '--private=' + dir,
          '--env=WINEPREFIX=' + path.join(process.env.HOME, 'prefix'),
          '--env=WINE=' + wine,
          '--env=W_CACHE=' + root,
          tool,
          '-q',
          key,
        ],
        dir
      ),
      { cwd: dir, env: process.env }
    );
    if (!(await validate(game, key)).installed)
      throw new Error('Winetricks nie potwierdził instalacji składnika.');
    return true;
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
}
module.exports = { install, validate };
