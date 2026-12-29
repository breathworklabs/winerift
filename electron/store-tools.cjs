const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createHash, randomUUID } = require('node:crypto');
const digest = (value) => createHash('sha256').update(value).digest('hex');
const tools = {
  epic: {
    version: '0.21.1',
    url: 'https://github.com/legendary-gl/legendary/releases/download/0.21.1/legendary_linux_x64',
    hash: 'dbed33bbe96031e65858233e4badf0a1d401bb6cb0cc995d1237cf3a0c826a45',
  },
  gog: {
    version: '1.4.1',
    url: 'https://github.com/Heroic-Games-Launcher/heroic-gogdl/releases/download/v1.4.1/gogdl_linux_x86_64',
    hash: '685d550ee0ccc509e368da375822a44226206ffe39c5ed1bb8967014aab3dd2c',
  },
};
async function save(file, data) {
  const tmp = file + '.' + randomUUID();
  try {
    await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    await fs.writeFile(tmp, data, { flag: 'wx', mode: 0o600, flush: true });
    await fs.rename(tmp, file);
  } finally {
    await fs.rm(tmp, { force: true });
  }
}
async function read(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return fallback;
    throw e;
  }
}
async function fetchBytes(url, options = {}, limit = 12 * 1024 * 1024, onProgress) {
  const response = await fetch(url, { signal: AbortSignal.timeout(45000), ...options });
  if (!response.ok) throw Error('HTTP ' + response.status);
  const total = onProgress && Number(response.headers.get('content-length'));
  const parts = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > limit) throw Error('Response too large');
    parts.push(chunk);
    onProgress?.(size, total > 0 && total <= limit && size <= total ? total : undefined);
  }
  return Buffer.concat(parts);
}
async function tool(dir, store, download = false) {
  const { version, url, hash } = tools[store];
  const file = path.join(dir, 'tools', store + '-' + version);
  const current = await fs.readFile(file).catch(() => null);
  if (current && digest(current) === hash) return file;
  if (!download) throw Error('Połącz sklep ponownie, aby pobrać narzędzie.');
  if (process.arch !== 'x64' || process.platform !== 'linux') throw Error('Linux x86_64 required');
  const data = await fetchBytes(url);
  if (digest(data) !== hash) throw Error('SHA-256 mismatch');
  await save(file, data);
  return file;
}
function progress(line) {
  const state = {};
  for (const [key, pattern] of Object.entries({
    percent: /Progress:\s*([\d.]+)/,
    speed: /Download\s*-\s*([\d.]+) MiB\/s/,
    eta: /ETA:\s*(\d+:\d+:\d+)/,
  })) {
    const match = line.match(pattern);
    if (match) state[key] = key === 'eta' ? match[1] : Number(match[1]);
  }
  return state;
}
// Inject a one-time browser code into the Python zipapp via stdin, never OS argv.
const authShim =
  "import sys,runpy;sys.argv=sys.argv[1:]+['--code',sys.stdin.readline().strip()];runpy.run_path(sys.argv[0],run_name='__main__')";
