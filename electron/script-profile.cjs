const path = require('node:path');

function quotedLiteral(value) {
  const match = value.match(/^(['"])([^\n]*?)\1$/);
  if (!match || /[$`]/.test(match[2])) return undefined;
  return match[2];
}

/** Parse a narrow set of literal shell hints. This function never evaluates shell code. */
function inspectLaunchScript(script) {
  if (typeof script !== 'string' || script.length > 256_000)
    throw new Error('Nieprawidłowy skrypt uruchamiania.');
  const gameHomeLine = script.match(/^\s*game_home=(.+?)\s*$/m)?.[1];
  const gameHome = gameHomeLine ? quotedLiteral(gameHomeLine) : undefined;
  const name = script.match(/(?:^|\s)--name=([^\s'"\\]+)/m)?.[1];
  const log =
    gameHome && path.isAbsolute(gameHome) && />\s*["']?\$game_home\/game\.log/.test(script)
      ? path.join(gameHome, 'game.log')
      : undefined;
  const blacklist = [...script.matchAll(/(?:^|\s)--blacklist=([^\s'"\\]+)/g)].map((match) => match[1]);
  const network = /(?:^|\s)--net=none(?:\s|\\|$)/m.test(script) ? 'none' : 'enabled-or-unspecified';

  const executableHints = [];
  for (const match of script.matchAll(
    /(?:exec\s+|wine\s+|runinprefix\s+)(?:"\$PWD\/([^"\n]+\.exe)"|"\$HOME\/([^"\n]+\.exe)"|"([^"\n]+\.exe)"|\.?\/([^\s"'`]+\.exe))/gi
  )) {
    const candidate = match.slice(1).find(Boolean);
    if (candidate && !candidate.includes('..') && !candidate.includes('$')) executableHints.push(candidate);
  }
  const cdLine = script.match(/^\s*cd\s+(.+?)\s*$/m)?.[1];
  const workingDirectoryHint = cdLine ? quotedLiteral(cdLine) : undefined;
  const uniqueExecutables = [...new Set(executableHints)];
  // Infer one host path only for the exact Firejail layout where --private maps
  // game_home to $HOME and the script enters $HOME/game before running $PWD/EXE.
  // This is a hint, not proof; the consumer must still validate it via inspect.
  const pwdExecutables = [...script.matchAll(/\bruninprefix\s+"\$PWD\/([^"/\\]+\.exe)"/gi)].map(
    (match) => match[1]
  );
  const hasPrivateGameHome = /(?:^|\s)--private="\$game_home"(?:\s|\\|$)/m.test(script);
  const gameCdDirs = [...script.matchAll(/^\s*cd\s+"\$HOME\/game(?:\/([^"`$\n]+))?"\s*$/gm)].map(
    (match) => match[1] || ''
  );
  const wineExecutables = [
    ...script.matchAll(
      /^\s*wine\s+\.\/([^/\\\s"'`]+\.exe)(?:\s+(?:[A-Za-z0-9_./:=,+-]+|"\$@"|"[^"$`\\]*"|'[^'$`\\]*'))*\s*$/gm
    ),
  ].map((match) => match[1]);
  const safeRelativeDir = (value) =>
    value === '' || value.split('/').every((part) => part && part !== '.' && part !== '..');
  const candidates = [];
  if (gameHome && hasPrivateGameHome && gameCdDirs.length === 1 && uniqueExecutables.length === 1) {
    const relativeDir = gameCdDirs[0];
    if (
      safeRelativeDir(relativeDir) &&
      relativeDir === '' &&
      pwdExecutables.length === 1 &&
      wineExecutables.length === 0 &&
      uniqueExecutables[0] === pwdExecutables[0]
    ) {
      candidates.push(path.join(gameHome, 'game', pwdExecutables[0]));
    }
    if (
      safeRelativeDir(relativeDir) &&
      relativeDir !== '' &&
      wineExecutables.length === 1 &&
      pwdExecutables.length === 0 &&
      uniqueExecutables[0] === wineExecutables[0]
    ) {
      candidates.push(path.join(gameHome, 'game', relativeDir, wineExecutables[0]));
    }
  }
  // Proton runinprefix with a literal C: path and matching private-home CWD.
  // Require exact agreement between the Windows path and the drive_c directory;
  // do not expand shell expressions or guess among multiple candidates.
  const protonDirs = [
    ...script.matchAll(/^\s*cd\s+"\$HOME\/([^"`$\n]+\/pfx\/drive_c\/[^"`$\n]+)"\s*$/gm),
  ].map((match) => match[1]);
  const windowsExecutables = [...script.matchAll(/\bruninprefix\s+"(C:(?:\\\\[^"`$\n]+)+\.exe)"/gi)].map(
    (match) => match[1]
  );
  if (
    gameHome &&
    path.isAbsolute(gameHome) &&
    hasPrivateGameHome &&
    protonDirs.length === 1 &&
    windowsExecutables.length === 1
  ) {
    const dir = protonDirs[0];
    const marker = '/pfx/drive_c/';
    const markerAt = dir.indexOf(marker);
    const winParts = windowsExecutables[0].slice(2).split(/\\+/).filter(Boolean);
    const prefixDir = markerAt < 0 ? '' : dir.slice(0, markerAt);
    const relativeDir = markerAt < 0 ? '' : dir.slice(markerAt + marker.length);
    if (
      markerAt > 0 &&
      safeRelativeDir(prefixDir) &&
      safeRelativeDir(relativeDir) &&
      winParts.length > 1 &&
      winParts.every((part) => part && part !== '.' && part !== '..' && !/[/$`]/.test(part)) &&
      winParts.slice(0, -1).join('/').toLocaleLowerCase() === relativeDir.toLocaleLowerCase()
    ) {
      candidates.push(path.join(gameHome, dir, winParts.at(-1)));
    }
  }
  const executablePathHint = candidates.length === 1 ? candidates[0] : undefined;
  return {
    source: 'static-shell-inspection',
    runtime: /(?:^|[\s"'])[^\n]*\/proton["']?\s+(?:run|runinprefix)(?:\s|$)/im.test(script)
      ? 'proton'
      : /^\s*(?:exec\s+)?(?:[\w./-]+\/)?wine(?:64)?\s+/im.test(script)
        ? 'wine'
        : 'unknown',
    gameHome: gameHome && path.isAbsolute(gameHome) ? gameHome : undefined,
    firejailName: name,
    log,
    network,
    blacklistedPaths: [...new Set(blacklist)],
    workingDirectoryHint,
    executableHints: uniqueExecutables,
    executablePathHint,
    prefixHint:
      gameHome && path.isAbsolute(gameHome) && hasPrivateGameHome
        ? path.join(
            gameHome,
            script.match(/STEAM_COMPAT_DATA_PATH="\$HOME\/([\w-]+)"/)?.[1]?.concat('/pfx') || 'prefix'
          )
        : undefined,
    confidence: gameHome && name && uniqueExecutables.length ? 'partial' : 'limited',
    note: 'To są wskazówki odczytane ze składni skryptu. Skrypt nie był wykonywany, a zmienne i logika powłoki nie są rozwijane.',
  };
}

async function scriptFile(file, home) {
  const fs = require('node:fs/promises');
  const scriptsDir = await fs.realpath(path.join(home, '.local/bin'));
  const script = await fs.realpath(file);
  if (!script.startsWith(scriptsDir + path.sep))
    throw new Error('Skrypt znajduje się poza katalogiem ~/.local/bin.');
  const stat = await fs.stat(script, { bigint: true });
  if (!stat.isFile() || stat.size > 256000) throw new Error('Skrypt jest zbyt duży do analizy.');
  return { script, stat };
}

async function readScript(file, home) {
  const { script } = await scriptFile(file, home);
  return require('node:fs/promises').readFile(script, 'utf8');
}
async function readScriptProfile(file, home) {
  return inspectLaunchScript(await readScript(file, home));
}
module.exports = { inspectLaunchScript, readScriptProfile, readScript, scriptFile };
