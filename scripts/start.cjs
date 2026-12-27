const { spawnSync } = require('node:child_process');
const path = require('node:path');
const config = process.env.XDG_CONFIG_HOME || path.join(require('node:os').homedir(), '.config');
const flags =
  process.platform === 'linux' &&
  require('node:fs').existsSync(path.join(config, 'wine-game-manager/sunshine.json'))
    ? ['--ozone-platform=x11']
    : [];
const result = spawnSync(require('./electron-path.cjs'), [...flags, path.resolve(__dirname, '..')], {
  stdio: 'inherit',
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
