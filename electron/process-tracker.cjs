const fs = require('node:fs/promises');
const path = require('node:path');

function parseProcStat(stat) {
  const close = stat.lastIndexOf(')');
  if (close < 0) return null;
  const fields = stat
    .slice(close + 1)
    .trim()
    .split(/\s+/);
  if (fields.length < 3) return null;
  const state = fields[0];
  const pgrp = Number(fields[2]);
  if (!Number.isSafeInteger(pgrp) || pgrp <= 0) return null;
  return { state, pgrp };
}

function isTrackingReliable({ trackingReliable, exitCode = 0, exitSignal = null, sawDescendant = false }) {
  const failedWrapper = (exitCode !== null && exitCode !== 0) || Boolean(exitSignal);
  return Boolean(trackingReliable && !(failedWrapper && !sawDescendant));
}

async function listProcessGroup(pgid, procRoot = '/proc') {
  const entries = await fs.readdir(procRoot, { withFileTypes: true });
  const matching = [];
  const processes = entries.filter((entry) => entry.isDirectory() && /^\d+$/.test(entry.name));
  // Bound concurrent file reads to avoid transient resource exhaustion on busy systems.
  for (let offset = 0; offset < processes.length; offset += 32) {
    await Promise.all(
      processes.slice(offset, offset + 32).map(async (entry) => {
        try {
          const stat = parseProcStat(await fs.readFile(path.join(procRoot, entry.name, 'stat'), 'utf8'));
          if (stat && stat.pgrp === pgid && stat.state !== 'Z' && stat.state !== 'X')
            matching.push(Number(entry.name));
        } catch (error) {
          if (!['ENOENT', 'ESRCH', 'ENOTDIR'].includes(error?.code)) throw error;
        }
      })
    );
  }
  return matching;
}

function watchProcessGroup({
  pgid,
  list = listProcessGroup,
  intervalMs = 1000,
  graceMs = 5000,
  maxScanFailures = 3,
  onUncertain,
  onAlive,
  now = Date.now,
  onEnd,
}) {
  let stopped = false;
  let sawMember = false;
  let sawDescendant = false;
  let lastMemberAt = null;
  let emptySince = null;
  let scanFailures = 0;
  let timer;
  const stop = () => {
    stopped = true;
    clearTimeout(timer);
  };
  async function poll() {
    if (stopped) return;
    let members;
    try {
      members = await list(pgid);
      scanFailures = 0;
    } catch (error) {
      if (stopped) return;
      // A single transient /proc failure must not end a live game session.
      if (++scanFailures < maxScanFailures) {
        timer = setTimeout(poll, intervalMs);
        return;
      }
      if (onUncertain) {
        if (scanFailures === maxScanFailures) onUncertain(error);
        emptySince = null;
        timer = setTimeout(poll, Math.min(intervalMs * 5, 5000));
        return;
      }
      stop();
      try {
        await onEnd?.({ reason: 'process-check-failed', error, trackingReliable: false });
      } catch (callbackError) {
        console.error('Process tracker completion failed:', callbackError);
      }
      return;
    }
    if (stopped) return;
    let result;
    if (members.length) {
      sawMember = true;
      if (members.some((pid) => pid !== pgid)) sawDescendant = true;
      lastMemberAt = now();
      onAlive?.(lastMemberAt);
      emptySince = null;
    } else if (sawMember) {
      emptySince ??= now();
      if (now() - emptySince >= graceMs)
        result = {
          reason: 'process-group-exited',
          endedAt: lastMemberAt,
          trackingReliable: true,
          sawDescendant,
        };
    } else {
      emptySince ??= now();
      if (now() - emptySince >= graceMs) result = { reason: 'no-game-process', trackingReliable: false };
    }
    if (result) {
      stop();
      // A callback failure is not a failure to inspect /proc.
      try {
        await onEnd?.(result);
      } catch (error) {
        console.error('Process tracker completion failed:', error);
      }
      return;
    }
    timer = setTimeout(poll, intervalMs);
  }
  timer = setTimeout(poll, 0);
  return stop;
}

module.exports = { parseProcStat, listProcessGroup, isTrackingReliable, watchProcessGroup };
