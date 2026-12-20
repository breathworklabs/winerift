const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { spawnWithHandlers } = require('./launch-process.cjs');
test('missing executable emits a handled ENOENT instead of an unhandled child error', async () => {
  const missing = `/definitely-not-a-real-game-launcher-${process.pid}`;
  let receivedError;
  let exitCalled = false;
  const child = spawnWithHandlers(
    spawn,
    missing,
    [],
    { stdio: 'ignore' },
    {
      onError: (error) => {
        receivedError = error;
      },
      onExit: () => {
        exitCalled = true;
      },
    }
  );
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(receivedError?.code, 'ENOENT');
  assert.equal(exitCalled, false);
  assert.equal(child.pid, undefined);
});
