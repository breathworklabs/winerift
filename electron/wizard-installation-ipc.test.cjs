const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

const mainPath = path.join(__dirname, 'main.cjs');
const modulePaths = [
  'wizard-runtime.cjs',
  'wizard-prefix.cjs',
  'wizard-installer.cjs',
  'installer-window.cjs',
].map((file) => path.join(__dirname, file));

async function loadMain(t, existingRoot) {
  const root = existingRoot || (await fs.mkdtemp(path.join(os.tmpdir(), 'wizard-ipc-')));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const userData = path.join(root, 'user-data');
  const home = path.join(root, 'home');
  const gameParent = path.join(root, 'games');
  await Promise.all([
    fs.mkdir(userData, { recursive: true }),
    fs.mkdir(home, { recursive: true }),
    fs.mkdir(gameParent, { recursive: true }),
  ]);
  const handlers = new Map();
  const listeners = new Map();
  const fakeElectron = {
    app: {
      setDesktopName() {},
      getPath(name) {
        return name === 'userData' ? userData : home;
      },
      whenReady() {
        return new Promise(() => {});
      },
    },
    BrowserWindow: class {
      static getFocusedWindow() {
        return null;
      }
    },
    ipcMain: {
      handle(name, handler) {
        handlers.set(name, handler);
      },
      on(name, handler) {
        listeners.set(name, handler);
      },
    },
    dialog: {
      async showOpenDialog() {
        return { canceled: true, filePaths: [] };
      },
    },
    shell: {
      async openPath() {
        return '';
      },
      async openExternal() {},
      async trashItem() {},
    },
    Menu: { setApplicationMenu() {} },
  };
  const fakeRuntime = {
    resolveInstallParent: require('./wizard-runtime.cjs').resolveInstallParent,
    defaultRoot: gameParent,
    async discoverRuntimes() {
      return [{ kind: 'wine', label: 'Fake Wine', path: '/fixture/wine' }];
    },
    async createGameDirectory(parent, leaf) {
      const gameDir = path.join(parent, leaf);
      await fs.mkdir(gameDir);
      return gameDir;
    },
  };
  const fakePrefix = {
    async initializeWinePrefix({ gameDir }) {
      const winePrefix = path.join(gameDir, 'prefix');
      await fs.mkdir(winePrefix);
      return { winePrefix, logFile: path.join(gameDir, '.wine-prefix-fixture.log') };
    },
  };
  const fakeInstaller = {
    async runWineInstaller({ gameDir }) {
      const executable = path.join(gameDir, 'game.exe');
      await fs.writeFile(executable, 'fixture');
      const logFile = path.join(gameDir, '.wine-installer-fixture.log');
      await fs.writeFile(logFile, 'fixture log');
      return { logFile };
    },
    async findExecutableCandidates(gameDir) {
      try {
        return (await fs.readdir(gameDir))
          .filter((name) => name.endsWith('.exe'))
          .map((name) => path.join(gameDir, name));
      } catch {
        return [];
      }
    },
  };
  const originals = modulePaths.map((file) => require.cache[file]);
  const originalLoad = Module._load;
  const windows = { prepareSetupWindow: async () => undefined };
  for (const [index, exports] of [fakeRuntime, fakePrefix, fakeInstaller, windows].entries()) {
    const file = modulePaths[index];
    require.cache[file] = { id: file, filename: file, loaded: true, exports };
  }
  delete require.cache[mainPath];
  Module._load = function (request, parent, isMain) {
    if (request === 'electron') return fakeElectron;
    return originalLoad.call(this, request, parent, isMain);
  };
  try {
    require(mainPath);
  } finally {
    Module._load = originalLoad;
  }
  t.after(() => {
    delete require.cache[mainPath];
    modulePaths.forEach((file, index) => {
      if (originals[index]) require.cache[file] = originals[index];
      else delete require.cache[file];
    });
  });
  const event = {
    sender: {
      isDestroyed() {
        return false;
      },
      send() {},
    },
  };
  return {
    root,
    userData,
    gameParent,
    handlers,
    event,
    home,
    dialog: fakeElectron.dialog,
    fakeInstaller,
    windows,
  };
}

