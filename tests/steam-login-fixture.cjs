// Offline fixtures shared by the Node and Electron tests. No real Steam data.
const { randomUUID } = require('node:crypto');
const { deflateRawSync } = require('node:zlib');
const fs = require('node:fs/promises');
const path = require('node:path');

const relative =
  'IsolatedStorage/abcd1234.xyz/abcdefgh.abc/Url.' + 'a'.repeat(32) + '/AssemFiles/account.config';
const user = 'example_account';
function block(field, data) {
  const value = Buffer.from(data);
  const size = value.length;
  return Buffer.concat([
    Buffer.from([field * 8 + 2, ...(size < 128 ? [size] : [(size & 127) | 128, size >> 7])]),
    value,
  ]);
}
function profile(name = user) {
  const pair = Buffer.concat([block(1, name), block(2, 'fixture-only-'.repeat(20))]);
  return deflateRawSync(
    Buffer.concat([block(2, Buffer.from([10, 1, 65, 16, 1])), block(4, pair), block(5, pair)])
  );
}
async function writeProfile(temp, data = profile()) {
  const file = path.join(temp, relative);
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  await fs.writeFile(file, data, { mode: 0o600 });
  return file;
}
function fakeKeyring() {
  const records = new Map();
  return {
    isAsyncEncryptionAvailable: async () => true,
    getSelectedStorageBackend: () => 'gnome_libsecret',
    encryptStringAsync: async (data) => {
      const key = randomUUID();
      records.set(key, data);
      return Buffer.from(key);
    },
    decryptStringAsync: async (bytes) => {
      const result = records.get(bytes.toString());
      if (!result) throw Error('Key unavailable');
      return { result, shouldReEncrypt: false };
    },
  };
}
module.exports = { user, relative, profile, writeProfile, fakeKeyring };
