const fs = require('node:fs/promises');
const path = require('node:path');

const GONE = new Set(['ENOENT', 'ESRCH', 'ENOTDIR']);

function parseStat(text) {
  const close = text.lastIndexOf(')');
  if (close < 0) throw new Error('Malformed /proc stat');
  const fields = text
    .slice(close + 1)
    .trim()
    .split(/\s+/);
  if (fields.length < 20) throw new Error('Malformed /proc stat');
  const state = fields[0];
  const ppid = Number(fields[1]);
  const pgrp = Number(fields[2]);
  const startTime = fields[19];
  if (!Number.isSafeInteger(ppid) || !Number.isSafeInteger(pgrp) || !/^\d+$/.test(startTime))
    throw new Error('Malformed /proc stat');
  return { state, ppid, pgrp, startTime };
}

function processTokens(commandLine) {
  return commandLine.split('\0').filter(Boolean);
}
function basename(token) {
  return path.posix.basename(token.replaceAll('\\', '/')).toLowerCase();
}
function classifyProcess(comm, commandLine) {
  const tokens = processTokens(commandLine);
  const names = [comm, ...tokens].map((value) => basename(value));
  // Only the process identity and argv[0] identify the executable. Scanning
  // every argument made an app launched from a directory named "firejail"
  // look like an active Firejail process.
  const executableNames = [comm, tokens[0] || ''].map((value) => basename(value));
  if (executableNames.some((name) => name === 'firejail' || name === 'firejail-profile')) return 'firejail';
  if (
    names.some((name) =>
      /^(wine|wine64|wine-preloader|wine64-preloader|wineserver|wineboot|winedevice)(\.exe)?$/.test(name)
    )
  )
    return 'wine';
  // Proton is commonly started as `python3 /path/to/proton run...`, so check
  // every argument basename rather than only the executable/comm field.
  if (names.some((name) => name === 'proton' || /^proton-[a-z0-9._-]+$/.test(name))) return 'proton';
  // Wine exposes a Windows process name in /proc (often Z:\...\game.exe).
  // This is intentionally conservative: an ambiguous Windows executable is
  // enough to block a ReShade mutation until the user can verify it stopped.
  if (names.some((name) => name.endsWith('.exe'))) return 'windows-executable';
  return null;
}

async function inspectWineActivity({ procRoot = '/proc', uid = process.getuid(), fileSystem = fs } = {}) {
  let entries;
  try {
    entries = await fileSystem.readdir(procRoot, { withFileTypes: true });
  } catch (error) {
    return {
      active: true,
      uncertain: true,
      processes: [],
      reason: `Cannot inspect process table: ${error.code || error.message}`,
    };
  }

  const found = [];
  let uncertain = false;
  let uncertaintyReason = '';
  const pids = entries.filter((entry) => entry.isDirectory() && /^\d+$/.test(entry.name));
  await Promise.all(
    pids.map(async (entry) => {
      const base = path.join(procRoot, entry.name);
      try {
        const owner = await fileSystem.stat(base);
        if (owner.uid !== uid) return;
        const first = parseStat(await fileSystem.readFile(path.join(base, 'stat'), 'utf8'));
        if (first.state === 'Z' || first.state === 'X') return;
        const status = await fileSystem.readFile(path.join(base, 'status'), 'utf8');
        const uidMatch = status.match(/^Uid:\s+(\d+)/m);
        if (!uidMatch) throw new Error('Missing process UID');
        if (Number(uidMatch[1]) !== uid) return;
        const [comm, cmdBuffer] = await Promise.all([
          fileSystem.readFile(path.join(base, 'comm'), 'utf8'),
          fileSystem.readFile(path.join(base, 'cmdline')),
        ]);
        let commandLine = Buffer.isBuffer(cmdBuffer) ? cmdBuffer.toString('utf8') : String(cmdBuffer);
        // Electron can rewrite argv as one process title, including the project
        // directory. Only strip a joined title when the kernel confirms its prefix.
        const tokens = processTokens(commandLine);
        if (
          tokens.length === 1 &&
          tokens[0].includes(' ') &&
          classifyProcess(comm.trim(), commandLine) === 'firejail'
        ) {
          const exe = await fileSystem.readlink(path.join(base, 'exe')).catch(() => null);
          if (exe && tokens[0].startsWith(exe + ' ')) commandLine = exe;
        }
        const second = parseStat(await fileSystem.readFile(path.join(base, 'stat'), 'utf8'));
        // A PID that was recycled during the read must not be classified using
        // mixed metadata. Treat it as a transiently vanished process.
        if (first.startTime !== second.startTime) return;
        const kind = classifyProcess(comm.trim(), commandLine);
        if (kind) found.push({ pid: Number(entry.name), kind, comm: comm.trim() });
      } catch (error) {
        if (GONE.has(error.code)) return;
        uncertain = true;
        uncertaintyReason ||= `Cannot verify process ${entry.name}: ${error.code || error.message}`;
      }
    })
  );

  return {
    active: uncertain || found.length > 0,
    uncertain,
    processes: found.sort((a, b) => a.pid - b.pid),
    reason: uncertain
      ? uncertaintyReason
      : found.length
        ? 'Wine, Proton, Firejail or a Windows process is still running.'
        : '',
  };
}

async function assertNoWineActivity(options) {
  const result = await inspectWineActivity(options);
  if (result.uncertain)
    throw new Error('Nie można bezpiecznie sprawdzić, czy gra działa. Zmiany ReShade zostały zablokowane.');
  if (result.active) {
    const kinds = [...new Set(result.processes.map((process) => process.kind))].join(', ');
    throw new Error(`Zamknij działające procesy gry (${kinds}), zanim zmienisz ReShade.`);
  }
  return result;
}

module.exports = { parseStat, processTokens, classifyProcess, inspectWineActivity, assertNoWineActivity };
