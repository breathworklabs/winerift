const test = require('node:test');
const assert = require('node:assert/strict');
const { exposeSetup } = require('./installer-window.cjs');
const rows = ['0x01  1 90 setup.tmp.setup.tmp host Progress', '0x02  1 90 setup.tmp.setup.tmp host Setup'];
for (const focused of [true, false]) {
  test('exposes visible setup, wizard focused=' + focused, async () => {
    const actions = [];
    const command = async (tool, ...args) => {
      if (tool === 'xprop') return args[1] === '0x01' ? '_NET_WM_STATE_HIDDEN' : '_NET_WM_STATE_SKIP_TASKBAR';
      if (tool === 'xwininfo') return 'Map State: IsViewable';
      actions.push([tool, ...args]);
    };
    await exposeSetup(rows, new Set(), ['90'], () => focused, command);
    assert.deepEqual(actions, [
      ['wmctrl', '-ir', '0x02', '-b', 'remove,skip_taskbar'],
      ...(focused ? [['wmctrl', '-ia', '0x02']] : []),
    ]);
  });
}
test('ignores existing windows and unrelated processes', async () => {
  const unexpected = () => assert.fail();
  assert.equal(await exposeSetup(rows, new Set(['0x01', '0x02']), ['90'], unexpected, unexpected), false);
  assert.equal(await exposeSetup(rows, new Set(), ['91'], unexpected, unexpected), false);
});

test('late setup is exposed once after a transient desktop error, until exit', async () => {
  const child = { pid: 50, exitCode: null, signalCode: null };
  let ticks = 0,
    exposed = 0;
  await require('./installer-window.cjs').watchSetup(child, new Set(), () => false, {
    wait: async () => {
      if (++ticks === 65) child.exitCode = 0;
    },
    pids: async () => ['90'],
    command: async (tool, ...args) => {
      if (tool === 'wmctrl' && args[0] === '-lpx') return ticks > 60 ? rows[1] : '';
      if (ticks === 61) throw Error('window closed');
      if (tool === 'xprop') return '_NET_WM_STATE_SKIP_TASKBAR';
      if (tool === 'xwininfo') return 'IsViewable';
      exposed++;
    },
  });
  assert.equal(exposed, 1);
  assert.equal(ticks, 65);
});
