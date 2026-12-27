const { spawnSync } = require('node:child_process');
const path = require('node:path');
const config = process.env.XDG_CONFIG_HOME || path.join(require('node:os').homedir(), '.config');
const profile = require('../package.json').version.endsWith('-dev')
  ? 'winerift-gog-epic-dev'
  : 'wine-game-manager';
const flags =
  process.platform === 'linux' && require('node:fs').existsSync(path.join(config, profile, 'sunshine.json'))
    ? ['--ozone-platform=x11']
    : [];
const result = spawnSync(require('./electron-path.cjs'), [...flags, path.resolve(__dirname, '..')], {
  stdio: 'inherit',
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
