const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { readTail, earlyLaunchFailure, failedDx9Effects } = require('./diagnostics.cjs');

function signature(g) {
  const values = [
    g.executable,
    g.launchScript,
    g.runtimeKind,
    g.wineBinary,
    g.winePrefix,
    g.protonPath,
    g.protonCompatDataPath,
    g.workingDir,
    g.args,
    g.firejail?.enabled,
    g.firejail?.privateDir,
    g.firejail?.network,
    ...(g.showFps === true ? [true] : []),
  ];
  return createHash('sha256').update(JSON.stringify(values)).digest('hex');
}

// Keep timing out of the game's output. A new launch truncates the log, so
// metadata is valid only while the same log timestamp and size still match.
async function recordExit(session, seconds) {
  const { logFile, startedAt, launchSignature, exitCode, exitSignal } = session;
  if (!logFile) return;
  const stat = await fs.stat(logFile);
  const data = {
    startedAt,
    seconds,
    exitCode,
    exitSignal,
    launchSignature,
    compilerFailure: session.compilerFailure || undefined,
    mtime: stat.mtimeMs,
    size: stat.size,
  };
  const tmp = logFile + '.' + randomUUID();
  try {
    await fs.writeFile(tmp, JSON.stringify(data), { mode: 0o600, flag: 'wx' });
    await fs.rename(tmp, logFile + '.json');
  } finally {
    await fs.rm(tmp, { force: true });
  }
}

const libraries = [
  ['vcrun2022', /^(?:vcruntime140(?:_1)?|msvcp140(?:_[12])?|concrt140|vcomp140)\.dll$/i],
  ['vcrun2013', /^(?:msvc[pr]120|vcomp120)\.dll$/i],
  ['d3dx9', /^d3dx9_(?:2[4-9]|3\d|4[0-3])\.dll$/i],
  ['d3dcompiler_43', /^d3dcompiler_43\.dll$/i],
];
function analyze({ text = '', session, reshade, dxvk, installed = [] }) {
  const items = new Map();
  const add = (key, evidence, source = 'launch') => {
    if (!items.has(key)) items.set(key, { key, evidence: evidence.trim().slice(0, 320), source });
  };
  if ((session?.compilerFailure || failedDx9Effects(text)) && !installed.includes('d3dcompiler_43'))
    add(
      'd3dcompiler_43',
      'E5017 · fx_2_0 · Failed shader setup.',
      session?.compilerFailure ? 'Braid · log.txt' : 'launch'
    );
  for (const line of text.split(/\r?\n/)) {
    if (/^bwrap: /i.test(line)) add('overlay', line);
    const dll = line.match(/err:module:import_dll\s+Library\s+["']?([\w.]+\.dll)["']?\s+.*not found/i)?.[1];
    if (dll) {
      const pkg = libraries.find(([, pattern]) => pattern.test(dll))?.[0];
      if (pkg && !installed.includes(pkg)) add(pkg, line);
    }
    if (
      /VK_ERROR_(?:INCOMPATIBLE_DRIVER|INITIALIZATION_FAILED)|DXVK: (?:No adapters found|Failed to create Vulkan instance)|failed to load libvulkan\.so/i.test(
        line
      )
    )
      add('vulkan', line);
    if (
      /wine: (?:could not load kernel32\.dll|.*is not a valid wine prefix|.*is not owned by you)/i.test(line)
    )
      add('prefix', line);
    const terminal = earlyLaunchFailure(line, session?.seconds ?? Infinity);
    if (terminal) add(terminal, line);
  }
  if (reshade?.installed && !reshade.stale) {
    const errors = reshade.errors;
    const texture = errors.find((line) => /Failed to create empty texture resource/i.test(line));
    if (texture && errors.some((line) => /DXGI_ERROR_UNSUPPORTED/i.test(line)) && !reshade.compiled.length) {
      if (!dxvk?.detected) add(dxvk?.canInstall ? 'dxvk' : 'graphics', texture, 'ReShade.log');
    }
    const shader = errors.find((line) =>
      /failed to compile|\.fx\b.*(?:error|failed)|error X\d{4}/i.test(line)
    );
    if (shader) add('shader', shader, 'ReShade.log');
  }
  if (
    !items.size &&
    !installed.length &&
    session?.seconds <= 15 &&
    (session.exitSignal || session.exitCode > 0)
  )
    add('exit', session.seconds + ' s · ' + (session.exitSignal || session.exitCode), 'process');
  return [...items.values()];
}

async function diagnose(game, file, scriptLog) {
  const stat = await fs.lstat(file).catch(() => null);
  const hasLog = stat?.isFile();
  let session;
  if (hasLog) {
    const meta = await fs.lstat(file + '.json').catch(() => null);
    if (meta?.isFile() && meta.size < 4096) {
      const saved = await fs
        .readFile(file + '.json', 'utf8')
        .then(JSON.parse)
        .catch(() => null);
      if (saved?.mtime === stat.mtimeMs && saved.size === stat.size) session = saved;
    }
  }
  if (session && session.launchSignature !== signature(game)) return { state: 'changed', items: [] };
  let text = hasLog ? await readTail(file) : '';
  if (game.launchScript && scriptLog && session) {
    const extra = await fs.lstat(scriptLog).catch(() => null);
    if (extra?.isFile() && extra.mtimeMs >= session.startedAt && (await fs.realpath(scriptLog)) === scriptLog)
      text += '\n' + (await readTail(scriptLog));
  }
  let reshade,
    dxvk,
    installed = [];
  const wine =
    game.wizardManaged && !game.launchScript && game.runtimeKind !== 'proton' && game.firejail?.enabled;
  if (!game.launchScript && game.executable) {
    reshade = await require('./reshade-report.cjs')
      .report(game.executable)
      .catch(() => null);
    if (
      reshade &&
      (reshade.stale || Date.parse(reshade.logTime) < (session?.startedAt ?? stat?.mtimeMs ?? 0) - 1000)
    )
      reshade = null;
    if (wine && reshade?.errors.length)
      dxvk = await require('./dxvk.cjs')
        .inspectDxvk(game)
        .catch(() => null);
  }
  if (wine && game.winePrefix && (session?.compilerFailure || /import_dll|E5017/i.test(text))) {
    const log = path.join(game.winePrefix, 'winetricks.log');
    const history = await fs.lstat(log).catch(() => null);
    if (history?.isFile() && history.mtimeMs > (stat?.mtimeMs ?? 0) && (await fs.realpath(log)) === log)
      installed = (await readTail(log)).split(/\r?\n/).map((s) => s.trim());
  }
  const items = analyze({ text, session, reshade, dxvk, installed });
  return {
    items,
    state: items.length ? 'issues' : text || reshade?.logTime ? 'clear' : 'empty',
    canInstall: !!wine,
    version: require('./dxvk-package.cjs').version,
    time: session?.startedAt ?? stat?.mtimeMs ?? (reshade?.logTime ? Date.parse(reshade.logTime) : undefined),
  };
}
module.exports = { signature, recordExit, analyze, diagnose };
