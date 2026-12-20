const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

// A PID may be reused. Match the boot, process group leader and kernel start tick.
async function identity(pid, proc = '/proc') {
  if (!Number.isSafeInteger(pid) || pid <= 1) return null;
  try {
    const [raw, boot] = await Promise.all([
      fs.readFile(path.join(proc, String(pid), 'stat'), 'utf8'),
      fs.readFile(path.join(proc, 'sys/kernel/random/boot_id'), 'utf8'),
    ]);
    const fields = raw
      .slice(raw.lastIndexOf(')') + 1)
      .trim()
      .split(/\s+/);
    if (['Z', 'X'].includes(fields[0]) || Number(fields[2]) !== pid || !/^\d+$/.test(fields[19])) return null;
    return boot.trim() + ':' + fields[19];
  } catch (e) {
    if (['ENOENT', 'ESRCH', 'ENOTDIR'].includes(e.code)) return null;
    throw e;
  }
}
async function persist(session) {
  const { pid, startedAt, launchSignature, logFile } = session;
  const key = session.key || (await identity(pid));
  if (!key || session.finished) return;
  session.key = key;
  const temp = logFile + '.' + randomUUID();
  try {
    await fs.writeFile(
      temp,
      JSON.stringify({
        pid,
        startedAt,
        stoppedAt: session.stoppedAt,
        checkpointAt: session.checkpointAt,
        launchSignature,
        key,
        modId: session.modEntry?.id,
        proton: !!session.protonLog,
      }),
      { mode: 0o600, flag: 'wx', flush: true }
    );
    if (!session.finished) await fs.rename(temp, logFile + '.active');
  } finally {
    await fs.rm(temp, { force: true });
  }
}
async function markCompleted(logFile, startedAt, seconds) {
  const temp = logFile + '.' + randomUUID();
  try {
    await fs.writeFile(temp, JSON.stringify({ completed: true, startedAt, seconds }), {
      mode: 0o600,
      flag: 'wx',
      flush: true,
    });
    await fs.rename(temp, logFile + '.active');
  } finally {
    await fs.rm(temp, { force: true });
  }
}
async function clear(logFile) {
  await fs.rm(logFile + '.active', { force: true });
}
async function recover(logFile, proc = '/proc') {
  const file = logFile + '.active';
  const stat = await fs.lstat(file).catch((e) => {
    if (e.code !== 'ENOENT') throw e;
  });
  if (!stat) return null;
  if (!stat.isFile() || stat.size > 2048) return null;
  const data = await fs
    .readFile(file, 'utf8')
    .then(JSON.parse)
    .catch(() => null);
  // A completed session needs a library commit, not a live process.
  if (
    data?.completed === true &&
    Number.isSafeInteger(data.startedAt) &&
    data.startedAt > 0 &&
    data.startedAt <= Date.now() &&
    Number.isSafeInteger(data.seconds) &&
    data.seconds >= 2
  ) {
    return { completed: true, startedAt: data.startedAt, seconds: data.seconds, logFile };
  }
  const stoppedAt =
    Number.isSafeInteger(data?.stoppedAt) && data.stoppedAt >= data.startedAt && data.stoppedAt <= Date.now()
      ? data.stoppedAt
      : undefined;
  if (
    !data?.key ||
    !Number.isSafeInteger(data.startedAt) ||
    data.startedAt <= 0 ||
    data.startedAt > Date.now() ||
    !/^[a-f0-9]{64}$/.test(data.launchSignature)
  ) {
    await clear(logFile);
    return null;
  }
  const checkpointAt =
    Number.isSafeInteger(data.checkpointAt) &&
    data.checkpointAt >= data.startedAt &&
    data.checkpointAt <= Date.now()
      ? data.checkpointAt
      : undefined;
  if ((await identity(data.pid, proc)) !== data.key) {
    const seconds = Math.floor(((stoppedAt ?? checkpointAt) - data.startedAt) / 1000);
    if (seconds >= 2) return { completed: true, startedAt: data.startedAt, seconds, logFile };
    await clear(logFile);
    return null;
  }
  return {
    key: data.key,
    checkpointAt,
    stoppedAt,
    modId: data.modId,
    pid: data.pid,
    startedAt: data.startedAt,
    launchSignature: data.launchSignature,
    logFile,
    protonLog: data.proton ? logFile : undefined,
    exitCode: null,
    exitSignal: null,
  };
}
module.exports = { persist, recover, clear, identity, markCompleted };
