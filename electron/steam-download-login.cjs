// This applies only to the verified DepotDownloader process started by this
// app. Never look for profiles in Steam itself or in a user's existing CLI.
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { inflateRawSync } = require('node:zlib');
const { save } = require('./store-tools.cjs');

const maxProfile = 256 * 1024;
const configName = 'account.config';
const relativeProfile =
  /^IsolatedStorage\/[a-z0-9]{8}\.[a-z0-9]{3}\/[a-z0-9]{8}\.[a-z0-9]{3}\/Url\.[a-z0-9]{32}\/AssemFiles\/account\.config$/i;
const keyrings = new Set(['gnome_libsecret', 'kwallet', 'kwallet5', 'kwallet6']);

function secureBackend(safeStorage) {
  try {
    return keyrings.has(safeStorage?.getSelectedStorageBackend());
  } catch {
    return false;
  }
}

// AccountSettingsStore.cs in DepotDownloader 3.4.0 writes a deflated protobuf.
// The CLI needs the account name for -username even after QR sign-in. Its stdout
// hint is optional. Read only the single map key, never decode the value.
// Treat any unexpected format as a one-time login.
function loginName(profile) {
  const data = inflateRawSync(profile, { maxOutputLength: 1024 * 1024 });
  try {
    let offset = 0;
    const integer = () => {
      let n = 0;
      for (let i = 0; i < 5 && offset < data.length; i++) {
        const b = data[offset++];
        n += (b & 127) * 128 ** i;
        if (b < 128) return n;
      }
      throw Error('Invalid profile');
    };
    function block(end) {
      const size = integer();
      const start = offset;
      offset += size;
      if (offset > end) throw Error('Invalid profile');
      return start;
    }
    let name;
    while (offset < data.length) {
      const tag = integer();
      if ((tag & 7) !== 2) throw Error('Invalid profile');
      const start = block(data.length);
      if (tag !== 34) continue; // field 4, map entry
      const end = offset;
      offset = start;
      if (name || integer() !== 10) throw Error('Invalid profile');
      const key = block(end);
      name = data.toString('utf8', key, offset);
      if (
        !/^[a-zA-Z0-9_][a-zA-Z0-9._@+-]{0,63}$/.test(name) ||
        integer() !== 18 ||
        block(end) >= end ||
        offset !== end
      )
        throw Error('Invalid profile');
    }
    if (!name) throw Error('Invalid profile');
    return name;
  } finally {
    data.fill(0);
  }
}

// Only one new, disposable profile is used per attempt. The assembly identity
// and random parent directories must be preserved across CLI runs.
async function createdProfile(temp) {
  let dir = path.join(temp, 'IsolatedStorage');
  for (let depth = 0; depth < 3; depth++) {
    if ((await fs.realpath(dir)) !== dir) throw Error('Unexpected login path');
    const entries = await fs.readdir(dir, { withFileTypes: true });
    const dirs = entries.filter((entry) => entry.isDirectory());
    if (dirs.length !== 1) throw Error('Ambiguous login');
    dir = path.join(dir, dirs[0].name);
  }
  const file = path.join(dir, 'AssemFiles', configName);
  const relative = path.relative(temp, file);
  if (!relativeProfile.test(relative) || (await fs.realpath(file)) !== file)
    throw Error('Invalid login path');
  const stat = await fs.lstat(file);
  if (!stat.isFile() || stat.uid !== process.getuid() || stat.nlink !== 1 || stat.size > maxProfile)
    throw Error('Invalid login file');
  return { file, relative };
}

async function runtimeBase() {
  // Persistent logins use a private temporary home in memory. A crash must
  // not leave an unencrypted remembered login in the user's data directory.
  for (const dir of [process.env.XDG_RUNTIME_DIR, '/run/user/' + process.getuid(), os.tmpdir()]) {
    if (!dir || !path.isAbsolute(dir)) continue;
    try {
      const stat = await fs.lstat(dir);
      if (!stat.isDirectory() || (await fs.realpath(dir)) !== dir) continue;
      if (!(stat.uid === process.getuid() && !(stat.mode & 0o077)) && !(stat.uid === 0 && stat.mode & 0o1000))
        continue;
      if ((await fs.statfs(dir)).type !== 0x01021994) continue;
      await fs.access(dir, fs.constants.W_OK | fs.constants.X_OK);
      return dir;
    } catch {
      /* No suitable tmpfs here. */
    }
  }
}

