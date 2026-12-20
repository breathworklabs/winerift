const test = require('node:test');
const assert = require('node:assert/strict');
const { inspectLaunchScript } = require('./script-profile.cjs');
test('reads literal Rayman launch hints without executing shell', () => {
  const source = `game_home='/media/player/Data/Gry Wine/RaymanRetold-Wine'\nexec firejail --noprofile --name=rayman-retold --private="$game_home" --blacklist=/media --net=none bash -c '\n cd "$HOME/game"\n exec "$HOME/artitux" "$HOME/proton-experimental/proton" runinprefix "$PWD/RaymanLegendsRetold.exe"\n' >"$game_home/game.log" 2>&1`;
  const result = inspectLaunchScript(source);
  assert.equal(result.gameHome, '/media/player/Data/Gry Wine/RaymanRetold-Wine');
  assert.equal(result.firejailName, 'rayman-retold');
  assert.equal(result.network, 'none');
  assert.equal(result.log, '/media/player/Data/Gry Wine/RaymanRetold-Wine/game.log');
  assert.deepEqual(result.executableHints, ['RaymanLegendsRetold.exe']);
  assert.equal(
    result.executablePathHint,
    '/media/player/Data/Gry Wine/RaymanRetold-Wine/game/RaymanLegendsRetold.exe'
  );
  assert.equal(result.source, 'static-shell-inspection');
});
test('does not expand variables, execute content, or accept traversal as executable hint', () => {
  const result = inspectLaunchScript(
    'game_home="$HOME/pwn"\ncd "$HOME/game"\nexec wine ../evil.exe\n--name=bad'
  );
  assert.equal(result.gameHome, undefined);
  assert.equal(result.log, undefined);
  assert.deepEqual(result.executableHints, []);
  assert.equal(result.executablePathHint, undefined);
  assert.equal(result.workingDirectoryHint, undefined);
});
test('only derives an EXE path for one exact private-home Rayman layout', () => {
  const base = `game_home='/games/rayman'\nfirejail --private="$game_home" bash -c '\n cd "$HOME/game"\n runinprefix "$PWD/Rayman.exe"\n'`;
  assert.equal(inspectLaunchScript(base).executablePathHint, '/games/rayman/game/Rayman.exe');
  assert.equal(
    inspectLaunchScript(base.replace('cd "$HOME/game"', 'cd "$HOME/other"')).executablePathHint,
    undefined
  );
  assert.equal(
    inspectLaunchScript(base.replace('--private="$game_home"', '--private="$HOME"')).executablePathHint,
    undefined
  );
  assert.equal(
    inspectLaunchScript(
      base.replace('runinprefix "$PWD/Rayman.exe"', 'runinprefix "$PWD/A.exe" runinprefix "$PWD/B.exe"')
    ).executablePathHint,
    undefined
  );
});
test('derives the Manor Lords EXE only from a literal private game subdirectory', () => {
  const source = `game_home='/media/games/Manor-Lords-Wine'\nfirejail --private="$game_home" bash -c '\n cd "$HOME/game/Manor.Lords/Binaries/Win64"\n wine ./ManorLords-Win64-Shipping.exe -dx11 "$@"\n'`;
  const result = inspectLaunchScript(source);
  assert.deepEqual(result.executableHints, ['ManorLords-Win64-Shipping.exe']);
  assert.equal(
    result.executablePathHint,
    '/media/games/Manor-Lords-Wine/game/Manor.Lords/Binaries/Win64/ManorLords-Win64-Shipping.exe'
  );
  assert.equal(
    inspectLaunchScript(source.replace('Manor.Lords/Binaries/Win64', '$HOME/other')).executablePathHint,
    undefined
  );
  assert.equal(
    inspectLaunchScript(
      source.replace('cd "$HOME/game/Manor.Lords/Binaries/Win64"', 'cd "$HOME/game/../other"')
    ).executablePathHint,
    undefined
  );
  assert.equal(
    inspectLaunchScript(
      source.replace(
        'wine ./ManorLords-Win64-Shipping.exe -dx11 "$@"',
        'wine ./ManorLords-Win64-Shipping.exe "${DYNAMIC}"'
      )
    ).executablePathHint,
    undefined
  );
  assert.equal(
    inspectLaunchScript(
      source.replace(
        'wine ./ManorLords-Win64-Shipping.exe -dx11 "$@"',
        'wine ./Other.exe\n    wine ./ManorLords-Win64-Shipping.exe -dx11 "$@"'
      )
    ).executablePathHint,
    undefined
  );
});
test('rejects oversized or non-string input', () => {
  assert.throws(() => inspectLaunchScript(null), /Nieprawidłowy/);
  assert.throws(() => inspectLaunchScript('x'.repeat(256001)), /Nieprawidłowy/);
});
test('derives Proton Windows EXE only when private prefix and C drive paths agree', () => {
  const source = String.raw`game_home='/games/ff'
firejail --private="$game_home" bash -c '
 cd "$HOME/proton-ge-prefix/pfx/drive_c/FFResonance/FFRS/Binaries/Win64"
 exec "$HOME/proton/proton" runinprefix "C:\\FFResonance\\FFRS\\Binaries\\Win64\\FFRS-Win64-Shipping.exe"
'`;
  assert.equal(
    inspectLaunchScript(source).executablePathHint,
    '/games/ff/proton-ge-prefix/pfx/drive_c/FFResonance/FFRS/Binaries/Win64/FFRS-Win64-Shipping.exe'
  );
  assert.equal(
    inspectLaunchScript(source.replace('cd "$HOME/proton-ge-prefix', 'cd "$HOME/other-prefix'))
      .executablePathHint,
    '/games/ff/other-prefix/pfx/drive_c/FFResonance/FFRS/Binaries/Win64/FFRS-Win64-Shipping.exe'
  );
  assert.equal(
    inspectLaunchScript(
      source.replace(
        'cd "$HOME/proton-ge-prefix/pfx/drive_c/FFResonance',
        'cd "$HOME/proton-ge-prefix/pfx/drive_c/Other'
      )
    ).executablePathHint,
    undefined
  );
  assert.equal(
    inspectLaunchScript(source.replace('--private="$game_home"', '--private="$HOME"')).executablePathHint,
    undefined
  );
  assert.equal(
    inspectLaunchScript(source.replace('FFRS\\\\Binaries\\\\Win64', 'FFRS\\\\..\\\\Win64'))
      .executablePathHint,
    undefined
  );
});
