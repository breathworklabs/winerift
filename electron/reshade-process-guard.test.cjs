const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { classifyProcess, inspectWineActivity, assertNoWineActivity } = require('./reshade-process-guard.cjs');

function procStat(pid, ppid = 1, pgrp = pid, state = 'S', start = 100) {
  return `${pid} (test comm) ${state} ${ppid} ${pgrp} ${pgrp} 0 0 0 0 0 0 0 0 0 0 0 0 0 0 ${start} 0`;
}
async function makeProc(
  root,
  pid,
  { uid = process.getuid(), comm = 'sleep', cmd = ['sleep', '10'], ppid = 1, pgrp = pid, state = 'S' } = {}
) {
  const dir = path.join(root, String(pid));
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'stat'), procStat(pid, ppid, pgrp, state));
  await fs.writeFile(path.join(dir, 'status'), `Name:\t${comm}\nUid:\t${uid}\t${uid}\t${uid}\t${uid}\n`);
  await fs.writeFile(path.join(dir, 'comm'), `${comm}\n`);
  await fs.writeFile(path.join(dir, 'cmdline'), cmd.join('\0') + '\0');
}
async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'proc-reshade-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return root;
}

test('classifies Wine, Proton python launcher, Firejail, and Windows exe processes', () => {
  assert.equal(classifyProcess('wine64', 'wine64\0Z:\\game.exe\0'), 'wine');
  assert.equal(
    classifyProcess('python3', 'python3\0/home/user/Proton Experimental/proton\0runinprefix\0'),
    'proton'
  );
  assert.equal(classifyProcess('firejail', 'firejail\0--name=game\0'), 'firejail');
  assert.equal(classifyProcess('game.exe', 'Z:\\home\\user\\game.exe\0'), 'windows-executable');
  assert.equal(classifyProcess('python3', 'python3\0ordinary-tool.py\0'), null);
});
test('detects active game-like processes of the current uid and ignores other users', async (t) => {
  const root = await fixture(t);
  await makeProc(root, 20, { comm: 'python3', cmd: ['python3', '/home/user/GE-Proton/proton', 'run'] });
  await makeProc(root, 21, { uid: process.getuid() + 1, comm: 'wine64', cmd: ['wine64'] });
  const result = await inspectWineActivity({ procRoot: root });
  assert.equal(result.active, true);
  assert.equal(result.uncertain, false);
  assert.deepEqual(
    result.processes.map((p) => p.kind),
    ['proton']
  );
});
test('detects a running Windows exe even when process comm is unhelpful', async (t) => {
  const root = await fixture(t);
  await makeProc(root, 30, { comm: 'game.exe', cmd: ['Z:\\games\\game.exe'] });
  const result = await inspectWineActivity({ procRoot: root });
  assert.equal(result.active, true);
  assert.equal(result.processes[0].kind, 'windows-executable');
});
test('fails closed if a current-user process cannot be inspected', async (t) => {
  const root = await fixture(t);
  await makeProc(root, 40);
  const wrapped = Object.create(fs);
  wrapped.readdir = fs.readdir.bind(fs);
  wrapped.readFile = async (file) => {
    if (file.endsWith('/40/status')) {
      const error = new Error('denied');
      error.code = 'EACCES';
      throw error;
    }
    return fs.readFile(file);
  };
  const result = await inspectWineActivity({ procRoot: root, fileSystem: wrapped });
  assert.equal(result.active, true);
  assert.equal(result.uncertain, true);
  await assert.rejects(assertNoWineActivity({ procRoot: root, fileSystem: wrapped }), /zablokowane/);
});
test('ignores a process that disappears while scanning proc', async (t) => {
  const root = await fixture(t);
  await makeProc(root, 50);
  const wrapped = Object.create(fs);
  wrapped.readdir = fs.readdir.bind(fs);
  wrapped.readFile = async (file) => {
    if (file.endsWith('/50/stat')) {
      const error = new Error('gone');
      error.code = 'ENOENT';
      throw error;
    }
    return fs.readFile(file);
  };
  const result = await inspectWineActivity({ procRoot: root, fileSystem: wrapped });
  assert.equal(result.active, false);
  assert.equal(result.uncertain, false);
});

test('a joined Electron title ending in the project directory is not Firejail', async (t) => {
  const root = await fixture(t);
  const exe = '/opt/wine-game-manager/wine-game-manager';
  await makeProc(root, 60, { comm: 'wine-game-manag', cmd: [exe + ' /home/player/Projects/firejail'] });
  await fs.symlink(exe, path.join(root, '60', 'exe'));
  await assertNoWineActivity({ procRoot: root });
  await makeProc(root, 61, { comm: 'firejail', cmd: ['/usr/bin/firejail /home/player/Projects/firejail'] });
  await fs.symlink('/usr/bin/firejail', path.join(root, '61', 'exe'));
  await makeProc(root, 62, { comm: 'unknown', cmd: ['/with spaces/firejail'] });
  const result = await inspectWineActivity({ procRoot: root });
  assert.deepEqual(
    result.processes.map((p) => p.pid),
    [61, 62]
  );
});
