const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { randomUUID } = require('node:crypto');
const exec = require('node:util').promisify(require('node:child_process').execFile);
const { folders } = require('./steam-local.cjs');
const { digest } = require('./store-tools.cjs');
const { dxgiOverride } = require('./graphics.cjs');
const { readTail, failedDx9Effects } = require('./diagnostics.cjs');

// DirectX June 2010 x86. Never substitute an arbitrary DLL from another game's directory.
const dll = 'd3dcompiler_43.dll';
const dllHash = '2f23182ec6f4889397ac4bf03d62536136c5bdba825c7d2c4ef08c827f3a8a1c';
const cabHash = '417eebd5b19f45c67c94c2d2ba8b774c0fc6d958b896d7b1ac12cf5a0ea06e0e';

async function verified(file, size, hash) {
  const handle = await fs.open(
    file,
    fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK
  );
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size !== size) return;
    const bytes = await handle.readFile();
    if (digest(bytes) === hash) return bytes;
  } finally {
    await handle.close();
  }
}

async function localCompiler(home) {
  const { roots } = await folders(home);
  for (const root of roots.keys()) {
    const file = path.join(
      root,
      'common/Steamworks Shared/_CommonRedist/DirectX/Jun2010/Jun2010_D3DCompiler_43_x86.cab'
    );
    const cab = await verified(file, 931471, cabHash).catch(() => null);
    if (!cab) continue;
    const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'winerift-directx-'));
    try {
      const input = path.join(temp, 'compiler.cab');
      await fs.writeFile(input, cab, { flag: 'wx', mode: 0o600 });
      const { stdout } = await exec('/usr/bin/cabextract', ['-q', '-p', '-F', dll, input], {
        encoding: 'buffer',
        maxBuffer: 3 * 1024 * 1024,
        timeout: 8000,
      });
      if (digest(stdout) === dllHash) return stdout;
    } finally {
      await fs.rm(temp, { recursive: true, force: true });
    }
  }
}

async function ensureCompiler(dir, home) {
  const existing = (await fs.readdir(dir)).filter((name) => name.toLowerCase() === dll);
  if (existing.length)
    return existing.length === 1 && !!(await verified(path.join(dir, existing[0]), 2106216, dllHash));
  const bytes = await localCompiler(home);
  if (!bytes) return false;
  // Publish a complete file without replacing a user's existing DLL, even on concurrent starts.
  const temp = path.join(dir, '.' + randomUUID());
  try {
    await fs.writeFile(temp, bytes, { flag: 'wx', mode: 0o600 });
    await fs.link(temp, path.join(dir, dll));
    return true;
  } finally {
    await fs.rm(temp, { force: true });
  }
}

// Braid scores 720p above the desktop mode even on 1440p displays. Keep explicit game
// settings, and prefer the game's 16:9 aspect ratio over stretching it on other panels.
function braidResolution(args, stream, primary) {
  if (args?.some((arg) => /^-(?:width|height|windowed|half)(?:$|[=\s])/i.test(arg))) return;
  // The gamescope output used by stream-game.py is separate from the desktop.
  if (stream) return { width: 1920, height: 1080 };
  const display = primary();
  if (!display?.size) return;
  const scale = display.scaleFactor ?? 1;
  const width = Math.round(display.size.width * scale);
  const height = Math.round(display.size.height * scale);
  if (width >= 1280 && width <= 3840 && width * 9 === height * 16) return { width, height };
}

// Only the tested GOG release uses this automatic fix. Other games use the diagnostics flow.
async function prepareWineCompatibility(
  game,
  env,
  home,
  stream = false,
  primary = () => require('electron').screen?.getPrimaryDisplay()
) {
  if (
    game.store?.store !== 'gog' ||
    game.store.key !== '1461061433' ||
    !game.wizardManaged ||
    game.runtimeKind !== 'wine' ||
    game.launchScript ||
    !game.firejail?.enabled ||
    !game.firejail.privateDir ||
    game.winePrefix !== path.join(game.firejail.privateDir, 'prefix') ||
    game.installDir !== path.join(game.firejail.privateDir, 'game') ||
    game.executable !== path.join(game.installDir, 'braid.exe') ||
    (await fs.realpath(game.executable).catch(() => null)) !== game.executable ||
    (await (await import('../src/main/reshade.ts')).binaryBits(game.executable)) !== 32
  )
    return;
  const log = path.join(
    game.winePrefix,
    'drive_c/users',
    os.userInfo().username,
    'AppData/Roaming/Braid/logs/log.txt'
  );
  const overridden = /(?:^|[;,])\s*\*?d3dcompiler_43(?:\.dll)?\s*[,=]/i.test(env.WINEDLLOVERRIDES || '');
  const native = !overridden && (await ensureCompiler(game.installDir, home).catch(() => false));
  if (native) env.WINEDLLOVERRIDES = dxgiOverride(env.WINEDLLOVERRIDES, 'd3dcompiler_43');
  const resolution = braidResolution(game.args, stream, primary);
  return { log, native, resolution };
}

// Braid exits with status zero on shader failure. Ignore stale files from previous sessions.
async function shaderFailure(file, startedAt) {
  if (!file) return false;
  const stat = await fs.lstat(file).catch(() => null);
  if (!stat?.isFile() || stat.mtimeMs < startedAt || (await fs.realpath(file)) !== file) return false;
  return failedDx9Effects(await readTail(file));
}

module.exports = { prepareWineCompatibility, shaderFailure };
