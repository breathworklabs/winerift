import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyLaunchProfile,
  createLaunchProfile,
  saveProfileToList,
  validateLaunchProfile,
  validateLaunchSettings,
} from './profileTemplates.ts';
const game = {
  id: 'rayman',
  name: 'Rayman Legends Retold',
  launchScript: '/home/user/.local/bin/rayman',
  wineBinary: '/home/user/proton',
  winePrefix: '/home/user/prefix',
  workingDir: '/home/user/game',
  args: ['-dx11'],
  firejail: { enabled: true, privateDir: '/games/rayman', network: false },
};
test('creates named profile from Wine and Firejail settings', () => {
  const profile = createLaunchProfile('Rayman base', game, new Date('2026-01-01T00:00:00.000Z'));
  assert.equal(profile.name, 'Rayman base');
  assert.deepEqual(profile.settings.firejail, game.firejail);
  assert.equal(profile.sourceGameName, game.name);
});
test('applying profile keeps the legacy launch script intact', () => {
  const profile = createLaunchProfile('Rayman base', game);
  const applied = applyLaunchProfile({ ...game, wineBinary: 'wine' }, profile);
  assert.equal(applied.launchScript, game.launchScript);
  assert.equal(applied.wineBinary, game.wineBinary);
  assert.deepEqual(applied.args, game.args);
});
test('profile names and settings are validated and duplicate names rejected', () => {
  const profile = createLaunchProfile('Current', game);
  assert.throws(() => createLaunchProfile('  ', game), /Nazwa profilu/);
  assert.throws(() => validateLaunchSettings({ args: ['bad\0arg'] }), /argumentów/);
  assert.throws(
    () => saveProfileToList([profile], { ...profile, id: 'profile-other', name: 'current' }),
    /już istnieje/
  );
  assert.deepEqual(validateLaunchProfile(profile), profile);
});
test('untrusted profile data rejects malformed firejail and ids', () => {
  const profile = createLaunchProfile('Okay', game);
  assert.throws(() => validateLaunchProfile({ ...profile, id: '../profile' }), /identyfikator/);
  assert.throws(
    () => validateLaunchProfile({ ...profile, settings: { firejail: { enabled: 'yes' } } }),
    /Firejail/
  );
});

import { suggestedProfiles, restoreLaunchSettings } from './profileTemplates.ts';

test('cross-game profiles never transplant EXE, working directory, prefix or private home', () => {
  const source = {
    ...game,
    launchScript: undefined,
    executable: '/one/game.exe',
    dependencies: ['dxvk' as const],
  };
  const target = {
    ...source,
    id: 'two',
    executable: '/two/game.exe',
    workingDir: '/two',
    winePrefix: '/two/prefix',
    firejail: { privateDir: '/two', enabled: true, network: true },
  };
  const updated = applyLaunchProfile(target, createLaunchProfile('Portable', source));
  assert.equal(updated.executable, target.executable);
  assert.equal(updated.workingDir, target.workingDir);
  assert.equal(updated.winePrefix, target.winePrefix);
  assert.equal(updated.firejail.privateDir, '/two');
  assert.equal(updated.firejail.network, false);
  assert.deepEqual(updated.dependencies, ['dxvk']);
});
test('proton profiles select only a Proton runtime and cannot switch a Wine prefix', () => {
  const source = {
    id: 'a',
    name: 'A',
    runtimeKind: 'proton' as const,
    protonPath: '/media/proton',
    dependencies: ['reshade' as const],
  };
  const profile = createLaunchProfile('Proton', source);
  assert.deepEqual(validateLaunchProfile(JSON.parse(JSON.stringify(profile))), profile);
  assert.throws(() => applyLaunchProfile(game, profile), /środowiska/);
  const result = applyLaunchProfile(
    { ...source, id: 'b', protonPath: '/media/other', protonCompatDataPath: '/b/pfx' },
    profile
  );
  assert.equal(result.protonPath, source.protonPath);
  assert.equal(result.protonCompatDataPath, '/b/pfx');
  assert.throws(() => validateLaunchSettings({ dependencies: ['shell'] }), /zależności/);
});
test('suggestions are offline, preserve arguments, and can be reverted without losing metadata', () => {
  const target = {
    ...game,
    launchScript: undefined,
    firejail: { ...game.firejail, network: true },
    favorite: true,
  };
  const profile = suggestedProfiles('wine').find((p) => p.settings.dependencies?.includes('reshade'))!;
  const changed = applyLaunchProfile(target, profile);
  assert.equal(changed.firejail.network, false);
  assert.deepEqual(changed.args, target.args);
  const restored = restoreLaunchSettings({ ...changed, profileBackup: target });
  assert.equal(restored.firejail.network, true);
  assert.equal(restored.favorite, true);
});

test('only explicitly confirmed local profiles carry a source-game test label', () => {
  const profile = createLaunchProfile('Local', game);
  assert.equal(profile.testedOnSource, undefined);
  const tested = validateLaunchProfile({ ...profile, testedOnSource: true });
  assert.equal(tested.sourceGameName, game.name);
  assert.equal(tested.testedOnSource, true);
  assert.throws(() => validateLaunchProfile({ ...profile, testedOnSource: 'true' }));
});