async function prepareInstaller(app, name = 'Fixture Game') {
  const sourcePath = path.join(app.root, 'setup.exe');
  await fs.writeFile(sourcePath, 'installer fixture');
  return app.handlers.get('wizard:prepare-installer')(app.event, {
    mode: 'installer',
    name,
    network: false,
    runtimeKind: 'wine',
    runtimeId: '/fixture/wine',
    sourcePath,
    installDir: path.join(app.gameParent, name),
    winePrefix: path.join(app.gameParent, name, 'prefix'),
  });
}

test('only the initiating window can reveal or stop a live installer', async (t) => {
  const app = await loadMain(t);
  const show = app.handlers.get('wizard:show-installer');
  const stop = app.handlers.get('wizard:stop-installer');
  const foreign = { sender: {} };
  const messages = [];
  app.event.sender.send = (channel, status) => messages.push([channel, status]);
  let raised = 0;
  let closed = false;
  const started = Promise.withResolvers();
  const finish = Promise.withResolvers();
  app.windows.prepareSetupWindow = async ({ notify }) => ({
    onSpawn() {
      notify('ready');
      started.resolve();
    },
    show(...args) {
      assert.deepEqual(args, []);
      raised++;
      return true;
    },
    close() {
      closed = true;
    },
  });
  const run = app.fakeInstaller.runWineInstaller;
  app.fakeInstaller.runWineInstaller = async (options) => {
    options.onSpawn();
    await finish.promise;
    return run(options);
  };
  assert.equal(await show(app.event), false);
  const pending = prepareInstaller(app);
  try {
    await Promise.race([pending, started.promise]);
    assert.deepEqual(messages, [
      ['wizard:installer-stage', 'install'],
      ['wizard:installer-stage', { window: 'waiting' }],
      ['wizard:installer-stage', { window: 'ready' }],
    ]);
    assert.equal(await show(foreign), false);
    assert.equal(await stop(foreign), false);
    assert.equal(await show(app.event, '0xdeadbeef'), true);
    assert.equal(await stop(app.event), true);
    assert.equal(closed, true);
    assert.equal(await show(app.event), false);
  } finally {
    finish.resolve();
    await pending;
  }
  assert.equal(await show(app.event), false);
  assert.equal(await stop(app.event), false);
  assert.equal(raised, 1);
});

test('installer completion can be retried after a library write failure without duplicating a game', async (t) => {
  const app = await loadMain(t);
  const prepared = await prepareInstaller(app);
  const request = { contextId: prepared.contextId, executable: path.join(prepared.gameDir, 'game.exe') };
  const libraryFile = path.join(app.userData, 'library.json');
  await fs.writeFile(libraryFile, '{ broken library');

  await assert.rejects(app.handlers.get('wizard:finish-installer')(app.event, request), /bibliotek/i);
  const pending = await app.handlers.get('wizard:list-installations')();
  assert.equal(pending.length, 1);
  assert.equal(pending[0].contextId, prepared.contextId);
  assert.equal(pending[0].stage, 'ready');

  await fs.rm(libraryFile);
  const [first, retry] = await Promise.all([
    app.handlers.get('wizard:finish-installer')(app.event, request),
    app.handlers.get('wizard:finish-installer')(app.event, request),
  ]);
  assert.equal(first.gameId, retry.gameId);
  const library = JSON.parse(await fs.readFile(libraryFile, 'utf8'));
  assert.equal(library.games.filter((game) => game.installerContextId === prepared.contextId).length, 1);
});

