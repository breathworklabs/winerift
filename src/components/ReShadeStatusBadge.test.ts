import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectReShadeBadge } from './reshade-status.ts';

test('inspects an explicitly configured EXE and reports detected files only', async () => {
  let inspected = '';
  const result = await inspectReShadeBadge({
    gameId: 'game',
    executable: '/games/game.exe',
    inspect: async (exe) => {
      inspected = exe;
      return { installed: true };
    },
  });
  assert.equal(inspected, '/games/game.exe');
  assert.deepEqual(result, { state: 'detected', inferredPath: false });
});

test('uses only an explicit static EXE hint for a legacy launch script', async () => {
  let inspected = '';
  const result = await inspectReShadeBadge({
    gameId: 'rayman',
    hasLaunchScript: true,
    getScriptProfile: async (id) => {
      assert.equal(id, 'rayman');
      return { executablePathHint: '/games/rayman/game/Rayman.exe' };
    },
    inspect: async (exe) => {
      inspected = exe;
      return { installed: false };
    },
  });
  assert.equal(inspected, '/games/rayman/game/Rayman.exe');
  assert.deepEqual(result, { state: 'absent', inferredPath: true });
});

test('reports unknown when no EXE can be established or inspection fails', async () => {
  const noExe = await inspectReShadeBadge({
    gameId: 'legacy',
    hasLaunchScript: true,
    getScriptProfile: async () => ({ executablePathHint: undefined }),
    inspect: async () => ({ installed: true }),
  });
  const inspectFailed = await inspectReShadeBadge({
    gameId: 'game',
    executable: '/missing/game.exe',
    inspect: async () => {
      throw new Error('missing');
    },
  });
  const profileFailed = await inspectReShadeBadge({
    gameId: 'legacy',
    hasLaunchScript: true,
    getScriptProfile: async () => {
      throw new Error('unreadable');
    },
    inspect: async () => ({ installed: true }),
  });
  assert.deepEqual(noExe, { state: 'unknown', inferredPath: false });
  assert.deepEqual(inspectFailed, { state: 'unknown', inferredPath: false });
  assert.deepEqual(profileFailed, { state: 'unknown', inferredPath: false });
});
