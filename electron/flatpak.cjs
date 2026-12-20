const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const wineBinary = '/app/wine/bin/wine';
async function discover(data) {
  const root = path.join(data, 'Games');
  await fs.mkdir(root, { recursive: true, mode: 0o700 });
  const files = [];
  let count = 0;
  async function walk(dir, depth) {
    if ((await fs.realpath(dir)) !== dir) throw Error('Invalid game directory');
    for await (const entry of await fs.opendir(dir)) {
      if (++count > 100000 || depth > 32) throw Error('Game directory too large');
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(file, depth + 1);
      else if (entry.isFile() && /\.exe$/i.test(file)) files.push(path.relative(root, file));
    }
  }
  await walk(root, 0);
  return { root, files: files.sort() };
}

async function prepare(data, relative, games) {
  const { root, files } = await discover(data);
  if (!files.includes(relative)) throw Error('Invalid game selection');
  const executable = path.join(root, relative);
  if ((await fs.realpath(executable)) !== executable) throw Error('Invalid game path');
  if (games.some((game) => game.executable === executable)) throw Error('EXE already in library');
  const id = randomUUID();
  const winePrefix = path.join(data, 'Prefixes', id);
  await fs.mkdir(winePrefix, { recursive: true, mode: 0o700 });
  return {
    id,
    name: path.parse(relative).name,
    executable,
    workingDir: path.dirname(executable),
    runtimeKind: 'wine',
    wineBinary,
    winePrefix,
    wizardManaged: true,
    firejail: { enabled: false, network: false },
    playtimeSeconds: 0,
  };
}
module.exports = { discover, prepare };
