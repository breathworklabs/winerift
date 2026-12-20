const fs = require('node:fs');
const root = '/opt/wine-game-manager';
const binary = root + '/wine-game-manager';
const expected = require('electron/package.json').version;
if (process.platform === 'linux' && fs.existsSync(binary)) {
  if (fs.readFileSync(root + '/version', 'utf8').trim() !== expected) {
    throw Error('Update the WineRift runtime in /opt/wine-game-manager to Electron ' + expected);
  }
  module.exports = binary;
} else {
  module.exports = require('electron');
}
