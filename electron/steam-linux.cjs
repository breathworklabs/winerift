const fs = require('node:fs/promises');
const path = require('node:path');

// Some depots ship Linux binaries as ordinary data files. Only repair the
// selected program on Play. Scanning and the file picker are read-only.
async function linuxExecutable(file, enable = false) {
  const handle = await fs.open(
    file,
    fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK
  );
  try {
    const info = await handle.stat();
    const head = Buffer.alloc(64);
    if (
      !info.isFile() ||
      info.nlink !== 1 ||
      info.uid !== process.getuid() ||
      info.mode & 0o6000 ||
      /\.so(?:\.|$)/i.test(path.basename(file)) ||
      (await handle.read(head, 0, head.length, 0)).bytesRead !== head.length ||
      head.readUInt32BE(0) !== 0x7f454c46 ||
      head[5] !== 1 ||
      head[6] !== 1 ||
      ![2, 3].includes(head.readUInt16LE(16))
    )
      throw Error('Invalid Linux executable');

    const i386 = head[4] === 1 && head.readUInt16LE(18) === 3;
    const amd64 = head[4] === 2 && head.readUInt16LE(18) === 62;
    if ((!i386 && !amd64) || !(i386 ? head.readUInt32LE(24) : head.readBigUInt64LE(24)))
      throw Error('Invalid ELF entry point');

    if (enable) {
      if (!(info.mode & 0o100)) await handle.chmod((info.mode & 0o777) | 0o100);
      await fs.access(file, fs.constants.X_OK);
    }
    return i386 ? 'i386' : 'amd64';
  } finally {
    await handle.close();
  }
}

// Locally supplied compatibility libraries for older 32-bit titles stay
// outside the installation. Never change the loader path of WineRift itself.
async function linuxOptions(directory, cwd, arch) {
  const options = { cwd };
  if (arch !== 'i386') return options;
  const folder = path.join(directory, 'steam-native', 'runtime', arch);
  const info = await fs.lstat(folder).catch(() => null);
  if (
    info?.isDirectory() &&
    info.uid === process.getuid() &&
    !(info.mode & 0o022) &&
    !/[:;$]/.test(folder) &&
    (await fs.realpath(folder)) === folder
  ) {
    const paths = [process.env.LD_LIBRARY_PATH, folder].filter(Boolean);
    options.env = { ...process.env, LD_LIBRARY_PATH: paths.join(':') };
  }
  return options;
}
module.exports = { linuxExecutable, linuxOptions };
