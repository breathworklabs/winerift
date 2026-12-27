const test = require('node:test');
const assert = require('node:assert/strict');
const { prepareSetupWindow, setupPids } = require('./installer-window.cjs');

const tick = () => new Promise((resolve) => setImmediate(resolve));
const skip = '_NET_WM_STATE_SKIP_TASKBAR';
const hidden = '_NET_WM_STATE_HIDDEN';
const main = '0x0000000b 0 125 -30 210 497 360 setup.tmp.setup.tmp host Setup';
const owner = '0x00000003 0 125 800 500 1 1 setup.tmp.setup.tmp host Setup';
const modal = '0x0000000d 0 125 410 220 382 150 setup.tmp.setup.tmp host Exit setup';
const mainId = '0x0000000b';
const ownerId = '0x00000003';
const modalId = '0x0000000d';

async function fixture(t, overrides = {}) {
  const child = { pid: 12001, exitCode: null, signalCode: null };
  const state = {
    rows: [main],
    focused: true,
    props: { [mainId]: skip },
    current: '0x4',
    stack: '0x4, 0x3, 0xb, 0xd',
    actions: [],
    events: [],
    ...overrides,
  };
  let resume;
  const controller = await prepareSetupWindow({
    display: ':test',
    sourcePath: '/games/Install Game.exe',
    focused: () => state.focused,
    notify: (status) => state.events.push(status),
    wait: () =>
      new Promise((resolve) => {
        resume = resolve;
      }),
    pids: async (pid, names) => {
      state.pid = pid;
      state.names = names;
      return new Set(['125:setup.tmp', '126:install game.exe', '346:quicksfv.exe']);
    },
    command: async (tool, ...args) => {
      if (tool === 'xwininfo') return args[1] === state.unmapped ? 'IsUnMapped' : 'IsViewable';
      if (tool === 'xprop') {
        if (args[0] === '-root')
          return '_NET_ACTIVE_WINDOW: ' + state.current + '\n_NET_CLIENT_LIST_STACKING: ' + state.stack;
        if (args[1] === state.vanished) throw Error('BadWindow');
        return state.props[args[1]] || '';
      }
      if (tool === 'wmctrl' && args[0] === '-lp') return state.previous || '';
      if (tool === 'wmctrl' && args[0] === '-lpxG') {
        state.onList?.(child);
        return state.rows.join('\n');
      }
      state.actions.push([tool, ...args]);
      return '';
    },
  });
  t.after(() => controller.close());
  controller.onSpawn(child);
  await tick();
  state.controller = controller;
  state.child = child;
  state.next = async () => {
    resume();
    await tick();
  };
  return state;
}

for (const focused of [true, false]) {
  test('replaces the 1x1 taskbar owner with the real dialog, wizard focused=' + focused, async (t) => {
    const gui = await fixture(t, { rows: [owner, main], focused });
    assert.deepEqual(gui.events, ['ready']);
    assert.equal(gui.pid, gui.child.pid);
    assert.deepEqual(gui.names, [
      'setup.tmp',
      'setup.exe',
      'install game.exe',
      'install game.tmp',
      'quicksfv.exe',
    ]);
    assert.deepEqual(gui.actions, [
      ['wmctrl', '-ir', ownerId, '-b', 'add,skip_taskbar'],
      ['wmctrl', '-ir', mainId, '-b', 'remove,skip_taskbar'],
      ...(focused ? [['wmctrl', '-ia', mainId]] : []),
    ]);
    gui.actions = [];
    gui.props = { [ownerId]: skip };
    await gui.next();
    assert.deepEqual(gui.actions, []);
    assert.equal(await gui.controller.show(), true);
    assert.deepEqual(gui.actions, [['wmctrl', '-ia', mainId]]);
    assert.deepEqual(gui.events, ['ready']);
  });
}

test('a phantom taskbar activation restacks the dialog once even when X says it is active', async (t) => {
  const gui = await fixture(t, { rows: [owner, main], props: { [ownerId]: skip } });
  gui.actions = [];
  gui.focused = false;
  gui.current = '0xb';
  gui.stack = '0xb, 0x4, 0x3';
  await gui.next();
  await gui.next();
  assert.deepEqual(gui.actions, [['wmctrl', '-ia', mainId]]);
  gui.current = '0x4';
  gui.props[mainId] = skip;
  await gui.next();
  assert.deepEqual(gui.actions.slice(1), [['wmctrl', '-ir', mainId, '-b', 'remove,skip_taskbar']]);
});

test('a confirmation takes precedence over the wizard, hidden progress and unrelated windows', async (t) => {
  const gui = await fixture(t, {
    rows: [main, modal, owner, main.replace(mainId, '0x31')],
    props: {
      [modalId]: '_NET_WM_WINDOW_TYPE_DIALOG\nWM_TRANSIENT_FOR(WINDOW): window id # 0x0000000b',
      [ownerId]: skip,
      '0x31': hidden,
    },
    stack: '0xd, 0xb, 0x31, 0x4',
  });
  assert.deepEqual(gui.actions, [['wmctrl', '-ia', modalId]]);
  gui.actions = [];
  assert.equal(await gui.controller.show(), true);
  assert.deepEqual(gui.actions, [['wmctrl', '-ia', modalId]]);
  gui.rows = [main];
  assert.equal(await gui.controller.show(), true);
  assert.deepEqual(gui.actions.at(-1), ['wmctrl', '-ia', mainId]);
});