// Persist a single sealed CLI profile, bound to the connected WineRift account.
// Only a short status code is exposed to the renderer.
function downloadLogin({ directory, safeStorage, accountId, changed = () => {}, runtime = runtimeBase }) {
  const file = path.join(directory, 'steam-download-session.bin');
  let base,
    available = false,
    saved = false,
    locked = false,
    generation = 0,
    pending = Promise.resolve(),
    failed = false;
  const enabled = () => available && !locked && secureBackend(safeStorage);
  const queue = (fn) => {
    const next = pending.then(fn);
    pending = next.catch(() => {});
    return next;
  };
  async function initialize() {
    base = await runtime();
    saved = !!(await fs.lstat(file).catch(() => null));
    try {
      available = !!base && secureBackend(safeStorage) && (await safeStorage.isAsyncEncryptionAvailable());
    } catch {
      available = false;
    }
  }
  function status() {
    if (!enabled()) return saved ? 'locked' : 'single';
    return saved ? 'saved' : failed ? 'failed' : 'ready';
  }
  function forget() {
    generation++;
    return queue(async () => {
      await fs.rm(file, { force: true });
      saved = false;
      failed = false;
      locked = false;
      changed();
    });
  }
  function begin(remember) {
    const owner = accountId();
    if (!remember || !enabled() || !owner) return;
    const stamp = generation;
    const valid = () => stamp === generation && owner === accountId() && enabled();
    async function restore(temp) {
      if (!saved || !valid()) return;
      const stat = await fs.lstat(file).catch((error) => {
        if (error.code === 'ENOENT') throw Error('expired-login');
        throw error;
      });
      if (
        !stat.isFile() ||
        stat.nlink !== 1 ||
        stat.uid !== process.getuid() ||
        stat.mode & 0o077 ||
        stat.size > 2 * maxProfile
      )
        throw Error('expired-login');
      const sealed = await fs.readFile(file);
      let result;
      try {
        ({ result } = await safeStorage.decryptStringAsync(sealed));
      } catch {
        // A temporarily unavailable keyring must not erase a working login.
        if (stamp === generation) {
          locked = true;
          changed();
        }
        return;
      }
      let profile, name, dest;
      try {
        try {
          const data = JSON.parse(result);
          if (
            data.version !== 1 ||
            owner !== data.owner ||
            typeof data.relative !== 'string' ||
            !relativeProfile.test(data.relative) ||
            typeof data.profile !== 'string' ||
            data.profile.length > Math.ceil(maxProfile / 3) * 4
          )
            throw Error('Invalid login');
          profile = Buffer.from(data.profile, 'base64');
          name = loginName(profile);
          dest = path.join(temp, data.relative);
        } catch {
          throw Error('expired-login');
        }
        await fs.mkdir(path.dirname(dest), { recursive: true, mode: 0o700 });
        if (!valid()) throw Error('Login changed');
        await fs.writeFile(dest, profile, { flag: 'wx', mode: 0o600 });
        if (!valid()) throw Error('Login changed');
        return name;
      } finally {
        profile?.fill(0);
      }
    }
    async function rememberProfile(temp) {
      if (!valid()) return false;
      try {
        const { file: created, relative } = await createdProfile(temp);
        const profile = await fs.readFile(created);
        try {
          loginName(profile);
          const encrypted = await safeStorage.encryptStringAsync(
            JSON.stringify({ version: 1, owner, relative, profile: profile.toString('base64') })
          );
          return await queue(async () => {
            if (!valid()) return false;
            await save(file, encrypted);
            if (!valid()) {
              await fs.rm(file, { force: true });
              return false;
            }
            failed = false;
            saved = true;
            changed();
            return true;
          });
        } finally {
          profile.fill(0);
        }
      } catch {
        if (valid()) {
          failed = true;
          changed();
        }
        return false;
      }
    }
    return { base, hasSaved: saved, restore, rememberProfile, valid };
  }
  return { initialize, status, begin, forget, temporaryBase: () => base };
}
module.exports = { downloadLogin };
