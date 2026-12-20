const fs = require('node:fs/promises');
const path = require('node:path');

function inside(root, file) {
  return file === root || file.startsWith(root + path.sep);
}

// Only read a folder explicitly selected in the native picker. The game
// receives a separate copy, never a mount of the user's home directory.
async function planHomeGame({ source, home, parent, userData, dialog, uiText }) {
  if (!inside(home, source)) return null;
  if (inside(home, parent) && parent !== path.join(home, 'Games', 'Wine'))
    throw new Error('Wybierz katalog docelowy poza katalogiem domowym.');
  const selection = await dialog.showOpenDialog({
    title: uiText('Wybierz folder zawierający tylko tę grę', 'Select a folder containing only this game'),
    defaultPath: path.dirname(source),
    properties: ['openDirectory'],
  });
  if (selection.canceled || !selection.filePaths.length) throw new Error('Anulowano import gry.');
  const root = await fs.realpath(selection.filePaths[0]);
  if (
    root === home ||
    !inside(home, root) ||
    !inside(root, source) ||
    inside(root, parent) ||
    inside(root, userData) ||
    inside(userData, root)
  ) {
    throw new Error('Wybierz osobny folder gry w katalogu domowym zawierający wybrany EXE.');
  }
  const entries = [];
  let bytes = 0;
  async function scan(dir) {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (!entry.isDirectory() && !entry.isFile())
        throw new Error('Folder gry zawiera dowiązanie lub plik specjalny. Import zablokowany.');
      const stat = await fs.lstat(file);
      entries.push({ file, relative: path.relative(root, file), directory: entry.isDirectory(), stat });
      if (entry.isDirectory()) await scan(file);
      else bytes += stat.size;
    }
  }
  await scan(root);
  const disk = await fs.statfs(parent);
  if (bytes > disk.bavail * disk.bsize) throw new Error('Brak miejsca na kopię gry.');
  return { root, entries, bytes, relativeExe: path.relative(root, source) };
}

async function copyHomeGame(plan, gameDir, onProgress = () => {}) {
  const destination = path.join(gameDir, 'game');
  await fs.mkdir(destination, { mode: 0o700 });
  try {
    let copied = 0,
      lastPercent = -1;
    const progress = () => {
      const percent = Math.floor((copied * 100) / Math.max(plan.bytes, 1));
      if (percent !== lastPercent) {
        lastPercent = percent;
        onProgress(percent);
      }
    };
    progress();
    for (const { file, relative, directory, stat } of plan.entries) {
      const target = path.join(destination, relative);
      const current = await fs.lstat(file);
      if (
        current.dev !== stat.dev ||
        current.ino !== stat.ino ||
        current.ctimeMs !== stat.ctimeMs ||
        (directory ? !current.isDirectory() : !current.isFile()) ||
        (await fs.realpath(file)) !== file
      ) {
        throw new Error('Pliki gry zmieniły się podczas importu. Spróbuj ponownie.');
      }
      if (directory) await fs.mkdir(target, { mode: 0o700 });
      else {
        await fs.copyFile(file, target, fs.constants.COPYFILE_EXCL | fs.constants.COPYFILE_FICLONE);
        copied += stat.size;
        progress();
      }
    }
    const executable = path.join(destination, plan.relativeExe);
    await fs.access(executable);
    return executable;
  } catch (error) {
    // Only the newly created copy belongs to this operation.
    await fs.rm(destination, { recursive: true, force: true });
    throw error;
  }
}
module.exports = { planHomeGame, copyHomeGame };
