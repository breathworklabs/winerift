const test = require('node:test');
const assert = require('node:assert/strict');
const { validateWizardRuntimePaths } = require('./wizard-contract.cjs');

const common = {
  installDir: '/games/New Game',
  sourcePath: '/media/setup.exe',
  runtimeId: '/opt/proton',
  network: false,
};

test('validates Proton installer request without Wine prefix field', () => {
  assert.equal(
    validateWizardRuntimePaths({
      ...common,
      runtimeKind: 'proton',
      protonCompatDataPath: '/games/New Game/proton-prefix',
    }),
    'proton'
  );
});

test('validates Wine request with its legacy prefix field', () => {
  assert.equal(
    validateWizardRuntimePaths({ ...common, runtimeKind: 'wine', winePrefix: '/games/New Game/prefix' }),
    'wine'
  );
});

test('rejects a Proton compatdata path outside the game folder', () => {
  assert.throws(
    () =>
      validateWizardRuntimePaths({
        ...common,
        runtimeKind: 'proton',
        protonCompatDataPath: '/home/user/proton-prefix',
      }),
    /katalogu gry/
  );
});
