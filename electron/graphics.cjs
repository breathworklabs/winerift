const { gameBinary } = require('./unreal-exe.cjs');
const path = require('node:path');
const fs = require('node:fs/promises');

function dxgiOverride(value = '', library = 'dxgi') {
  const others = [];
  for (const entry of value.split(';')) {
    if (!entry.trim()) continue;
    const split = entry.indexOf('=');
    if (split < 0) {
      others.push(entry);
      continue;
    }
    const names = entry
      .slice(0, split)
      .split(',')
      .filter(
        (name) =>
          name
            .trim()
            .toLowerCase()
            .replace(/^\*/, '')
            .replace(/\.dll$/, '') !== library
      );
    if (names.length) others.push(names.join(',') + entry.slice(split));
  }
  return [...others, library + '=n,b'].join(';');
}

async function applyGraphicsEnvironment(game, env) {
  if (!game.wizardManaged || game.launchScript || !game.executable) return;
  const dir = path.dirname(await gameBinary(game.executable));
  const proxy = await (await import('../src/main/reshade.ts')).managedProxy(dir);
  if (!proxy || !(await fs.lstat(path.join(dir, proxy)).catch(() => null))?.isFile()) return;
  env.WINEDLLOVERRIDES = dxgiOverride(env.WINEDLLOVERRIDES, path.parse(proxy).name);
}

// Cover the gap between checking processes and launching a child. Multiple games
// can still start together, but no graphics operation may overlap a launch.
function graphicsGate() {
  let writing = false,
    starting = 0;
  function wrap(handler, write) {
    return async (...args) => {
      if (writing || (write && starting))
        throw new Error('Trwa uruchamianie gry lub zmiana ustawień grafiki. Spróbuj ponownie.');
      if (write) writing = true;
      else starting++;
      try {
        return await handler(...args);
      } finally {
        if (write) writing = false;
        else starting--;
      }
    };
  }
  return {
    busy: () => writing || starting > 0,
    write: (handler) => wrap(handler, true),
    launch: (handler) => wrap(handler, false),
  };
}

async function matchingPreset(file, library) {
  if (!file || !library) return;
  const stat = await fs.lstat(file).catch(() => null);
  if (!stat?.isFile() || !stat.size || stat.size > 1024 * 1024) return;
  const active = await fs.readFile(file);
  const entries = await fs.readdir(library, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.ini')) continue;
    const candidate = path.join(library, entry.name);
    if ((await fs.stat(candidate)).size === active.length && (await fs.readFile(candidate)).equals(active))
      return entry.name;
  }
}

function registerGraphics(ipcMain, { app, readLibrary, verifyGameStopped, gate, presetLibrary }) {
  async function getGame(id) {
    const game = (await readLibrary()).games.find((item) => item.id === id);
    if (!game?.executable || !path.isAbsolute(game.executable))
      throw new Error('Nie znaleziono zapisanej gry.');
    return game;
  }
  const packages = require('./dxvk-package.cjs');
  ipcMain.handle('graphics:dxvk-update', async (_, id) => {
    const state = await require('./dxvk.cjs').inspectDxvk(await getGame(id));
    if (!state.detected) throw new Error('Nie można potwierdzić wydania DXVK.');
    const release = await packages.latest();
    return {
      version: release.version,
      newer: state.version ? packages.newer(release.version, state.version) : null,
    };
  });
  ipcMain.handle('graphics:report', async (_, id) => {
    const game = await getGame(id);
    const graphicsExe = await gameBinary(game.executable);
    const config = await import('../src/main/reshade.ts');
    const [status, dxvk, backup] = await Promise.all([
      require('./reshade-report.cjs').report(graphicsExe),
      require('./dxvk.cjs').inspectDxvk(game),
      config.hasConfigBackup(graphicsExe),
    ]);
    const env = {};
    await applyGraphicsEnvironment(game, env);
    const presetName = await matchingPreset(status.preset, presetLibrary).catch(() => undefined);
    return {
      ...status,
      presetName,
      dxvk,
      dxvkPackage: packages.version,
      backup,
      override: !!env.WINEDLLOVERRIDES,
      runtime: game.launchScript ? 'script' : game.runtimeKind || 'wine',
    };
  });
  ipcMain.handle(
    'graphics:change',
    gate.write(async (event, id, request) => {
      const game = await getGame(id);
      const graphicsExe = await gameBinary(game.executable);
      if (request?.confirmed !== true || request.exe !== game.executable)
        throw new Error('Potwierdź zmianę ustawień wybranej gry.');
      if (!(await verifyGameStopped()))
        throw new Error('Nie można potwierdzić, że gra Wine/Proton/Firejail jest zamknięta.');
      const api = await import('../src/main/reshade.ts');
      const dxvk = require('./dxvk.cjs');
      switch (request.action) {
        case 'shortcuts':
        case 'repair':
          if (!(await api.inspectReShade(graphicsExe)).installed)
            throw new Error('Nie wykryto instalacji ReShade.');
          await api.repairConfig(
            graphicsExe,
            request.overlay,
            request.effects,
            request.action === 'shortcuts'
          );
          break;
        case 'restore':
          await api.restoreConfig(graphicsExe);
          break;
        case 'updateDxvk':
        case 'installDxvk':
        case 'restoreDxvk': {
          const progress = (stage, bytes, total) => {
            if (event.sender && !event.sender.isDestroyed())
              event.sender.send('graphics:progress', id, { stage, bytes, total });
          };
          if (!game.wizardManaged || game.launchScript || game.runtimeKind === 'proton')
            throw new Error('DXVK można zmienić tylko w prefixie Wine utworzonym przez kreator.');
          if (request.action === 'installDxvk')
            await dxvk.installDxvk(game, { progress, allowNetwork: true, verifyStopped: verifyGameStopped });
          else if (request.action === 'updateDxvk') {
            const release = await packages.latest();
            if (release.version !== request.version) throw new Error('Nie można potwierdzić wydania DXVK.');
            await dxvk.installDxvk(game, {
              release,
              progress,
              allowNetwork: true,
              verifyStopped: verifyGameStopped,
            });
          } else {
            progress('restore');
            await dxvk.restoreDxvk(game);
          }
          await require('./game-usage.cjs').markUsageDirty(app, id);
          break;
        }
        default:
          throw new Error('Nieznana operacja graficzna.');
      }
    })
  );
}
module.exports = { graphicsGate, applyGraphicsEnvironment, registerGraphics, dxgiOverride };
