const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { catalogFacts } = require('./catalog-facts.cjs');
const { integrations } = require('./integrations.cjs');
const { inspectLaunchScript } = require('./script-profile.cjs');

const prefs = { metadata: false, news: false, images: false, hltb: false, cache: true };
const entry = (id, offline = false) => ({ id, offline });
async function fixture(t) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'wr-facts-'));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  const game = { id: 'local', executable: path.join(home, 'Play.exe') };
  const script = { id: 'script', launchScript: path.join(home, '.local/bin/game') };
  await fs.mkdir(path.dirname(script.launchScript), { recursive: true });
  await fs.writeFile(script.launchScript, 'wine ./Play.exe\n# private script content');
  await fs.writeFile(game.executable, 'fixture');
  const games = [game, script];
  const policy = integrations(home);
  policy.save(prefs);
  const calls = { library: 0, parse: 0, inspect: 0, mods: 0 };
  function reader(options = {}) {
    return catalogFacts({
      home,
      policy,
      readLibrary: async () => {
        calls.library++;
        return { games };
      },
      modStore: {
        read: async () => {
          calls.mods++;
          return { mods: [{ enabled: true }] };
        },
      },
      parse: (text) => {
        calls.parse++;
        return inspectLaunchScript(text);
      },
      inspect: async (exe) => {
        calls.inspect++;
        return (await import('../src/main/reshade.ts')).inspectReShade(exe);
      },
      ...options,
    });
  }
  return { home, game, script, games, policy, calls, reader, dir: path.join(home, 'metadata-cache') };
}

test('one library read per batch, persistent hints across restarts, opt-out and clearing', async (t) => {
  const { reader, calls, dir, home, policy } = await fixture(t);
  const all = [entry('local'), entry('script')];
  const rows = await reader()(all);
  assert.equal(rows[0].reshade, false);
  assert.equal(rows[1].runtime, 'wine');
  assert.deepEqual(calls, { library: 1, parse: 1, inspect: 1, mods: 0 });
  assert.deepEqual(await reader({ policy: integrations(home) })(all), rows);
  assert.deepEqual(calls, { library: 2, parse: 1, inspect: 1, mods: 0 });
  const files = await fs.readdir(dir);
  assert.equal(files.length, 2);
  for (const name of files) {
    assert.doesNotMatch(await fs.readFile(path.join(dir, name), 'utf8'), /private script content/);
  }
  await policy.clear();
  await reader()(all);
  assert.equal(calls.inspect, 2);
  assert.equal(calls.parse, 2);
  policy.save({ ...prefs, cache: false });
  await policy.clearLookups();
  await reader()(all);
  await reader()(all);
  assert.equal(calls.inspect, 4);
  assert.equal(calls.parse, 4);
  await assert.rejects(fs.access(dir), { code: 'ENOENT' });
});

test('launch script, ReShade config, both DLLs and the installation marker invalidate hints independently', async (t) => {
  const { reader, home, script, calls } = await fixture(t);
  const read = reader();
  const sample = async (runtime, reshade) => {
    const [g, s] = await read([entry('local'), entry('script')]);
    assert.equal(s.runtime, runtime);
    assert.equal(g.reshade, reshade);
  };
  await sample('wine', false);
  await fs.writeFile(script.launchScript, 'exec "/path/proton" run "App.exe"');
  await sample('proton', false);
  assert.equal(calls.inspect, 1);
  await fs.writeFile(path.join(home, 'dxgi.dll'), 'fixture');
  await sample('proton', false);
  await fs.writeFile(path.join(home, 'ReShade.ini'), '[ReShade]');
  await sample('proton', true);
  const backup = path.join(home, '.steam-reshade-backup');
  await fs.mkdir(backup);
  await fs.writeFile(path.join(backup, 'installed'), 'firejail-game-manager-d3d9\n');
  await sample('proton', false);
  await fs.writeFile(path.join(home, 'd3d9.dll'), 'fixture');
  await sample('proton', true);
  await fs.rm(path.join(home, 'd3d9.dll'));
  await sample('proton', false);
  assert.equal(calls.parse, 2);
  assert.equal(calls.inspect, 6);
});

test('a changed binary or a new Unreal shipping executable resolves the correct game directory', async (t) => {
  const { home, reader, game, calls } = await fixture(t);
  const read = reader();
  const get = async () => (await read([entry('local')]))[0].reshade;
  assert.equal(await get(), false);
  await fs.writeFile(game.executable, 'new fixture');
  assert.equal(await get(), false);
  assert.equal(calls.inspect, 2);
  const dir = path.join(home, 'Play/Binaries/Win64');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'Play-Win64-Shipping.exe'), 'fixture');
  await fs.writeFile(path.join(dir, 'dxgi.dll'), 'fixture');
  await fs.writeFile(path.join(dir, 'ReShade.ini'), 'ReShade');
  assert.equal(await get(), true);
  assert.equal(calls.inspect, 3);
});

test('offline games skip volume probes, mod filters use the manifest, and failed checks remain unknown', async (t) => {
  const { reader, game, calls, script, home } = await fixture(t);
  game.wizardManaged = true;
  game.firejail = { enabled: true };
  const read = reader();
  assert.equal((await read([entry('local', true)]))[0].reshade, undefined);
  assert.equal(calls.inspect + calls.mods, 0);
  assert.equal((await read([entry('local')]))[0].mods, true);
  assert.equal(calls.mods, 1);
  await fs.unlink(game.executable);
  await fs.unlink(script.launchScript);
  await fs.writeFile(path.join(home, 'outside'), 'wine ./Play.exe');
  await fs.symlink(path.join(home, 'outside'), script.launchScript);
  const [missing, unsafe, unknown] = await read([entry('local'), entry('script'), entry('unlisted')]);
  assert.equal(missing.reshade, undefined);
  assert.equal(missing.incomplete, true);
  assert.equal(unsafe.incomplete, true);
  assert.equal(calls.parse, 0);
  assert.equal(unknown.incomplete, true);
  for (const input of [
    null,
    [null],
    [entry('x'), entry('x')],
    Array.from({ length: 33 }, (_, i) => entry(String(i))),
  ])
    await assert.rejects(read(input), /Invalid catalog/);
});

test('clearing during an inspection keeps a late result off disk', async (t) => {
  const { reader, policy, dir } = await fixture(t);
  const read = reader({
    inspect: async () => {
      await policy.clear();
      return { installed: true };
    },
  });
  assert.equal((await read([entry('local')]))[0].reshade, true);
  await assert.rejects(fs.access(dir), { code: 'ENOENT' });
});
