import test from 'node:test';
import assert from 'node:assert/strict';
import { inPrivateTemp } from './firejailPaths.ts';
test('Firejail warnings target /var/tmp in EXE and directory paths only', () => {
  for (const name of ['/var/tmp', ' /var//tmp/test.exe ', '/opt/../var/./tmp/Gra'])
    assert.ok(inPrivateTemp(name));
  for (const name of ['/var/tmp2', '/var/tmp/../games', '/home/user/var/tmp', '/srv/Games', ''])
    assert.ok(!inPrivateTemp(name));
});
