const fs = require('node:fs/promises');
const wrapper = '/usr/bin/mangohud';

async function fpsOverlay(game, available = () => fs.access(wrapper, fs.constants.X_OK)) {
  const disabled = { prefix: [], env: {}, missing: false };
  if (game.showFps !== true) return disabled;
  try {
    await available();
  } catch {
    return { ...disabled, missing: true };
  }
  // A custom script controls its own sandbox. Only enable its Vulkan layer.
  // For managed launches the wrapper runs inside Firejail, after its flags.
  return {
    prefix: game.launchScript ? [] : [wrapper],
    env: { MANGOHUD: '1', MANGOHUD_CONFIG: 'fps_only,position=top-left' },
    missing: false,
  };
}
module.exports = { fpsOverlay };
