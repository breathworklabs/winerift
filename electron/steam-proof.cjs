const {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  randomBytes,
  sign,
} = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

function proofKey(privateKey) {
  const publicKey = createPublicKey(privateKey).export({ format: 'jwk' });
  if (publicKey.crv !== 'Ed25519') throw Error('Wrong installation key');
  const key = publicKey.x;
  return {
    key,
    headers(origin, route, options, nonce = randomBytes(24).toString('base64url'), time = Date.now()) {
      const timestamp = String(time);
      const payload = JSON.stringify([
        'WineRift/1',
        'POST',
        origin,
        route,
        key,
        timestamp,
        nonce,
        options.headers?.Authorization || '',
        String(options.body ?? ''),
      ]);
      return {
        'X-WineRift-Key': key,
        'X-WineRift-Time': timestamp,
        'X-WineRift-Nonce': nonce,
        'X-WineRift-Signature': sign(null, Buffer.from(payload), privateKey).toString('base64url'),
      };
    },
  };
}

// Only the Electron main process has access to the installation credential.
async function installation(dir, origin, storage) {
  const file = path.join(
    dir,
    'steam-installation-' + createHash('sha256').update(origin).digest('hex') + '.bin'
  );
  if (storage) {
    try {
      const blob = await fs.readFile(file);
      const saved = JSON.parse(storage.decryptString(blob));
      if (saved.origin !== origin) throw Error('Wrong service');
      return proofKey(createPrivateKey({ key: saved.key, format: 'jwk' }));
    } catch (e) {
      if (e.code !== 'ENOENT') throw Error('keyring', { cause: e });
    }
  }
  const { privateKey } = generateKeyPairSync('ed25519');
  if (storage) {
    const tmp = file + '.' + randomBytes(12).toString('hex');
    try {
      const data = storage.encryptString(
        JSON.stringify({ origin, key: privateKey.export({ format: 'jwk' }) })
      );
      await fs.writeFile(tmp, data, { flag: 'wx', mode: 0o600 });
      await fs.link(tmp, file);
    } catch (e) {
      if (e.code === 'EEXIST') return installation(dir, origin, storage);
      throw Error('keyring', { cause: e });
    } finally {
      await fs.rm(tmp, { force: true }).catch(() => {});
    }
  }
  return proofKey(privateKey);
}
module.exports = { installation, proofKey };
