const path = require('node:path');
const { isSteamTarget } = require('./steam-effects.cjs');

/** Register preset-only IPC. `verifyGameStopped` must inspect the launch supervisor's
 * process group/session state and known Wine/Firejail processes. It must return false
 * when any part of the state is unknown; cmdline basename matching is insufficient.
 */
function registerReshadeIpc(
  ipcMain,
  {
    verifyGameStopped,
    guardWrite = (handler) => handler,
    presetLibrary,
    steamLibrary,
    defaultPresetPath = path.join(__dirname, '../assets/default-preset.ini'),
  }
) {
  if (typeof verifyGameStopped !== 'function') throw new TypeError('verifyGameStopped callback is required');
  const modulePromise = import('../src/main/reshade.ts');
  async function resolveExe(value, write = false) {
    if (isSteamTarget(value)) return (await steamLibrary.effects.resolve(value, write)).executable;
    return localExe(value);
  }
  function update(handler) {
    return guardWrite(async (event, value, ...args) => {
      const result = await handler(event, value, ...args);
      if (isSteamTarget(value)) steamLibrary.effectsChanged(Number(value.split(':')[1]));
      return result;
    });
  }
  ipcMain.handle('reshade:inspect', async (_event, gameExe) => {
    const api = await modulePromise;
    return api.inspectReShade(await resolveExe(gameExe));
  });
  ipcMain.handle('reshade:presets:list', async () => (await modulePromise).listPresets(presetLibrary));
  ipcMain.handle('reshade:presets:import', async (_event, source, name) =>
    (await modulePromise).importPreset(source, name, presetLibrary)
  );
  ipcMain.handle('reshade:presets:save', async (_event, gameExe, name) =>
    (await modulePromise).savePreset(await resolveExe(gameExe), name, presetLibrary)
  );
  ipcMain.handle(
    'reshade:presets:apply',
    update(async (_event, gameExe, presetPath) => {
      const exe = await resolveExe(gameExe, true);
      if (!(await verifyGameStopped(exe)))
        throw new Error('Nie można potwierdzić, że gra Wine/Proton/Firejail jest zamknięta.');
      if (
        typeof presetPath !== 'string' ||
        path.basename(presetPath) !== presetPath ||
        !presetPath.toLowerCase().endsWith('.ini')
      )
        throw new Error('Nieprawidłowy preset.');
      return (await modulePromise).applyPreset(exe, path.join(presetLibrary, presetPath));
    })
  );
  ipcMain.handle(
    'reshade:remove',
    update(async (_event, gameExe, acknowledged) => {
      const exe = await resolveExe(gameExe, true);
      if (acknowledged !== true) throw new Error('Potwierdź przywrócenie kopii ReShade.');
      const api = await modulePromise;
      return api.removeReShade(exe, { verifyGameStopped: (target) => verifyGameStopped(target) });
    })
  );
  ipcMain.handle(
    'reshade:install',
    update(async (_event, gameExe, dllPath, shaderDirectory, acknowledged, proxy) => {
      const exe = await resolveExe(gameExe, true);
      if (acknowledged !== true)
        throw new Error('Potwierdź zachowanie istniejącej konfiguracji przed instalacją.');
      const dll = validateAbsolutePath(dllPath);
      const shaders = validateAbsolutePath(shaderDirectory);
      const api = await modulePromise;
      return api.installReShade(
        exe,
        dll,
        shaders,
        { verifyGameStopped: (targetExe) => verifyGameStopped(targetExe) },
        defaultPresetPath,
        proxy
      );
    })
  );
}

function localExe(value) {
  if (typeof value !== 'string' || !path.isAbsolute(value) || !value.toLowerCase().endsWith('.exe'))
    throw new Error('Nieprawidłowa ścieżka EXE gry.');
  return require('./unreal-exe.cjs').gameBinary(value);
}
function validateAbsolutePath(value) {
  if (typeof value !== 'string' || !path.isAbsolute(value) || value.includes('\0'))
    throw new Error('Nieprawidłowa ścieżka lokalnego zasobu.');
  return value;
}

module.exports = { registerReshadeIpc };
