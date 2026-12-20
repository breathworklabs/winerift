const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { recover, identity } = require('./active-session.cjs');

test('restart requires the same live group leader, boot ID and process start time', async (t) => {
  const root = await fs.mkdtemp('/tmp/wgm-session-');
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const log = path.join(root, 'fixture.log');
  await fs.mkdir(path.join(root, '42'));
  await fs.mkdir(path.join(root, 'sys/kernel/random'), { recursive: true });
  await fs.writeFile(path.join(root, 'sys/kernel/random/boot_id'), 'boot-a\n');
  const writeProc = (state = 'S', group = 42) =>
    fs.writeFile(
      path.join(root, '42/stat'),
      '42 (game ) demo) ' + state + ' 1 ' + group + ' ' + '0 '.repeat(16) + '321 0'
    );
  await writeProc();
  assert.equal(await identity(42, root), 'boot-a:321');
  const saved = {
    pid: 42,
    startedAt: Date.now() - 1500,
    key: 'boot-a:321',
    launchSignature: 'b'.repeat(64),
    proton: true,
  };
  const write = (patch) => fs.writeFile(log + '.active', JSON.stringify({ ...saved, ...patch }));
  await write();
  assert.equal((await recover(log, root)).protonLog, log);
  for (const patch of [
    { key: 'boot-b:321' },
    { key: 'boot-a:322' },
    { pid: 43 },
    { startedAt: Date.now() + 60000 },
  ]) {
    await write(patch);
    assert.equal(await recover(log, root), null);
    await assert.rejects(fs.stat(log + '.active'), { code: 'ENOENT' });
  }
  await writeProc('Z');
  assert.equal(await identity(42, root), null);
  await writeProc('S', 43);
  assert.equal(await identity(42, root), null);
});

test('timer stop survives restart and the frozen duration survives game exit', async (t) => {
  const root = await fs.mkdtemp('/tmp/wgm-frozen-');
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const log = root + '/demo.log';
  await fs.mkdir(root + '/42');
  await fs.mkdir(root + '/sys/kernel/random', { recursive: true });
  await fs.writeFile(root + '/sys/kernel/random/boot_id', 'boot');
  await fs.writeFile(root + '/42/stat', '42 (Game) S 1 42 ' + '0 '.repeat(16) + '654 0');
  const startedAt = Date.now() - 15000;
  const session = {
    pid: 42,
    startedAt,
    stoppedAt: startedAt + 6400,
    key: 'boot:654',
    launchSignature: 'a'.repeat(64),
    logFile: log,
  };
  await require('./active-session.cjs').persist(session);
  assert.equal((await recover(log, root)).stoppedAt, session.stoppedAt);
  await fs.rm(root + '/42/stat');
  assert.deepEqual(await recover(log, root), { completed: true, startedAt, seconds: 6, logFile: log });
});

test('offline exit restores only the last confirmed checkpoint, never wall time', async (t) => {
  const root = await fs.mkdtemp('/tmp/wgm-checkpoint-');
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const logFile = root + '/game',
    startedAt = Date.now() - 120000;
  await require('./active-session.cjs').persist({
    pid: 123,
    key: 'boot:1',
    launchSignature: 'a'.repeat(64),
    startedAt,
    checkpointAt: startedAt + 45000,
    logFile,
  });
  assert.deepEqual(await recover(logFile, root), { completed: true, startedAt, seconds: 45, logFile });
});