test('a transient atomic library write failure leaves the session ready to retry', async (t) => {
  const app = await loadMain(t);
  const prepared = await prepareInstaller(app, 'Write Retry Fixture');
  const libraryFile = path.join(app.userData, 'library.json');
  await fs.writeFile(libraryFile, JSON.stringify({ version: 1, games: [] }));
  const originalRename = fs.rename;
  let failed = false;
  fs.rename = async (...args) => {
    if (!failed && args[1] === libraryFile) {
      failed = true;
      const error = new Error('simulated atomic write failure');
      error.code = 'EIO';
      throw error;
    }
    return originalRename(...args);
  };
  const request = { contextId: prepared.contextId, executable: path.join(prepared.gameDir, 'game.exe') };
  try {
    await assert.rejects(
      app.handlers.get('wizard:finish-installer')(app.event, request),
      /atomic write failure/
    );
  } finally {
    fs.rename = originalRename;
  }

  assert.deepEqual(JSON.parse(await fs.readFile(libraryFile, 'utf8')).games, []);
  const pending = await app.handlers.get('wizard:list-installations')();
  assert.equal(pending.length, 1);
  assert.equal(pending[0].stage, 'ready');
  const result = await app.handlers.get('wizard:finish-installer')(app.event, request);
  assert.ok(result.gameId);
  assert.equal(JSON.parse(await fs.readFile(libraryFile, 'utf8')).games.length, 1);
});

test('a session can resume after the app process restarts before EXE selection', async (t) => {
  const app = await loadMain(t);
  const prepared = await prepareInstaller(app, 'Restart Fixture');
  const registration = path.join(app.userData, 'wizard-installations.json');
  const data = JSON.parse(await fs.readFile(registration, 'utf8'));
  data.sessions[0].stage = 'running';
  data.sessions[0].logFile = path.join(prepared.gameDir, '.wine-prefix-fixture.log');
  await fs.writeFile(data.sessions[0].logFile, 'prefix log');
  await fs.writeFile(registration, JSON.stringify(data));
  // The IPC harness stubs app.whenReady(), so run the startup recovery explicitly.
  await require('./wizard-sessions.cjs').createWizardSessions(registration).recover();
  delete require.cache[mainPath];

  const reloaded = await loadMain(t, app.root);
  const pending = await reloaded.handlers.get('wizard:list-installations')();
  assert.equal(pending.length, 1);
  assert.equal(pending[0].gameDir, prepared.gameDir);
  assert.equal(pending[0].stage, 'interrupted');
  assert.equal(pending[0].logFile, path.join(prepared.gameDir, '.wine-installer-fixture.log'));
  const result = await reloaded.handlers.get('wizard:finish-installer')(reloaded.event, {
    contextId: prepared.contextId,
    executable: path.join(prepared.gameDir, 'game.exe'),
  });
  assert.ok(result.gameId);
  assert.equal(
    JSON.parse(await fs.readFile(path.join(reloaded.userData, 'library.json'), 'utf8')).games.length,
    1
  );
});

test('finishing refuses a missing prefix but works after the prefix is restored', async (t) => {
  const app = await loadMain(t);
  const prepared = await prepareInstaller(app, 'Prefix Fixture');
  const prefix = path.join(prepared.gameDir, 'prefix');
  await fs.rm(prefix, { recursive: true, force: true });

  await assert.rejects(
    app.handlers.get('wizard:finish-installer')(app.event, {
      contextId: prepared.contextId,
      executable: path.join(prepared.gameDir, 'game.exe'),
    }),
    /prefix|środowisko/i
  );
  const unavailable = await app.handlers.get('wizard:list-installations')();
  assert.equal(unavailable[0].stage, 'interrupted');
  assert.equal(unavailable[0].unavailable, true);

  await fs.mkdir(prefix, { recursive: true });
  const restored = await app.handlers.get('wizard:list-installations')();
  assert.equal(restored[0].stage, 'ready');
  assert.equal(restored[0].unavailable, undefined);
  const result = await app.handlers.get('wizard:finish-installer')(app.event, {
    contextId: prepared.contextId,
    executable: path.join(prepared.gameDir, 'game.exe'),
  });
  assert.ok(result.gameId);
  assert.equal(
    JSON.parse(await fs.readFile(path.join(app.userData, 'library.json'), 'utf8')).games.length,
    1
  );
});

