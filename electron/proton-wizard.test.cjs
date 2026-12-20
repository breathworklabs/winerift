const test = require('node:test');
const assert = require('node:assert/strict');
const { buildProtonLaunchSpec, buildProtonSandboxArgs } = require('./proton-wizard.cjs');

const base = {
  protonPath: '/opt/GE-Proton/proton',
  compatDataPath: '/games/new-game/proton-prefix',
  steamClientPath: '/home/user/.local/share/Steam',
  executable: '/games/new-game/game/setup.exe',
};

test('builds standalone Proton run without implying Steam ownership', () => {
  const spec = buildProtonLaunchSpec({ ...base, args: ['/quiet'] });
  assert.equal(spec.command, base.protonPath);
  assert.deepEqual(spec.args, ['run', base.executable, '/quiet']);
  assert.deepEqual(spec.env, {
    STEAM_COMPAT_DATA_PATH: base.compatDataPath,
    STEAM_COMPAT_CLIENT_INSTALL_PATH: base.steamClientPath,
  });
});

test('adds Steam compatibility ids only when explicitly supplied', () => {
  const spec = buildProtonLaunchSpec({ ...base, appId: 12345 });
  assert.equal(spec.env.STEAM_COMPAT_APP_ID, '12345');
  assert.equal(spec.env.SteamAppId, '12345');
  assert.equal(spec.env.SteamGameId, '12345');
  assert.throws(() => buildProtonLaunchSpec({ ...base, appId: 0 }), /AppID/);
});

test('rejects relative paths and malformed arguments before creating a launch plan', () => {
  assert.throws(() => buildProtonLaunchSpec({ ...base, protonPath: 'proton' }), /bezwzględną/);
  assert.throws(() => buildProtonLaunchSpec({ ...base, args: ['ok', null] }), /Argumenty/);
});

test('preserves network isolation without masking sibling game files for external Proton', () => {
  const spec = buildProtonSandboxArgs({
    protonPath: base.protonPath,
    steamClientPath: base.steamClientPath,
    privateDir: '/media/games/new-game',
    home: '/home/user',
    network: false,
  });
  assert.deepEqual(spec, ['--noprofile', '--private=/media/games/new-game', '--net=none']);
});

test('rejects a Proton runtime hidden inside HOME', () => {
  assert.throws(
    () =>
      buildProtonSandboxArgs({
        protonPath: '/home/user/.steam/compatibilitytools.d/Proton/proton',
        steamClientPath: '/home/user/proton-client',
        privateDir: '/media/games/new-game',
        home: '/home/user',
        network: true,
      }),
    /ukrytym przez Firejail/
  );
});
