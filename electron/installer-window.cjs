const fs = require('node:fs/promises');
const path = require('node:path');
const { promisify } = require('node:util');
const exec = promisify(require('node:child_process').execFile);

async function run(tool, ...args) {
  return (await exec('/usr/bin/' + tool, args, { timeout: 1200, env: { ...process.env, LC_ALL: 'C' } }))
    .stdout;
}

// Wine's _NET_WM_PID can be the PID inside Firejail. Match it to an installer
// process below this exact launcher, never to a window title or a renderer-supplied ID.
async function setupPids(parent, names) {
  const queue = [String(parent)];
  const seen = new Set();
  const owners = new Set();
  for (const pid of queue) {
    if (seen.has(pid)) continue;
    seen.add(pid);
    if (seen.size > 512) break;
    const [status, children] = await Promise.all([
      fs.readFile('/proc/' + pid + '/status', 'utf8').catch(() => ''),
      fs.readFile('/proc/' + pid + '/task/' + pid + '/children', 'utf8').catch(() => ''),
    ]);
    const comm = status.match(/^Name:\s*(.+)$/m)?.[1].toLowerCase();
    for (const name of names) {
      if (comm !== name.slice(0, 15)) continue;
      const local = status
        .match(/^NSpid:\s*(.+)$/m)?.[1]
        .trim()
        .split(/\s+/)
        .at(-1);
      owners.add(pid + ':' + name);
      if (local) owners.add(local + ':' + name);
    }
    queue.push(...children.trim().split(/\s+/).filter(Boolean));
  }
  return owners;
}

function windows(output, names, previous) {
  const result = [];
  for (const row of output.split('\n')) {
    // wmctrl -lpxG: XID, desktop, PID, X, Y, width, height, WM_CLASS, host, title.
    const match = row.match(/^(0x[\da-f]+)\s+-?\d+\s+(\d+)\s+-?\d+\s+-?\d+\s+(\d+)\s+(\d+)\s+(.+)$/i);
    if (!match || previous.has(match[1])) continue;
    const [, id, pid, width, height, rest] = match;
    const name = names.find((n) => rest.toLowerCase().startsWith(n + '.'));
    if (name) result.push({ id, pid, name, tiny: Number(width) <= 1 || Number(height) <= 1 });
  }
  return result;
}

const xid = (id) => Number.parseInt(id, 16);
async function inspect(win, command) {
  const props = await command(
    'xprop',
    '-id',
    win.id,
    '_NET_WM_STATE',
    '_NET_WM_WINDOW_TYPE',
    'WM_TRANSIENT_FOR'
  );
  if (/_NET_WM_WINDOW_TYPE_(?:SPLASH|TOOLTIP|MENU|DOCK)/.test(props)) return;
  const hidden = props.includes('_NET_WM_STATE_HIDDEN');
  // An explicitly minimized installer can still be restored on request.
  if (!win.tiny && !hidden && !(await command('xwininfo', '-id', win.id)).includes('IsViewable')) return;
  return {
    ...win,
    hidden,
    skipped: props.includes('_NET_WM_STATE_SKIP_TASKBAR'),
    dialog: props.includes('_NET_WM_WINDOW_TYPE_DIALOG'),
    parent: xid(props.match(/WM_TRANSIENT_FOR.*?(0x[\da-f]+)/i)?.[1]),
  };
}

