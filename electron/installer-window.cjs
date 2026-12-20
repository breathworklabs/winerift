const fs = require('node:fs/promises');
const { promisify } = require('node:util');
const exec = promisify(require('node:child_process').execFile);
async function run(tool, ...args) {
  return (await exec('/usr/bin/' + tool, args, { timeout: 1000 })).stdout;
}

// Wine reports the PID inside Firejail, not the host PID.
async function setupPids(parent) {
  const children = async (pid) =>
    (await fs.readFile('/proc/' + pid + '/task/' + pid + '/children', 'utf8'))
      .trim()
      .split(/\s+/)
      .filter(Boolean);
  const queue = [String(parent)],
    seen = new Set(),
    result = [];
  for (const pid of queue) {
    if (seen.has(pid)) continue;
    seen.add(pid);
    if (seen.size > 512) break;
    const status = await fs.readFile('/proc/' + pid + '/status', 'utf8').catch(() => '');
    if (/^Name:\s*setup\.tmp$/im.test(status)) {
      const local = status.match(/^NSpid:.*\s(\d+)$/m)?.[1];
      if (local) result.push(local);
    }
    queue.push(...(await children(pid).catch(() => [])));
  }
  return result;
}

async function exposeSetup(rows, previous, pids, focused, command = run) {
  for (const row of rows) {
    const [id, , pid, cls] = row.split(/\s+/);
    if (!/^0x[\da-f]+$/i.test(id) || previous.has(id) || !/^setup\.tmp\./i.test(cls) || !pids.includes(pid))
      continue;
    const state = await command('xprop', '-id', id, '_NET_WM_STATE');
    if (!state.includes('_NET_WM_STATE_SKIP_TASKBAR') || state.includes('_NET_WM_STATE_HIDDEN')) continue;
    if (!(await command('xwininfo', '-id', id)).includes('IsViewable')) continue;
    await command('wmctrl', '-ir', id, '-b', 'remove,skip_taskbar');
    previous.add(id);
    if (focused()) await command('wmctrl', '-ia', id);
    return true;
  }
  return false;
}

async function watchSetup(
  child,
  previous,
  focused,
  { command = run, pids = setupPids, wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) } = {}
) {
  const active = () => child.exitCode === null && child.signalCode === null;
  if (!child.pid) return;
  for (let i = 0; active(); i++) {
    await wait(i < 60 ? 500 : 2500);
    if (!active()) return;
    try {
      const rows = (await command('wmctrl', '-lpx')).split('\n');
      if (!rows.some((row) => / setup\.tmp\./i.test(row) && !previous.has(row.split(' ')[0]))) continue;
      const candidates = await pids(child.pid);
      if (active()) await exposeSetup(rows, previous, candidates, focused, command);
    } catch (error) {
      // A dialog can vanish between listing it and reading its properties.
      if (error.code === 'ENOENT') return;
    }
  }
}

async function prepareSetupWindow(focused) {
  if (!process.env.DISPLAY || !focused) return;
  try {
    const output = await run('wmctrl', '-lpx');
    const previous = new Set(output.split('\n').map((row) => row.split(' ')[0]));
    return (child) => {
      void watchSetup(child, previous, focused).catch(() => {});
    };
  } catch {
    return undefined;
  }
}
module.exports = { prepareSetupWindow, exposeSetup, setupPids, watchSetup };
