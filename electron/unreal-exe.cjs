const fs = require('node:fs/promises');
const path = require('node:path');

// Match the Unreal bootstrapper only to a sibling project with the same name.
async function gameBinary(exe) {
  if (!exe || !path.isAbsolute(exe) || !/\.exe$/i.test(exe)) return exe;
  const project = path.basename(exe).slice(0, -4);
  if (!project || project === '.' || project === '..' || /-Shipping$/i.test(project)) return exe;
  const binary = path.join(path.dirname(exe), project, 'Binaries', 'Win64', project + '-Win64-Shipping.exe');
  try {
    if ((await fs.realpath(binary)) !== binary || !(await fs.lstat(binary)).isFile()) return exe;
    if ((await fs.realpath(exe)) !== exe || !(await fs.lstat(exe)).isFile()) return exe;
    return binary;
  } catch {
    return exe;
  }
}

function recommendedExe(files) {
  const paths = new Set(files);
  const matches = files.filter((file) => {
    const match = path.basename(file).match(/^(.+)-Win64-Shipping\.exe$/i);
    if (!match) return false;
    const root = path.resolve(path.dirname(file), '../../..');
    return (
      file === path.join(root, match[1], 'Binaries', 'Win64', path.basename(file)) &&
      paths.has(path.join(root, match[1] + '.exe'))
    );
  });
  return matches.length === 1 ? matches[0] : undefined;
}
module.exports = { gameBinary, recommendedExe };