async function prepareSetupWindow({
  sourcePath,
  focused,
  notify,
  command = run,
  pids = setupPids,
  display = process.env.DISPLAY,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}) {
  if (!display) return;
  // Inno can hand off to its .tmp process and then wait for a separate
  // checksum window. Both must still belong to this installer's process tree.
  const source = path.basename(sourcePath).toLowerCase();
  const names = [
    ...new Set(['setup.tmp', 'setup.exe', source, source.replace(/\.exe$/, '.tmp'), 'quicksfv.exe']),
  ];
  let previous;
  try {
    previous = new Set((await command('wmctrl', '-lp')).split('\n').map((row) => row.split(/\s+/)[0]));
    await command('xprop', '-root', '_NET_ACTIVE_WINDOW');
    await command('xwininfo', '-root');
  } catch {
    return;
  }

  let child,
    closed = false,
    ready = false,
    obstructed = false;
  const presented = new Set();
  const knownOwners = new Set();
  const ownerKey = (w) => w.pid + ':' + w.id;
  const active = () => !closed && !!child?.pid && child.exitCode === null && child.signalCode === null;

  async function scan(manual) {
    if (!active()) return false;
    const rows = windows(await command('wmctrl', '-lpxG'), names, previous);
    const owners = rows.length ? await pids(child.pid, names) : new Set();
    const owned = rows.filter((r) => owners.has(r.pid + ':' + r.name));
    const all = (await Promise.all(owned.map((w) => inspect(w, command).catch(() => undefined)))).filter(
      Boolean
    );
    if (!active()) return false;
    const candidates = all.filter((w) => !w.tiny);
    // Minimized Inno dialogs disappear from _NET_CLIENT_LIST entirely.
    // Only their previously seen, now iconic owner can restore them.
    const icon = all.find((w) => w.tiny && w.hidden && knownOwners.has(ownerKey(w)));
    const available = candidates.length > 0 || !!icon;
    if (ready !== available) {
      ready = available;
      notify(ready ? 'ready' : 'waiting');
    }
    if (!candidates.length) {
      obstructed = false;
      if (!icon) return false;
      if (icon.skipped) await command('wmctrl', '-ir', icon.id, '-b', 'remove,skip_taskbar');
      if (!manual || !active()) return false;
      await command('wmctrl', '-ia', icon.id);
      return true;
    }
    const root = await command('xprop', '-root', '_NET_ACTIVE_WINDOW', '_NET_CLIENT_LIST_STACKING');
    const current = xid(root.match(/_NET_ACTIVE_WINDOW.*?(0x[\da-f]+)/i)?.[1]);
    const stack = (root.split('_NET_CLIENT_LIST_STACKING')[1]?.match(/0x[\da-f]+/gi) || []).map(xid);
    const rank = (w) => stack.indexOf(xid(w.id));
    const modal = (w) => w.dialog || candidates.some((parent) => xid(parent.id) === w.parent);
    candidates.sort(
      (a, b) =>
        Number(a.hidden) - Number(b.hidden) || Number(modal(b)) - Number(modal(a)) || rank(b) - rank(a)
    );
    const target = candidates[0];
    const placeholders = all.filter((w) => w.tiny && w.pid === target.pid);
    // Inno Setup advertises a 1x1 owner in the taskbar. Activating that window
    // can focus the dialog without actually stacking it above WineRift.
    for (const owner of placeholders) {
      knownOwners.add(ownerKey(owner));
      if (!owner.skipped && active()) await command('wmctrl', '-ir', owner.id, '-b', 'add,skip_taskbar');
    }
    // Wine can reapply this flag on the same XID as the wizard changes pages.
    if (target.skipped && active()) await command('wmctrl', '-ir', target.id, '-b', 'remove,skip_taskbar');
    if (!active() || (target.hidden && !manual)) return false;

    const covered = placeholders.some(
      (w) =>
        xid(w.id) === current || (current === xid(target.id) && rank(target) >= 0 && rank(w) > rank(target))
    );
    const first = !presented.has(target.id);
    const installerFocused = all.some((w) => xid(w.id) === current);
    const raise = manual || (first && (focused() || installerFocused)) || (covered && !obstructed);
    if (raise) await command('wmctrl', '-ia', target.id);
    presented.add(target.id);
    obstructed = covered;
    return raise;
  }

  // Keep a button click and the automatic watcher from racing each other.
  let serial = Promise.resolve();
  function refresh(manual) {
    serial = serial.then(() => scan(manual)).catch(() => false);
    return serial;
  }
  async function watch() {
    for (let i = 0; active(); i++) {
      await refresh(false);
      await wait(i < 40 ? 250 : 1000);
    }
  }
  return {
    onSpawn(process) {
      child = process;
      void watch().catch(() => {});
    },
    show: () => refresh(true),
    close() {
      closed = true;
    },
  };
}

module.exports = { prepareSetupWindow, setupPids };
