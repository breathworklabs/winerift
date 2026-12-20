const fs = require('node:fs/promises');
const path = require('node:path');
const { inspectDxvk } = require('./dxvk.cjs');
const { report: reportReShade } = require('./reshade-report.cjs');

const states = new Set(['present', 'missing', 'unknown', 'managed']);
const result = (value) => (states.has(value) ? value : 'unknown');

function safeAbsolute(value) {
  return typeof value === 'string' && path.isAbsolute(value) && !value.includes('\0');
}

async function regularFile(file) {
  if (!safeAbsolute(file)) return null;
  try {
    const stat = await fs.lstat(file);
    if (!stat.isFile() || stat.isSymbolicLink() || (await fs.realpath(file)) !== file) return null;
    return stat;
  } catch {
    return null;
  }
}

async function directory(dir) {
  if (!safeAbsolute(dir)) return false;
  try {
    const stat = await fs.lstat(dir);
    return stat.isDirectory() && !stat.isSymbolicLink() && (await fs.realpath(dir)) === dir;
  } catch {
    return false;
  }
}

function prefixPath(game) {
  if (game?.runtimeKind === 'proton') {
    return safeAbsolute(game.protonCompatDataPath) ? path.join(game.protonCompatDataPath, 'pfx') : null;
  }
  return safeAbsolute(game?.winePrefix) ? game.winePrefix : null;
}

async function readWinetricksLog(prefix) {
  const file = path.join(prefix, 'winetricks.log');
  const stat = await regularFile(file);
  if (!stat || stat.size > 1024 * 1024) return null;
  try {
    return await fs.readFile(file, 'utf8');
  } catch {
    return null;
  }
}

function hasVerb(log, pattern) {
  return typeof log === 'string' && log.split(/\r?\n/).some((line) => pattern.test(line.trim()));
}

function registryHasNative(prefix, dllName) {
  return regularFile(path.join(prefix, 'user.reg')).then(async (stat) => {
    if (!stat || stat.size > 8 * 1024 * 1024) return false;
    const registry = await fs.readFile(path.join(prefix, 'user.reg'), 'utf8').catch(() => '');
    const escaped = dllName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(`^["']\\*?${escaped}["']\\s*=\\s*["']native["']`, 'im');
    return pattern.test(registry);
  });
}

async function inspectGenericDxvk(game, prefix) {
  if (game.runtimeKind === 'proton') return 'managed';
  if (game.wizardManaged && game.firejail?.enabled) {
    const system = path.join(prefix, 'drive_c/windows/system32');
    const wow = path.join(prefix, 'drive_c/windows/syswow64');
    if (
      !(await directory(system)) ||
      !(await directory(wow)) ||
      !(await regularFile(path.join(prefix, 'user.reg')))
    )
      return 'unknown';
    const dxvk = await inspectDxvk(game).catch(() => null);
    if (dxvk?.detected) return dxvk.backup ? 'managed' : 'present';
    if (dxvk?.canInstall) return 'missing';
    return 'unknown';
  }
  const system = path.join(prefix, 'drive_c/windows/system32');
  if (!(await directory(system))) return 'unknown';
  const d3d11 = path.join(system, 'd3d11.dll');
  const dxgi = path.join(system, 'dxgi.dll');
  const [d3dStat, dxgiStat, d3dNative, dxgiNative] = await Promise.all([
    regularFile(d3d11),
    regularFile(dxgi),
    registryHasNative(prefix, 'd3d11'),
    registryHasNative(prefix, 'dxgi'),
  ]);
  if (!d3dStat || !dxgiStat || d3dStat.size > 64 * 1024 * 1024 || dxgiStat.size > 64 * 1024 * 1024)
    return 'unknown';
  const [d3dText, dxgiText] = await Promise.all([
    fs
      .readFile(d3d11)
      .then((data) => data.toString('latin1').slice(0, 16 * 1024 * 1024))
      .catch(() => ''),
    fs
      .readFile(dxgi)
      .then((data) => data.toString('latin1').slice(0, 16 * 1024 * 1024))
      .catch(() => ''),
  ]);
  const identifiesDxvk = (value) => /DXVK(?:[: ]|\x00)/i.test(value);
  if (identifiesDxvk(d3dText) && identifiesDxvk(dxgiText) && d3dNative && dxgiNative) return 'present';
  return 'missing';
}

/** Read-only best-effort inspection. Unknown means the prefix cannot prove presence or absence. */
async function checkDependencies(
  game,
  { inspectDxvkImpl = inspectGenericDxvk, reportReShadeImpl = reportReShade } = {}
) {
  const unknown = { dxvk: 'unknown', reshade: 'unknown', vcrun: 'unknown', d3dx9: 'unknown' };
  if (!game || typeof game !== 'object' || game.launchScript) return unknown;

  const prefix = prefixPath(game);
  if (!prefix || !(await directory(prefix))) return unknown;

  const [dxvkResult, reshadeResult, log] = await Promise.all([
    Promise.resolve()
      .then(() => inspectDxvkImpl(game, prefix))
      .catch(() => 'unknown'),
    game.executable && safeAbsolute(game.executable)
      ? Promise.resolve()
          .then(() => reportReShadeImpl(game.executable))
          .catch(() => null)
      : Promise.resolve(null),
    readWinetricksLog(prefix),
  ]);

  const dxvk =
    typeof dxvkResult === 'string'
      ? result(dxvkResult)
      : dxvkResult?.managed
        ? 'managed'
        : dxvkResult?.detected
          ? dxvkResult.backup
            ? 'managed'
            : 'present'
          : dxvkResult?.canInstall || dxvkResult?.detected === false
            ? 'missing'
            : 'unknown';
  const reshade = !reshadeResult
    ? 'unknown'
    : reshadeResult.managed
      ? 'managed'
      : reshadeResult.installed
        ? 'present'
        : 'missing';

  // A Winetricks verb is positive evidence. Built-in Wine DLLs are not used to
  // claim these Microsoft components are absent, since Wine can provide them.
  const vcrun = hasVerb(log, /^vcrun(?:[0-9]{2,4})?$/i) ? 'present' : 'unknown';
  const d3dx9 = hasVerb(log, /^d3dx9(?:_[0-9]{2,3})?$/i) ? 'present' : 'unknown';
  return { dxvk, reshade, vcrun, d3dx9 };
}

module.exports = { checkDependencies, prefixPath, hasVerb };
