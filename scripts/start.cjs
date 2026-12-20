const { spawnSync } = require('node:child_process');
const result = spawnSync(require('./electron-path.cjs'), [require('node:path').resolve(__dirname, '..')], {
  stdio: 'inherit',
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