test('parallel finish requests save one game and return the same game id', async (t) => {
  const app = await loadMain(t);
  const prepared = await prepareInstaller(app, 'Parallel Fixture');
  const request = { contextId: prepared.contextId, executable: path.join(prepared.gameDir, 'game.exe') };
  const results = await Promise.all(
    Array.from({ length: 4 }, () => app.handlers.get('wizard:finish-installer')(app.event, request))
  );
  assert.ok(results[0].gameId);
  assert.deepEqual(new Set(results.map((result) => result.gameId)), new Set([results[0].gameId]));
  const library = JSON.parse(await fs.readFile(path.join(app.userData, 'library.json'), 'utf8'));
  assert.equal(library.games.filter((game) => game.installerContextId === prepared.contextId).length, 1);
});

test('a registry cleanup failure after commit does not expose a saved game as pending', async (t) => {
  const app = await loadMain(t);
  const prepared = await prepareInstaller(app, 'Cleanup Fixture');
  const originalRename = fs.rename;
  let renameCount = 0;
  fs.rename = async (...args) => {
    if (String(args[1]).endsWith('wizard-installations.json') && ++renameCount === 2)
      throw new Error('simulated cleanup failure');
    return originalRename(...args);
  };
  let result;
  try {
    result = await app.handlers.get('wizard:finish-installer')(app.event, {
      contextId: prepared.contextId,
      executable: path.join(prepared.gameDir, 'game.exe'),
    });
  } finally {
    fs.rename = originalRename;
  }

  assert.ok(result.gameId);
  assert.equal(
    JSON.parse(await fs.readFile(path.join(app.userData, 'library.json'), 'utf8')).games.length,
    1
  );
  assert.deepEqual(await app.handlers.get('wizard:list-installations')(), []);
});

test('installer logs cannot point through a symlink outside the game directory', async (t) => {
  const app = await loadMain(t);
  const prepared = await prepareInstaller(app, 'Log Fixture');
  const outside = path.join(app.root, 'outside.log');
  const log = path.join(prepared.gameDir, '.wine-installer-fixture.log');
  await fs.writeFile(outside, 'outside fixture');
  await fs.rm(log);
  await fs.symlink(outside, log);

  await assert.rejects(
    app.handlers.get('wizard:open-install-log')(app.event, prepared.contextId),
    /log|sesji|installation/i
  );
});

test('discard removes only the pending session and works after its game directory is disconnected', async (t) => {
  const app = await loadMain(t);
  const prepared = await prepareInstaller(app, 'Disconnected Fixture');
  await fs.rm(prepared.gameDir, { recursive: true, force: true });

  const pending = await app.handlers.get('wizard:list-installations')();
  assert.equal(pending.length, 1);
  assert.equal(pending[0].stage, 'interrupted');
  assert.match(pending[0].error, /Katalog gry jest niedostępny/);
  assert.deepEqual(pending[0].executableCandidates, []);
  assert.deepEqual(await app.handlers.get('wizard:discard-installation')(app.event, prepared.contextId), {
    discarded: true,
  });
  assert.deepEqual(await app.handlers.get('wizard:list-installations')(), []);
});

