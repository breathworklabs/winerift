// Steam only provides an install directory. Bind a graphics target to a real EXE
// inside it and recheck the manifest every time the UI uses that target.
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { installation, gameExe } = require('./steam-launch.cjs');
const { gameBinary } = require('./unreal-exe.cjs');
const { playStore } = require('./steam-play-store.cjs');
const { report } = require('./reshade-report.cjs');
const { validId } = require('./steam-local.cjs');
const { gameProgram } = require('./steam-process.cjs');

const eligible = (game) =>
  game?.install && game.runtime !== 'linux' && ['installed', 'update'].includes(game.state);
const isSteamTarget = (value) => typeof value === 'string' && value.startsWith('steam:');
const api = () => import('../src/main/reshade.ts');

async function verifiedBinary(game, relative) {
  const binary = await gameBinary(await gameExe(game, relative));
  if (binary !== path.join(game.install, relative)) await gameExe(game, path.relative(game.install, binary));
  return binary;
}

// Bound discovery to likely Windows binary folders. Ignore links and installers.
// An ambiguous installation can always be selected in the native file dialog.
async function existing(game) {
  const root = await installation(game);
  const queue = [root],
    matches = [];
  for (let at = 0; at < queue.length && at < 96; at++) {
    const dir = queue[at];
    if ((await fs.realpath(dir).catch(() => null)) !== dir) continue;
    const items = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    const names = new Set(items.filter((item) => item.isFile()).map((item) => item.name));
    if (
      (names.has('ReShade.ini') && (names.has('dxgi.dll') || names.has('d3d9.dll'))) ||
      items.some((i) => i.isDirectory() && i.name === '.steam-reshade-backup')
    ) {
      const choices = [...names].filter(
        (name) => /\.exe$/i.test(name) && gameProgram(root, path.join(dir, name))
      );
      for (const name of choices.slice(0, 24)) {
        const exe = await verifiedBinary(game, path.relative(root, path.join(dir, name))).catch(() => null);
        if (!exe || path.dirname(exe) !== dir) continue;
        const status = await (await api()).inspectReShade(exe).catch(() => null);
        if (status?.installed || status?.managed) matches.push({ exe, installed: status.installed });
      }
    }
    for (const item of items) {
      if (
        item.isDirectory() &&
        !item.name.startsWith('.') &&
        queue.length < 120 &&
        (/^(?:win(?:32|64)|bin(?:32|64)?|x64|x86|binaries|game|release|pc|retail|windows|windowsnoeditor)$/i.test(
          item.name
        ) ||
          (dir === root &&
            !/^(?:data|engine|content|assets|_commonredist|support|reshade-shaders|.*_data)$/i.test(
              item.name
            )))
      ) {
        queue.push(path.join(dir, item.name));
      }
    }
  }
  return {
    installed: matches.some((m) => m.installed),
    exe: matches.length === 1 ? matches[0].exe : undefined,
  };
}

function steamEffects({ directory, getGame, pick, directExe, changed, uiText }) {
  const saved = playStore(directory, 'steam-effects.json');
  const targets = new Map(),
    cache = new Map();
  const invalid = () =>
    Error(uiText('Sprawdź plik EXE i odśwież grę Steam.', 'Check the EXE and refresh the Steam game.'));
  async function selected(game) {
    await saved.ready();
    const choice = saved.get(game.appId);
    if (choice?.root === game.install) return verifiedBinary(game, choice.exe).catch(() => null);
    const direct = directExe(game);
    if (direct) return verifiedBinary(game, direct).catch(() => null);
  }
  async function detect(game, force = false) {
    if (!eligible(game)) return;
    const key = [game.install, game.buildId, game.lastUpdated].join('\0');
    let known = cache.get(game.appId);
    if (force || known?.key !== key || Date.now() - known.time > 300000) {
      known = {
        key,
        time: Date.now(),
        task: (async () => {
          const exe = await selected(game);
          if (exe) return { exe, installed: (await (await api()).inspectReShade(exe)).installed };
          return existing(game);
        })().catch(() => ({ installed: false })),
      };
      cache.set(game.appId, known);
    }
    return known.task;
  }
  function bind(game, exe) {
    const id = game.appId;
    const current = targets.get(id);
    if (current?.exe === exe && current.root === game.install) return current;
    const target = {
      exe,
      key: 'steam:' + id + ':' + randomUUID(),
      relative: path.relative(game.install, exe),
      root: game.install,
    };
    targets.set(id, target);
    return target;
  }
  async function info(id, choose = false) {
    const game = await getGame(id, choose);
    if (!eligible(game)) throw invalid();
    if (choose) {
      const file = await pick(game);
      if (!file) return null;
      const current = await getGame(id, true);
      if (game.install !== current?.install) throw invalid();
      const binary = await verifiedBinary(current, file);
      await saved.update(id, () => ({ root: game.install, exe: path.relative(game.install, binary) }));
      targets.delete(id);
      changed(id);
    }
    const { exe, installed } = await detect(game, true);
    if (!exe) return { installed };
    const { key, relative } = bind(game, exe);
    const status = await (await api()).inspectReShade(exe);
    const diagnostics = status.installed ? await report(exe).catch(() => null) : null;
    return {
      key,
      relative,
      installed: status.installed,
      managed: status.managed,
      proxy: status.proxy,
      preset: diagnostics?.preset && path.basename(diagnostics.preset),
      overlay: diagnostics?.overlay,
      compiled: diagnostics?.compiled.length,
      expected: diagnostics?.expected.length,
      stale: diagnostics?.stale,
      errors: diagnostics?.errors.length,
      direct: directExe(game)
        ? exe === (await verifiedBinary(game, directExe(game)).catch(() => null))
        : false,
    };
  }
  async function resolve(key, write = false) {
    const id = isSteamTarget(key) && Number(key.split(':')[1]);
    const chosen = targets.get(id);
    if (!validId(id) || !chosen || chosen.key !== key) throw invalid();
    const game = await getGame(id, write);
    if (!eligible(game) || game.install !== chosen.root) throw invalid();
    const exe = await verifiedBinary(game, chosen.relative);
    if (exe !== chosen.exe || targets.get(id) !== chosen) throw invalid();
    return { id: key, name: game.name, appId: id, executable: exe };
  }
  function invalidate(id) {
    cache.delete(id);
  }
  return { info, resolve, detect, invalidate, bind };
}

module.exports = { steamEffects, isSteamTarget, verifiedBinary, existing };
