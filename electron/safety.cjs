const path = require('node:path');
const fs = require('node:fs/promises');

const protectedFields = [
  'installDir',
  'winePrefix',
  'protonCompatDataPath',
  'privateDir',
  'executable',
  'workingDir',
  'launchScript',
  'wineBinary',
  'protonPath',
  'backupPrivateDir',
];

function overlaps(a, b) {
  const left = path.resolve(a);
  const right = path.resolve(b);
  return left === right || left.startsWith(`${right}${path.sep}`) || right.startsWith(`${left}${path.sep}`);
}

function assertNoSharedTargets(game, games, targets) {
  for (const target of targets) {
    for (const other of games) {
      if (other.id === game.id) continue;
      for (const field of protectedFields) {
        if (typeof other[field] === 'string' && overlaps(target, other[field])) {
          throw new Error(
            `Odmowa usunięcia ścieżki współdzielonej lub zawierającej pliki innej gry: ${target}`
          );
        }
      }
    }
  }
  for (let i = 0; i < targets.length; i++) {
    for (let j = i + 1; j < targets.length; j++) {
      if (overlaps(targets[i], targets[j]))
        throw new Error('Katalog gry i prefix nakładają się. Usuń je osobno po poprawieniu konfiguracji.');
    }
  }
}

async function managedHomeTarget(game, canonical, home) {
  const priv = game.firejail?.privateDir;
  if (
    !game.wizardManaged ||
    game.launchScript ||
    !priv ||
    path.dirname(priv) !== path.join(home, 'Games', 'Wine') ||
    (await fs.realpath(priv)) !== priv
  )
    return false;
  const proton = game.runtimeKind === 'proton';
  const prefix = path.join(priv, proton ? 'proton-prefix' : 'prefix');
  if (
    (proton ? game.protonCompatDataPath : game.winePrefix) !== prefix ||
    !(
      canonical === prefix ||
      (canonical === priv && game.installDir === priv) ||
      (game.store && canonical === path.join(priv, 'Files') && game.installDir === canonical)
    )
  )
    return false;
  try {
    const file = path.join(prefix, '.wizard-prefix-state.json');
    if ((await fs.realpath(file)) !== file || !(await fs.lstat(file)).isFile()) return false;
    const data = JSON.parse(await fs.readFile(file, 'utf8'));
    return (
      data.version === 1 && data.status === 'ready' && typeof data.runtime === 'string' && !!data.runtime
    );
  } catch {
    return false;
  }
}
async function validateTrashTargets({ game, games, installDir = false, winePrefix = false, home, userData }) {
  if (typeof installDir !== 'boolean' || typeof winePrefix !== 'boolean')
    throw new Error('Nieprawidłowy wybór usuwania.');
  if (!installDir && !winePrefix) return [];
  const prefixField = game.runtimeKind === 'proton' ? 'protonCompatDataPath' : 'winePrefix';
  const rawTargets = [installDir && game.installDir, winePrefix && game[prefixField]].filter(Boolean);
  if (rawTargets.length !== Number(installDir) + Number(winePrefix))
    throw new Error('Gra nie ma skonfigurowanej wybranej ścieżki.');
  const canonicalTargets = [];
  const missing = games.filter(
    (other) =>
      other.id !== game.id &&
      (other.launchScript || other.executable) &&
      !other.installDir &&
      !other.winePrefix &&
      !other.protonCompatDataPath
  );
  if (missing.length) {
    const names = missing.map((other) => other.name || other.id).join(' · ');
    throw new Error(
      'Nie można sprawdzić, czy inne gry korzystają z tych plików. Uzupełnij pole „Katalog instalacji” w ustawieniach wymienionych gier.' +
        '\n' +
        names
    );
  }
  for (const raw of rawTargets) {
    if (typeof raw !== 'string' || !path.isAbsolute(raw) || raw.includes('\0'))
      throw new Error('Ścieżka do usunięcia musi być bezwzględna.');
    const lexical = path.resolve(raw);
    if (lexical === path.parse(lexical).root)
      throw new Error(`Odmowa usunięcia katalogu głównego: ${lexical}`);
    const stat = await fs.lstat(lexical).catch(() => null);
    if (!stat || !stat.isDirectory() || stat.isSymbolicLink())
      throw new Error(`Katalog nie istnieje lub nie jest bezpiecznym katalogiem: ${lexical}`);
    const canonical = await fs.realpath(lexical);
    if (
      canonical === path.parse(canonical).root ||
      (overlaps(canonical, home) && !(await managedHomeTarget(game, canonical, home)))
    )
      throw new Error(`Odmowa przeniesienia katalogu domowego lub jego zawartości do kosza: ${canonical}`);
    if (
      overlaps(canonical, userData) ||
      [...require('./wizard-runtime.cjs').protectedRoots].some((root) =>
        overlaps(canonical, path.join(root, '.runtimes'))
      )
    )
      throw new Error(`Odmowa usunięcia danych aplikacji: ${canonical}`);
    canonicalTargets.push(canonical);
  }
  for (const [field, selected] of [
    ['installDir', installDir],
    [prefixField, winePrefix],
  ]) {
    if (selected || typeof game[field] !== 'string') continue;
    let protectedPath;
    try {
      protectedPath = await fs.realpath(game[field]);
    } catch {
      throw new Error(`Nie można ustalić ścieżki ${field}; usuwanie plików zostało zablokowane.`);
    }
    if (
      canonicalTargets.some(
        (target) => protectedPath === target || protectedPath.startsWith(`${target}${path.sep}`)
      )
    ) {
      throw new Error(
        'Wybrany katalog zawiera drugi, niezaznaczony katalog tej gry. Popraw konfigurację przed usunięciem.'
      );
    }
  }
  const canonicalGames = [];
  for (const other of games) {
    if (other.id === game.id) continue;
    const mapped = { id: other.id };
    const refs = {
      ...other,
      privateDir: other.firejail?.privateDir,
      backupPrivateDir: other.profileBackup?.firejail?.privateDir,
    };
    for (const field of protectedFields) {
      if (typeof refs[field] !== 'string' || !refs[field]) continue;
      if (canonicalTargets.some((target) => overlaps(target, refs[field]))) {
        throw new Error(
          `Odmowa usunięcia ścieżki współdzielonej lub zawierającej pliki innej gry: ${other.name || other.id} (${refs[field]})`
        );
      }
      try {
        mapped[field] = await fs.realpath(refs[field]);
      } catch {
        throw new Error(
          `Nie można ustalić rzeczywistej ścieżki ${field} dla gry ${other.name || other.id}; usuwanie plików zostało zablokowane.`
        );
      }
    }
    canonicalGames.push(mapped);
  }
  // A wizard prefix normally lives inside the game. Trash the parent once,
  // only after every selected path and every unselected sibling was checked.
  const roots = [...new Set(canonicalTargets)].filter(
    (target) => !canonicalTargets.some((parent) => target.startsWith(parent + path.sep))
  );
  assertNoSharedTargets(game, canonicalGames, roots);
  return roots;
}

module.exports = { overlaps, assertNoSharedTargets, validateTrashTargets };