test('only a user action restores a minimized Inno dialog whose owner now stands alone', async (t) => {
  const gui = await fixture(t, { rows: [owner], props: { [ownerId]: hidden } });
  assert.equal(await gui.controller.show(), false);
  assert.deepEqual(gui.events, []);
  assert.deepEqual(gui.actions, []);
  gui.rows = [main, owner];
  gui.props = { [ownerId]: skip };
  await gui.next();
  gui.actions = [];
  gui.rows = [owner];
  gui.props[ownerId] = hidden + ', ' + skip;
  await gui.next();
  assert.deepEqual(gui.actions, [['wmctrl', '-ir', ownerId, '-b', 'remove,skip_taskbar']]);
  gui.props[ownerId] = hidden;
  assert.equal(await gui.controller.show(), true);
  assert.deepEqual(gui.actions.at(-1), ['wmctrl', '-ia', ownerId]);
  assert.deepEqual(gui.events, ['ready']);
  gui.rows = [];
  assert.equal(await gui.controller.show(), false);
  assert.deepEqual(gui.events, ['ready', 'waiting']);
});

test('ignores pre-existing XIDs, mismatched PID/class, splash and unmapped windows', async (t) => {
  const gui = await fixture(t, {
    rows: [
      main,
      main.replace(mainId, '0x31').replace('125', '126'),
      main.replace(mainId, '0x32').replace('setup.tmp.setup.tmp', 'wine.wine'),
      main.replace(mainId, '0x33'),
      main.replace(mainId, '0x34'),
      owner,
    ],
    props: { '0x33': '_NET_WM_WINDOW_TYPE_SPLASH' },
    previous: mainId + ' 0 125 host Setup',
    unmapped: '0x34',
  });
  assert.equal(await gui.controller.show(), false);
  assert.deepEqual(gui.events, []);
  assert.deepEqual(gui.actions, []);
});

test('supports arbitrary installer names and late windows after a transient desktop failure', async (t) => {
  const gui = await fixture(t, { rows: [] });
  for (let i = 0; i < 65; i++) await gui.next();
  gui.rows = [main.replace('setup.tmp.setup.tmp', 'Install Game.exe.Install Game.exe').replace('125', '126')];
  gui.vanished = mainId;
  await gui.next();
  assert.deepEqual(gui.events, []);
  gui.vanished = null;
  gui.props = {};
  await gui.next();
  assert.deepEqual(gui.events, ['ready']);
  assert.deepEqual(gui.actions, [['wmctrl', '-ia', mainId]]);
});

test('follows the checksum dialog while setup leaves only its taskbar owner', async (t) => {
  const gui = await fixture(t, { rows: [main, owner], props: { [ownerId]: skip } });
  gui.rows = [owner, '0x02000001 0 346 160 180 680 486 quicksfv.exe.quicksfv.exe host Finished'];
  gui.focused = false;
  gui.actions = [];
  await gui.next();
  assert.deepEqual(gui.events, ['ready']);
  assert.deepEqual(gui.actions, []);
  assert.equal(await gui.controller.show(), true);
  assert.deepEqual(gui.actions, [['wmctrl', '-ia', '0x02000001']]);
});

test('close and launcher exit during discovery cancel pending and subsequent actions', async (t) => {
  for (const stop of [
    (gui) => gui.controller.close(),
    (gui) => {
      gui.child.exitCode = 0;
    },
  ]) {
    const gui = await fixture(t, { rows: [] });
    gui.onList = () => stop(gui);
    gui.rows = [main];
    assert.equal(await gui.controller.show(), false);
    assert.equal(await gui.controller.show(), false);
    assert.deepEqual(gui.events, []);
    assert.deepEqual(gui.actions, []);
  }
});

test('does not require a desktop or X11 tools to run the installer', async () => {
  const options = {
    sourcePath: '/setup.exe',
    command: async () => {
      throw Error('ENOENT');
    },
  };
  assert.equal(await prepareSetupWindow({ ...options, display: '' }), undefined);
  assert.equal(await prepareSetupWindow({ ...options, display: ':test' }), undefined);
});

test('process matching uses the launcher tree, the exact command and the namespace PID', async () => {
  const status = await require('node:fs/promises').readFile('/proc/self/status', 'utf8');
  const name = status.match(/^Name:\s*(.+)$/m)[1].toLowerCase();
  const local = status
    .match(/^NSpid:\s*(.+)$/m)[1]
    .trim()
    .split(/\s+/)
    .at(-1);
  const owners = await setupPids(process.pid, [name, 'different.exe']);
  assert(owners.has(process.pid + ':' + name));
  assert(owners.has(local + ':' + name));
  assert(!owners.has(process.pid + ':different.exe'));
});
