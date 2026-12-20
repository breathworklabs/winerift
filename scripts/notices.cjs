const fs = require('node:fs');
const lock = require('../package-lock.json').packages;
const names = Object.keys(lock).filter((k) => k && (!lock[k].dev || k === 'node_modules/electron'));
const notices = names.map((dir) => {
  const { version } = lock[dir];
  const pkg = JSON.parse(fs.readFileSync(dir + '/package.json'));
  if (version !== pkg.version) throw Error('Run npm ci before generating notices');
  return [pkg.name + ' ' + version, fs.readFileSync(dir + '/LICENSE', 'utf8').trim()].join('\n\n');
});
fs.writeFileSync(
  'THIRD_PARTY_NOTICES.txt',
  [
    'WineRift — third-party notices',
    'Electron distributions must also include LICENSES.chromium.html and the applicable runtime notices.',
    ...notices,
  ].join('\n\n') + '\n'
);
