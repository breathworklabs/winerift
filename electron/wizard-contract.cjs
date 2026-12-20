const path = require('node:path');

function validateWizardRuntimePaths(request) {
  const { installDir, sourcePath, runtimeId } = request || {};
  if (
    ![installDir, sourcePath, runtimeId].every(
      (value) => typeof value === 'string' && path.isAbsolute(value) && !value.includes('\0')
    )
  )
    throw new Error('Ścieżki kreatora muszą być bezwzględne.');
  const runtimeKind = request.runtimeKind === 'proton' ? 'proton' : 'wine';
  const selectedPrefix = runtimeKind === 'proton' ? request.protonCompatDataPath : request.winePrefix;
  if (typeof selectedPrefix !== 'string' || !path.isAbsolute(selectedPrefix) || selectedPrefix.includes('\0'))
    throw new Error('Ścieżka prefixu/compatdata musi być bezwzględna.');
  const expected = path.join(path.resolve(installDir), runtimeKind === 'proton' ? 'proton-prefix' : 'prefix');
  if (path.resolve(selectedPrefix) !== expected)
    throw new Error(
      runtimeKind === 'proton'
        ? 'Compatdata Protona musi znajdować się w katalogu gry.'
        : 'Prefix musi znajdować się w katalogu gry.'
    );
  return runtimeKind;
}

module.exports = { validateWizardRuntimePaths };
