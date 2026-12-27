const fs = require('node:fs/promises');
const path = require('node:path');
const { parseStat } = require('./reshade-process-guard.cjs');

// Require an actual executable under this game's installation. The Steam client,
// Proton command, updater and launchers can all run without the game ever starting.
function gameProgram(install, executable, argv = [], cwd = '') {
  const wine = /^(?:wine(?:64)?(?:-preloader)?|wine-preloader|wine-tkg(?:64)?)$/i.test(
    path.basename(executable)
  );
  let file = executable;
  if (wine) {
    const first = argv[0] || '';
    const arg = /^(wine|wine64)(?:-preloader)?$/i.test(path.basename(first)) ? argv[1] : first;
    if (!arg || !/\.exe$/i.test(arg)) return false;
    const win = arg.replaceAll('\\', '/').replace(/^z:\//i, '/');
    if (/^[a-z]:/i.test(win) || (!path.isAbsolute(win) && !cwd)) return false;
    file = path.resolve(cwd || '/', win);
  }
  if (!file.startsWith(install + '/')) return false;
  const base = path.basename(file);
  return !/^(?:dowser|steam|steamwebhelper|gameoverlayui|wineboot|winedevice|services|rundll32|explorer|unitycrashhandler(?:32|64)?|crashreportclient(?:editor)?|crashpad_handler|unins\d*|setup|dxsetup|vc_redist[^/]*|installscript|easyanticheat(?:_eos)?_setup|(?:paradox |2k)?launcher)(?:\.exe)?$/i.test(
    base
  );
}

async function findGameProcess(install, known, proc = '/proc') {
  const boot = (await fs.readFile(path.join(proc, 'sys/kernel/random/boot_id'), 'utf8')).trim();
  async function inspect(pid) {
    const base = path.join(proc, String(pid));
    try {
      const exe = await fs.readlink(path.join(base, 'exe'));
      if (!exe.startsWith(install + '/') && !/^wine/i.test(path.basename(exe))) return;
      if ((await fs.stat(base)).uid !== process.getuid()) return;
      const read = async () => parseStat(await fs.readFile(path.join(base, 'stat'), 'utf8'));
      const before = await read();
      if (['Z', 'X'].includes(before.state)) return;
      let args, cwd;
      if (!exe.startsWith(install + '/')) {
        // Wine exposes the Windows program as argv[0] or argv[1]. No arguments
        // or process environment are ever stored or sent to the renderer.
        args = (await fs.readFile(path.join(base, 'cmdline'), 'utf8')).split('\0', 2);
        cwd = await fs.readlink(path.join(base, 'cwd')).catch(() => '');
      }
      if (!gameProgram(install, exe, args, cwd)) return;
      const after = await read();
      if (after.startTime !== before.startTime || ['Z', 'X'].includes(after.state)) return;
      return { pid, key: boot + ':' + after.startTime };
    } catch (e) {
      // Other users' process links are inaccessible. PIDs routinely disappear.
      if (!['ENOENT', 'ESRCH', 'ENOTDIR', 'EACCES', 'EPERM'].includes(e.code)) throw e;
    }
  }
  if (known) {
    const found = await inspect(known.pid);
    if (found?.key === known.key) return found;
  }
  const pids = (await fs.readdir(proc)).filter((n) => /^[1-9]\d*$/.test(n)).map(Number);
  for (let i = 0; i < pids.length; i += 32) {
    const found = (await Promise.all(pids.slice(i, i + 32).map(inspect))).find(Boolean);
    if (found) return found;
  }
  return null;
}

module.exports = { gameProgram, findGameProcess };
