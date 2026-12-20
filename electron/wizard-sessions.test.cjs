const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createWizardSessions } = require('./wizard-sessions.cjs');

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wizard-sessions-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return { root, file: path.join(root, 'user-data', 'wizard-installations.json') };
}

function session(contextId, overrides = {}) {
  return {
    contextId,
    name: 'Fixture Game',
    gameDir: '/games/Fixture Game',
    stage: 'ready',
    runtimeKind: 'wine',
    winePrefix: '/games/Fixture Game/prefix',
    wineBinary: '/opt/wine/bin/wine',
    firejailPath: '/usr/bin/firejail',
    network: false,
    logFile: '/games/Fixture Game/install.log',
    executableCandidates: ['/games/Fixture Game/game.exe'],
    ...overrides,
  };
}

test('installer session survives reopening the persistent store with its runtime and prefix', async (t) => {
  const { file } = await fixture(t);
  const firstProcess = createWizardSessions(file);
  const saved = session('install-1');
  await firstProcess.put(saved);

  const restartedProcess = createWizardSessions(file);
  assert.deepEqual(await restartedProcess.get('install-1'), saved);
  assert.deepEqual(await restartedProcess.list(), [saved]);
});

test('a session known to be running at shutdown is recovered as interrupted and never rerun automatically', async (t) => {
  const { file } = await fixture(t);
  await createWizardSessions(file).put(session('install-running', { stage: 'running' }));

  const recovered = await createWizardSessions(file).recover();
  assert.equal(recovered.length, 1);
  assert.equal(recovered[0].stage, 'interrupted');
  assert.match(recovered[0].error, /Sprawdź log/);
  assert.deepEqual(await createWizardSessions(file).list(), recovered);
});

test('put replaces by context ID and concurrent writes remain serialized', async (t) => {
  const { file } = await fixture(t);
  const sessions = createWizardSessions(file);
  await Promise.all([
    sessions.put(session('same', { stage: 'ready' })),
    sessions.put(session('same', { stage: 'interrupted', error: 'fixture failure' })),
    sessions.put(session('other')),
  ]);

  const items = await sessions.list();
  assert.equal(items.filter((item) => item.contextId === 'same').length, 1);
  assert.equal(items.find((item) => item.contextId === 'same').stage, 'interrupted');
  assert.equal(items.length, 2);
});

test('removing an installation session leaves its game directory untouched', async (t) => {
  const { root, file } = await fixture(t);
  const gameDir = path.join(root, 'game');
  await fs.mkdir(gameDir);
  await fs.writeFile(path.join(gameDir, 'user-data.txt'), 'preserve');
  const sessions = createWizardSessions(file);
  await sessions.put(session('discard-me', { gameDir }));
  await sessions.remove('discard-me');

  assert.deepEqual(await sessions.list(), []);
  assert.equal(await fs.readFile(path.join(gameDir, 'user-data.txt'), 'utf8'), 'preserve');
});

test('corrupt session registry fails closed and remains available for diagnosis', async (t) => {
  const { file } = await fixture(t);
  await fs.mkdir(path.dirname(file), { recursive: true });
  const original = '{ malformed registry';
  await fs.writeFile(file, original);

  await assert.rejects(createWizardSessions(file).list(), /Nie można odczytać rejestru instalacji/);
  assert.equal(await fs.readFile(file, 'utf8'), original);
});
