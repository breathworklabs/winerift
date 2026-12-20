const test = require('node:test');
const assert = require('node:assert/strict');
const { withProfileBackup } = require('./profile-backup.cjs');
test('a rollback point survives unrelated updates without recursively copying backups', () => {
  const original = {
    id: 'a',
    firejail: { enabled: true, network: true },
    wineBinary: '/wine',
    playtimeSeconds: 15,
  };
  const changed = withProfileBackup(original, {
    ...original,
    dependencies: ['dxvk'],
    firejail: { enabled: true, network: false },
  });
  const next = withProfileBackup(changed, { ...changed, playtimeSeconds: 50, profileBackup: null });
  assert.equal(next.profileBackup.firejail.network, true);
  assert.equal(next.playtimeSeconds, 50);
  const again = withProfileBackup(next, { ...next, wineBinary: '/other' });
  assert.equal(again.profileBackup.firejail.network, false);
  assert.equal(again.profileBackup.profileBackup, undefined);
  assert.equal(again.profileBackup.playtimeSeconds, undefined);
});
