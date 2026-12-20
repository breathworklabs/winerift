// Fetch only when the author explicitly prepares documentation screenshots.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const covers = require('./demo-covers.json');
const folder = path.join(__dirname, '../.stage/demo-covers');

function readCover({ url, sha256 }, download = false) {
  const file = path.join(folder, sha256);
  const cached = fs.existsSync(file);
  if (!cached && !download) throw Error('Run node scripts/demo-covers.cjs first');
  if (new URL(url).origin !== 'https://upload.wikimedia.org') throw Error('Invalid source');
  const bytes = cached
    ? fs.readFileSync(file)
    : execFileSync(
        'curl',
        [
          '--fail',
          '--silent',
          '--show-error',
          '--max-time',
          '60',
          '--retry',
          '2',
          '--user-agent',
          'WineRiftDocs/1.0 (https://github.com/breathworklabs/winerift)',
          url,
        ],
        { maxBuffer: 20 * 1024 * 1024 }
      );
  if (createHash('sha256').update(bytes).digest('hex') !== sha256)
    throw Error('Check artwork and license for ' + url);
  if (!cached) fs.writeFileSync(file, bytes, { flag: 'wx' });
  return bytes;
}
if (require.main === module) {
  fs.mkdirSync(folder, { recursive: true });
  for (const cover of covers) readCover(cover, true);
  console.log('Verified', covers.length, 'demo covers');
}
module.exports = { covers, readCover };
