const test = require('node:test');
const assert = require('node:assert/strict');
const { overlaps, assertNoSharedTargets } = require('./safety.cjs');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { validateTrashTargets } = require('./safety.cjs');

test('overlap detects equal and nested paths but not sibling prefixes', () => {
  assert.equal(overlaps('/games/a', '/games/a'), true);
  assert.equal(overlaps('/games/a', '/games/a/prefix'), true);
  assert.equal(overlaps('/games/a', '/games/ab'), false);
});

test('blocks shared, ancestor and descendant paths belonging to another game', () => {
  const game = { id: 'one' };
  const others = [{ id: 'two', installDir: '/media/games/shared/game', winePrefix: '/home/user/prefix' }];
  for (const target of ['/media/games/shared/game', '/media/games/shared', '/media/games/shared/game/sub']) {
    assert.throws(() => assertNoSharedTargets(game, others, [target]), /współdzielone/);
  }
});

test('blocks overlapping install and prefix selected for the same game', () => {
  assert.throws(
    () => assertNoSharedTargets({ id: 'one' }, [], ['/games/one', '/games/one/prefix']),
    /nakładają/
  );
});

test('allows unrelated paths', () => {
  assert.doesNotThrow(() =>
    assertNoSharedTargets({ id: 'one' }, [{ id: 'two', installDir: '/games/two' }], ['/games/one'])
  );
});

test('validates existing independent directories and rejects shared or home targets', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'trash-validation-'));
  const home = path.join(root, 'home');
  const otherPrefix = path.join(root, 'other-prefix');
  const gameDir = path.join(root, 'games', 'one');
  const prefix = path.join(root, 'prefixes', 'one');
  try {
    await fs.mkdir(home, { recursive: true });
    await fs.mkdir(otherPrefix);
    await fs.mkdir(gameDir, { recursive: true });
    await fs.mkdir(path.join(gameDir, 'prefix'), { recursive: true });
    await fs.mkdir(path.join(gameDir, 'shared'), { recursive: true });
    await fs.mkdir(path.join(gameDir, 'child'), { recursive: true });
    await fs.mkdir(prefix, { recursive: true });
    const game = { id: 'one', installDir: gameDir, winePrefix: prefix };
    const base = { game, games: [game], home, userData: path.join(root, 'data') };
    assert.deepEqual(await validateTrashTargets({ ...base, installDir: true }), [gameDir]);
    await assert.rejects(
      validateTrashTargets({
        ...base,
        installDir: true,
        games: [game, { id: 'two', winePrefix: path.join(gameDir, 'shared') }],
      }),
      /współdzielone/
    );
    await assert.rejects(
      validateTrashTargets({
        ...base,
        installDir: true,
        games: [game, { id: 'two', installDir: path.join(gameDir, 'child') }],
      }),
      /współdzielone/
    );
    const homeChild = path.join(home, 'game');
    await fs.mkdir(homeChild);
    await assert.rejects(
      validateTrashTargets({ ...base, game: { ...game, installDir: homeChild }, installDir: true }),
      /katalogu domowego/
    );
    assert.deepEqual(
      await validateTrashTargets({
        ...base,
        game: { ...game, winePrefix: path.join(gameDir, 'prefix') },
        installDir: true,
        winePrefix: true,
      }),
      [gameDir]
    );
    await assert.rejects(
      validateTrashTargets({
        ...base,
        game: { ...game, winePrefix: path.join(gameDir, 'prefix') },
        installDir: true,
      }),
      /niezaznaczony/
    );
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('rejects symlink targets and symlinked parents into protected locations', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'trash-symlink-'));
  const home = path.join(root, 'home'),
    outside = path.join(root, 'outside'),
    link = path.join(root, 'link');
  try {
    await fs.mkdir(home);
    await fs.mkdir(outside);
    await fs.symlink(outside, link);
    const base = {
      game: { id: 'one', installDir: link },
      games: [],
      home,
      userData: path.join(root, 'data'),
    };
    await assert.rejects(validateTrashTargets({ ...base, installDir: true }), /bezpiecznym katalogiem/);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('detects another game path that aliases the target through a symlink', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'trash-alias-'));
  const actual = path.join(root, 'actual'),
    alias = path.join(root, 'alias');
  try {
    await fs.mkdir(actual);
    await fs.symlink(actual, alias);
    await assert.rejects(
      validateTrashTargets({
        game: { id: 'one', installDir: actual },
        games: [
          { id: 'one', installDir: actual },
          { id: 'two', winePrefix: alias },
        ],
        installDir: true,
        home: path.join(root, 'home'),
        userData: path.join(root, 'data'),
      }),
      /współdzielone/
    );
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('Proton removal respects other games, private directories, sessions and unknown paths', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'trash-proton-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const installDir = path.join(root, 'game'),
    prefix = path.join(installDir, 'proton-prefix');
  await fs.mkdir(prefix, { recursive: true });
  const game = { id: 'one', runtimeKind: 'proton', installDir, protonCompatDataPath: prefix };
  const base = {
    game,
    games: [game],
    home: path.join(root, 'home'),
    userData: path.join(root, 'data'),
    winePrefix: true,
  };
  assert.deepEqual(await validateTrashTargets(base), [prefix]);
  assert.deepEqual(await validateTrashTargets({ ...base, installDir: true }), [installDir]);
  await assert.rejects(
    validateTrashTargets({ ...base, installDir: true, winePrefix: false }),
    /niezaznaczony/
  );
  for (const other of [
    { protonCompatDataPath: prefix },
    { firejail: { privateDir: installDir } },
    { winePrefix: root, executable: path.join(prefix, 'other.exe') },
    { installDir: prefix },
  ]) {
    await assert.rejects(
      validateTrashTargets({ ...base, games: [game, { id: 'two', ...other }] }),
      /współdzielone/
    );
  }
  const unknown = { id: 'two', launchScript: '/unknown' };
  await assert.rejects(
    validateTrashTargets({
      ...base,
      games: [game, unknown, { id: 'three', name: 'Legacy Game', executable: '/unknown.exe' }],
    }),
    /Katalog instalacji.*\ntwo · Legacy Game$/
  );
  assert.deepEqual(await validateTrashTargets({ ...base, games: [game, unknown], winePrefix: false }), []);
  await assert.rejects(
    validateTrashTargets({ ...base, userData: path.join(prefix, 'data') }),
    /danych aplikacji/
  );
});
