// Start only the native Linux client. The selected game stays in WineRift's
// folder and prefix. Sending a rungameid URI here would request a second install.
const fs = require('node:fs/promises');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { setTimeout: wait } = require('node:timers/promises');

async function steamDesktop() {
  const result = await promisify(execFile)(
    '/usr/bin/xdg-mime',
    ['query', 'default', 'x-scheme-handler/steam'],
    { timeout: 2500 }
  ).catch(() => null);
  return result?.stdout.trim();
}

async function nativeCommand(desktop) {
  if (desktop !== 'steam.desktop') return;
  for (const program of ['/usr/bin/steam', '/usr/games/steam']) {
    if (
      await fs.access(program, fs.constants.X_OK).then(
        () => true,
        () => false
      )
    )
      return program;
  }
}

// A PID left after a crash, a launcher script and a WebHelper are not a
// running Steam client. Match the executable, owner and the open command pipe.
// No Steam login files, process arguments or environment are read.
async function probeClient(home, proc = '/proc') {
  const config = path.join(home, '.steam');
  const pidFile = path.join(config, 'steam.pid');
  const marker = await fs.lstat(pidFile).catch(() => null);
  if (!marker?.isFile() || marker.size > 24 || marker.uid !== process.getuid()) return;
  const pid = (await fs.readFile(pidFile, 'utf8').catch(() => '')).trim();
  if (!/^[1-9]\d{0,7}$/.test(pid)) return;
  const processDir = path.join(proc, pid);
  const [owner, exe, root] = await Promise.all([
    fs.stat(processDir).catch(() => null),
    fs.readlink(path.join(processDir, 'exe')).catch(() => null),
    fs.realpath(path.join(config, 'root')).catch(() => null),
  ]);
  if (
    !root ||
    !exe ||
    owner?.uid !== process.getuid() ||
    !['steamrt64', 'ubuntu12_32', 'ubuntu12_64', 'linux32', 'linux64', ''].some(
      (folder) => exe === path.join(root, folder, 'steam')
    )
  )
    return;
  const fifo = path.join(config, 'steam.pipe');
  const stat = await fs.lstat(fifo).catch(() => null);
  if (!stat?.isFIFO() || stat.uid !== process.getuid()) return { root, ready: false };
  const fd = path.join(processDir, 'fd');
  const entries = await fs.readdir(fd).catch(() => []);
  for (const entry of entries.slice(0, 512)) {
    const target = await fs.readlink(path.join(fd, entry)).catch(() => null);
    if (target === fifo) return { root, ready: true };
  }
  return { root, ready: false };
}

function steamBackground({
  home,
  uiText,
  run,
  probe = () => probeClient(home),
  command = async () => nativeCommand(await steamDesktop()),
  delay = wait,
  attempts = 125,
}) {
  let pending;
  async function connect() {
    const active = await probe();
    if (active?.ready) return active.root;
    if (!active) {
      const binary = await command();
      if (!binary)
        throw Error(
          uiText(
            'Uruchom systemowy klient Steam w Linuksie lub wyłącz „Steam w tle” w ustawieniach gry.',
            'Start the native Steam client on Linux or turn off Steam in the background in the game settings.'
          )
        );
      await run(binary, ['-silent']);
    }
    for (let i = 0; i < attempts; i++) {
      await delay(600);
      const client = await probe();
      if (client?.ready) {
        // Give a newly launched client time to finish signing in. Recheck
        // after a bootstrap update, which can replace Steam's main process.
        await delay(3000);
        const latest = await probe();
        if (latest?.ready && latest.root === client.root) return client.root;
      }
    }
    throw Error(
      uiText(
        'Steam nie jest jeszcze gotowy. Dokończ logowanie lub aktualizację i ponów próbę.',
        'Steam is not ready. Finish signing in or updating Steam and try again.'
      )
    );
  }
  return {
    ensure() {
      pending ??= connect().finally(() => {
        pending = undefined;
      });
      return pending;
    },
  };
}

module.exports = { steamDesktop, nativeCommand, probeClient, steamBackground };
