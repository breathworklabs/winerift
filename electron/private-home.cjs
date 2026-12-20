const fs = require('node:fs/promises');
const path = require('node:path');
const inside = (dir, file) => file === dir || file.startsWith(dir + path.sep);
function visiblePath(file, priv, home) {
  if (!path.isAbsolute(file)) throw new Error('Nieprawidłowa ścieżka gry.');
  file = path.resolve(file);
  if (!inside(home, file)) return file;
  if (!inside(priv, file)) throw new Error('Firejail ukrywa tę ścieżkę w HOME.');
  return path.join(home, path.relative(priv, file));
}
// Check the bind mount in the actual child, not in a separate probe process.
// Only the fixed script is evaluated. All paths and game arguments are positional.
const check = `if [ "$(/usr/bin/stat -Lc '%d:%i' -- "$HOME")" != "$1" ]; then
 echo 'WineRift: private HOME verification failed' >&2
 exit 71
fi
if [ -n "$2" ]; then cd -- "$2" || exit 72; fi
shift 2
exec "$@"`;
async function guarded(args, priv, cwd = '') {
  const dir = await fs.realpath(priv);
  const home = await fs.realpath(require('node:os').homedir());
  if (dir === '/' || inside(dir, home) || !(await fs.stat(dir)).isDirectory())
    throw new Error('Nieprawidłowy prywatny katalog gry.');
  const { dev, ino } = await fs.stat(dir, { bigint: true });
  const index = args.findIndex((a) => !a.startsWith('--'));
  if (index < 0 || !args.includes('--private=' + priv))
    throw new Error('Nieprawidłowa konfiguracja Firejail.');
  return [
    ...args.slice(0, index),
    '/bin/bash',
    '-p',
    '-c',
    check,
    'winerift-home',
    dev + ':' + ino,
    cwd,
    ...args.slice(index),
  ];
}
module.exports = { guarded, visiblePath };