function execute(file, args, env, { code, signal, report } = {}) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const child = spawn('/usr/bin/python3', ['-I', ...(code ? ['-c', authShim] : []), file, ...args], {
      env,
      detached: true,
      stdio: 'pipe',
    });
    let output = '',
      tail = '',
      failed = false;
    const stop = () => {
      failed = true;
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch {
        /* already exited */
      }
    };
    signal?.addEventListener('abort', stop, { once: true });
    const timer = setTimeout(stop, report ? 86400000 : 180000);
    child.stdin.on('error', () => {});
    child.stdin.end(code ? code + '\n' : '');
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (s) => {
      if (!report) output += s;
      if (output.length > 128 * 1024 * 1024) stop();
    });
    child.stderr.on('data', (data) => {
      const lines = (tail + data).split(/[\r\n]/);
      tail = lines.pop().slice(-1024);
      if (report)
        for (const line of lines) {
          const patch = progress(line);
          if (Object.keys(patch).length) report(patch);
        }
    });
    child.on('error', reject);
    child.once('close', (status) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', stop);
      if (failed || status !== 0)
        reject(Error('Operacja sklepu nie powiodła się. Sprawdź połączenie, konto i wolne miejsce.'));
      else resolve(output);
    });
  });
}
function loginCode(store, input) {
  let code = String(input).trim();
  try {
    if (store === 'epic' && code.startsWith('{')) code = JSON.parse(code).authorizationCode;
    else if (store === 'gog' && code.startsWith('https://')) {
      const url = new URL(code);
      code =
        url.origin === 'https://embed.gog.com' && url.pathname === '/on_login_success'
          ? url.searchParams.get('code')
          : null;
    }
  } catch {
    code = null;
  }
  if (typeof code !== 'string' || !/^[-A-Za-z0-9._~]{6,1024}$/.test(code))
    throw Error('Nieprawidłowy kod logowania.');
  return code;
}
const loginUrls = {
  epic:
    'https://www.epicgames.com/id/login?redirectUrl=' +
    encodeURIComponent(
      'https://www.epicgames.com/id/api/redirect?clientId=34a02cf8f4414e29b15921876da36f9a&responseType=code'
    ),
  gog:
    'https://auth.gog.com/auth?client_id=46899977096215655&response_type=code&layout=client2&redirect_uri=' +
    encodeURIComponent('https://embed.gog.com/on_login_success?origin=client'),
};
function provider(dir, store, safeStorage) {
  const root = path.join(dir, store);
  const sessionFile = path.join(root, 'session.bin');
  const config = path.join(root, 'config');
  const metadata = path.join(config, 'metadata');
  let credentials,
    remembered = false;
  const secure = () =>
    safeStorage.isEncryptionAvailable() && safeStorage.getSelectedStorageBackend() !== 'basic_text';
  async function restore() {
    const blob = await fs.readFile(sessionFile).catch(() => null);
    if (!blob || !secure()) return;
    if (blob) {
      credentials = JSON.parse(safeStorage.decryptString(blob));
      remembered = true;
    }
  }
  async function forget() {
    credentials = undefined;
    remembered = false;
    await fs.rm(sessionFile, { force: true });
    if (store === 'epic') await clearCache();
  }
  async function clearCache() {
    if (store !== 'epic') return;
    const installed = await read(path.join(config, 'installed.json'), {});
    for (const name of ['assets.json', 'aliases.json', 'entitlements.json'])
      await fs.rm(path.join(config, name), { force: true });
    for (const name of await fs.readdir(metadata).catch(() => []))
      if (name.endsWith('.json') && !Object.hasOwn(installed, name.slice(0, -5)))
        await fs.rm(path.join(metadata, name), { force: true });
  }
  async function run(args, opts = {}) {
    const file = await tool(dir, store, opts.download);
    await fs.mkdir(config, { recursive: true, mode: 0o700 });
    const tmp = await fs.mkdtemp(path.join('/dev/shm', 'winerift-' + store + '-'));
    const auth = path.join(tmp, 'auth.json');
    const link = path.join(config, 'user.json');
    const env = {
      PATH: '/usr/bin:/bin',
      HOME: root,
      LANG: 'C.UTF-8',
      XDG_CACHE_HOME: path.join(root, 'cache'),
      XDG_CONFIG_HOME: root,
      LEGENDARY_CONFIG_PATH: config,
      GOGDL_CONFIG_PATH: config,
    };
    try {
      if (credentials && !opts.code) await fs.writeFile(auth, JSON.stringify(credentials), { mode: 0o600 });
      if (store === 'epic') {
        await fs.rm(link, { force: true });
        await fs.symlink(auth, link);
      } else args = ['--auth-config-path', auth, ...args];
      const output = await execute(file, args, env, opts);
      const fresh = await read(auth, null);
      if (opts.code && !fresh) throw Error('Nieprawidłowy kod logowania.');
      if (fresh) {
        credentials = fresh;
        if (secure()) {
          await save(sessionFile, safeStorage.encryptString(JSON.stringify(fresh)));
          remembered = true;
        }
      }
      return output;
    } finally {
      if (store === 'epic') await fs.rm(link, { force: true });
      await fs.rm(tmp, { recursive: true, force: true });
    }
  }
  return {
    run,
    forget,
    restore,
    clearCache,
    config,
    get remembered() {
      return remembered;
    },
    get user() {
      return store === 'epic' ? credentials : credentials && Object.values(credentials)[0];
    },
  };
}
module.exports = { provider, loginUrls, loginCode, save, read, digest, fetchBytes, progress, tools };
