import test from 'node:test';
import assert from 'node:assert/strict';
import { suggestGameTitle } from './gameTitle.ts';

test('a generic setup uses the game folder, skipping distribution tags and disc folders', () => {
  for (const [path, expected] of [
    ['/media/bart/Data/Gry Wine/New/Monster Train 2 [FitGirl Repack]/setup.exe', 'Monster Train 2'],
    ['/games/Crusader Kings 3 [FitGirl Repack]/SETUP.EXE', 'Crusader Kings 3'],
    ['/games/Świat 2 (v1.4 + DLC)/DVD 1/Setup_x64.exe', 'Świat 2'],
    ['/games/Baldur’s Gate 3 [GOG]/setup.exe', 'Baldur’s Gate 3'],
    ['/games/Fable (Anniversary)/install.exe', 'Fable (Anniversary)'],
    ['/games/Half-Life 2/Disc1/autorun.exe', 'Half-Life 2'],
  ])
    assert.equal(suggestGameTitle(path), expected, path);
});

test('existing games keep descriptive names and lose engine subdirectories and build tags', () => {
  for (const [path, expected] of [
    ['/Games/Stellar Blade/SB.exe', 'Stellar Blade'],
    ['/Games/The Settlers II - 10th Anniversary/bin/S2DNG.exe', 'The Settlers II - 10th Anniversary'],
    ['/Games/Frostpunk 2/Frostpunk2/Binaries/Win64/Frostpunk2-Win64-Shipping.exe', 'Frostpunk 2'],
    ['/Games/OpenZ_1.6/OpenZ.exe', 'OpenZ'],
    ['/Games/Age of Mythology - Retold/AoMRT_s.exe', 'Age of Mythology - Retold'],
    ['/Games/F.E.A.R./FEAR.exe', 'F.E.A.R.'],
    ['/Games/Portal 2/bin/x64/launcher.exe', 'Portal 2'],
    ['/Games/Cyberpunk 2077/bin/x64/Cyberpunk2077.exe', 'Cyberpunk 2077'],
  ])
    assert.equal(suggestGameTitle(path), expected, path);
});

test('uses a descriptive EXE when the folder is generic', () => {
  assert.equal(suggestGameTitle(' /games/MonsterTrain2.exe '), 'Monster Train 2');
  assert.equal(suggestGameTitle('/tmp/DaveTheDiver.EXE'), 'Dave The Diver');
  assert.equal(
    suggestGameTitle('/home/person/Downloads/setup_the_witcher_3_4.04a_(64bit)_(10000).exe'),
    'The Witcher 3'
  );
  assert.equal(suggestGameTitle('/home/person/Pobrane/Old_World_Installer.exe'), 'Old World');
  assert.equal(suggestGameTitle('/games/My.Game.v1.2.3.exe'), 'My Game');
  assert.equal(suggestGameTitle('/games/DawnOfWar4.exe'), 'Dawn Of War 4');
});

test('leaves an uninformative selection blank so the user can enter a title', () => {
  for (const path of [
    '',
    '/games/setup.exe',
    '/media/bart/Data/Gry Wine/New/setup.exe',
    '/home/bart/setup.exe',
    '/home/bart/Downloads/Setup_64.exe',
    '/tmp/Install.exe',
    '/games/My Game/setup.ex',
    '/games/../setup.exe',
    '/folder/example.exe\0',
  ]) {
    assert.equal(suggestGameTitle(path), '', path);
  }
});