test('home import requires a dedicated folder and confirmation, launches only the copy', async (t) => {
  const app = await loadMain(t);
  const folder = path.join(app.home, 'My game'),
    sourcePath = path.join(folder, 'bin', 'game.exe');
  const installDir = path.join(app.gameParent, 'Test Wine');
  await fs.mkdir(path.dirname(sourcePath), { recursive: true });
  await fs.writeFile(sourcePath, 'original');
  await fs.writeFile(path.join(folder, 'data.bin'), 'assets');
  await fs.writeFile(path.join(app.home, 'private.txt'), 'private');
  const request = {
    mode: 'existing',
    name: 'My game',
    sourcePath,
    installDir,
    runtimeId: '/fixture/wine',
    runtimeKind: 'wine',
    winePrefix: path.join(installDir, 'prefix'),
    network: false,
  };
  const prepare = () => app.handlers.get('wizard:prepare-existing')(app.event, request);
  await assert.rejects(prepare(), /Anulowano/);
  app.dialog.showOpenDialog = async () => ({ filePaths: [app.home] });
  await assert.rejects(prepare(), /osobny folder/);
  app.dialog.showOpenDialog = async () => ({ filePaths: [folder] });
  const link = path.join(folder, 'link');
  await fs.symlink(app.home, link);
  await assert.rejects(prepare(), /dowiązanie/);
  await fs.unlink(link);
  app.dialog.showMessageBox = async () => ({ response: 1 });
  await assert.rejects(prepare(), /Anulowano/);
  await assert.rejects(fs.stat(installDir), { code: 'ENOENT' });
  app.dialog.showMessageBox = async (options) => {
    assert.ok(options.detail.includes(folder));
    assert.ok(options.detail.includes(path.join(installDir, 'game')));
    return { response: 0 };
  };
  assert.equal((await prepare()).completed, true);
  const [game] = JSON.parse(await fs.readFile(path.join(app.userData, 'library.json'), 'utf8')).games;
  assert.equal(game.executable, path.join(installDir, 'game/bin/game.exe'));
  assert.equal(game.workingDir, path.dirname(game.executable));
  assert.equal(game.firejail.privateDir, installDir);
  assert.equal(game.firejail.network, false);
  assert.equal(await fs.readFile(path.join(installDir, 'game/data.bin'), 'utf8'), 'assets');
  await assert.rejects(fs.stat(path.join(installDir, 'game/private.txt')), { code: 'ENOENT' });
  await fs.writeFile(game.executable, 'changed');
  assert.equal(await fs.readFile(sourcePath, 'utf8'), 'original');
});

test('changing a home file after confirmation cannot import a symlink or register a partial game', async (t) => {
  const app = await loadMain(t);
  const folder = path.join(app.home, 'Game'),
    sourcePath = path.join(folder, 'game.exe');
  const installDir = path.join(app.gameParent, 'Game');
  await fs.mkdir(folder);
  await fs.writeFile(sourcePath, 'game');
  app.dialog.showOpenDialog = async () => ({ filePaths: [folder] });
  app.dialog.showMessageBox = async () => {
    await fs.rename(sourcePath, sourcePath + '.bak');
    await fs.symlink(sourcePath + '.bak', sourcePath);
    return { response: 0 };
  };
  await assert.rejects(
    app.handlers.get('wizard:prepare-existing')(app.event, {
      mode: 'existing',
      name: 'Game',
      sourcePath,
      installDir,
      runtimeId: '/fixture/wine',
      runtimeKind: 'wine',
      winePrefix: path.join(installDir, 'prefix'),
      network: false,
    }),
    /zmieniły/
  );
  await assert.rejects(fs.stat(installDir), { code: 'ENOENT' });
  await assert.rejects(fs.stat(path.join(app.userData, 'library.json')), { code: 'ENOENT' });
});

test('wizard records a supported version in the first library write', async (t) => {
  const app = await loadMain(t);
  const { contextId, gameDir } = await prepareInstaller(app);
  const executable = path.join(gameDir, 'Timberborn.exe');
  await fs.writeFile(executable, 'fixture');
  const info = path.join(gameDir, 'Timberborn_Data/StreamingAssets');
  await fs.mkdir(info, { recursive: true });
  await fs.writeFile(path.join(info, 'VersionNumbers.json'), '{"CurrentVersion":"1.0.12.3"}');
  await app.handlers.get('wizard:finish-installer')(app.event, { contextId, executable });
  const { games } = await app.handlers.get('library:get')();
  assert.equal(games[0].installedVersion, '1.0.12.3');
  assert.equal(games[0].versionSource, 'Timberborn VersionNumbers.json');
});
