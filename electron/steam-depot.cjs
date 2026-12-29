// DepotDownloader is an optional, separately distributed CLI. The only
// credentials it receives come from its own QR sign-in or its private profile.
const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { randomInt } = require('node:crypto');
const { promisify } = require('node:util');
const inflate = promisify(require('node:zlib').inflateRaw);
const { digest, fetchBytes, save } = require('./store-tools.cjs');
const { validId } = require('./steam-local.cjs');
const { depotProgress, rollingRate, measurements } = require('./steam-depot-progress.cjs');

const version = '3.4.0';
const source =
  'https://github.com/SteamRE/DepotDownloader/releases/download/DepotDownloader_' +
  version +
  '/DepotDownloader-linux-x64.zip';
const archiveHash = 'a999dec66b4850fc961bd50366696d23c2d0fad7b18790e6a5647b2f19097a53';
const executableHash = 'd62a1721564bdb96bacd9285bb5f96180a45202e82a9f85c6a88e5e8ee5f992c';

async function depotTool(directory, signal, request = fetchBytes, onProgress) {
  if (process.platform !== 'linux' || process.arch !== 'x64') throw Error('platform');
  const folder = path.join(directory, 'tools');
  const file = path.join(folder, 'DepotDownloader-' + version);
  await fs.mkdir(folder, { recursive: true, mode: 0o700 });
  if ((await fs.realpath(folder)) !== folder) throw Error('tool');
  const info = await fs.lstat(file).catch((e) => {
    if (e.code !== 'ENOENT') throw e;
  });
  if (info && !info.isFile()) throw Error('tool');
  if (!info || info.size !== 78977777 || digest(await fs.readFile(file)) !== executableHash) {
    const data = await request(
      source,
      {
        signal: AbortSignal.any([signal, AbortSignal.timeout(180000)]),
      },
      34 * 1024 * 1024,
      onProgress
    );
    signal.throwIfAborted();
    if (digest(data) !== archiveHash) throw Error('integrity');
    // Only inflate the pinned archive's first entry in memory. Never extract
    // archive paths to disk and never rely on the system's unzip executable.
    const nameLength = data.readUInt16LE(26);
    const offset = 30 + nameLength + data.readUInt16LE(28);
    if (
      data.readUInt32LE(0) !== 0x04034b50 ||
      data.readUInt16LE(8) !== 8 ||
      data.subarray(30, 30 + nameLength).toString() !== 'DepotDownloader'
    )
      throw Error('integrity');
    const binary = await inflate(data.subarray(offset, offset + data.readUInt32LE(18)), {
      maxOutputLength: 80000000,
    });
    if (digest(binary) !== executableHash) throw Error('integrity');
    signal.throwIfAborted();
    await save(file, binary);
  }
  await fs.chmod(file, 0o700);
  return file;
}

// The CLI prints a square QR matrix, two characters per module, including
// four blank rows on each side. Do not trim whitespace or forward any raw text.
function depotOutput(report, onManifest = () => {}, rejectLogin = () => {}) {
  let rows,
    side,
    processing,
    pending = '',
    success = false,
    failure,
    authenticated = false;
  function line(value) {
    if (
      !authenticated &&
      /^(?:Access token was rejected|This account is protected by Steam Guard|Enter account password for |Please enter (?:your 2 factor|the authentication) code)/i.test(
        value
      )
    )
      rejectLogin();
    if (value.trimEnd().endsWith('Use the Steam Mobile App to sign in with this QR code:')) {
      rows = [];
      side = 0;
      report({ phase: 'connecting' });
      return;
    }
    if (rows) {
      if (!side) side = value.length / 2;
      if (
        side < 29 ||
        side > 185 ||
        side % 4 !== 1 ||
        value.length !== side * 2 ||
        !/^(?: {2}|██)+$/.test(value)
      ) {
        rows = undefined;
        failure = 'qr';
        return;
      }
      let row = '';
      for (let i = 0; i < value.length; i += 2) row += value[i] === '█' ? '1' : '0';
      rows.push(row);
      if (rows.length === side) {
        if (
          rows.some((r) => !/^0000[01]+0000$/.test(r)) ||
          rows
            .slice(0, 4)
            .concat(rows.slice(-4))
            .some((r) => r.includes('1')) ||
          !rows[4].startsWith('00001111111')
        )
          failure = 'qr';
        else report({ phase: 'qr', rows });
        rows = undefined;
      }
      return;
    }
    if (/does not have access|not available from this account|AccessDenied|No valid depot key/i.test(value))
      failure = 'access';
    if (/No depots|no matching depots|No valid depots|Couldn't find any depots to download/i.test(value))
      failure = 'os';
    if (/No space left on device|not enough space|disk full/i.test(value)) failure = 'space';
    if (
      /Unable to login|InvalidLoginAuthCode|Expired|AccountLogonDenied|authentication session timed out/i.test(
        value
      )
    )
      failure = 'login';
    if (
      /Using Steam3 suggested CellID|^Using app branch|^Processing depot \d+|^Downloading depot \d+/.test(
        value
      ) &&
      !authenticated
    ) {
      authenticated = true;
      report({ phase: 'preparing' });
    }
    const preparing = value.match(/^Processing depot ([1-9]\d{0,9})\s*$/);
    if (preparing) processing = Number(preparing[1]);
    const manifest = value.match(/^Manifest ([1-9]\d{0,19}) \(/);
    if (processing && manifest) {
      onManifest(processing, manifest[1]);
      processing = undefined;
    }
    const depot = value.match(/^Downloading depot ([1-9]\d{0,9})\s*$/);
    if (depot) report({ phase: 'downloading', depot: Number(depot[1]) });
    const progress = value.match(/^\s*(\d{1,3}(?:[.,]\d{1,2})?)% /);
    if (progress)
      report({ phase: 'downloading', percent: Math.min(100, Number(progress[1].replace(',', '.'))) });
    if (/^Depot \d+ - Downloaded \d+ bytes \(\d+ bytes uncompressed\)$/.test(value))
      report({ phase: 'downloading', percent: 100 });
    if (/^Total downloaded: \d+ bytes \(\d+ bytes uncompressed\) from [1-9]\d* depots/.test(value))
      success = true;
    if (/^App \d+ was not completely downloaded/.test(value)) failure = 'incomplete';
  }
  return {
    push(text) {
      const chunks = (pending + text).split(/\r?\n/);
      pending = chunks.pop().slice(0, 4096);
      for (const chunk of chunks) line(chunk);
      // Password prompts do not end in a newline. Never supply a password
      // or let an unattended helper loop on a closed stdin.
      if (!authenticated && /^Enter account password for /i.test(pending)) rejectLogin();
    },
    finish(code) {
      if (pending) line(pending);
      pending = '';
      rows = undefined;
      if (code !== 0 || !success) throw Error(failure || 'download');
    },
  };
}

async function downloadDepot({
  directory,
  id,
  platform,
  target,
  signal,
  report,
  login,
  remember = false,
  provision = depotTool,
}) {
  if (!validId(id) || !['linux', 'windows'].includes(platform) || !path.isAbsolute(target))
    throw Error('options');
  signal.throwIfAborted();
  report({ phase: 'tool' });
  const rate = rollingRate();
  const progress = (received, total) => {
    if (!signal.aborted)
      report({
        phase: 'tool',
        percent: total ? (received * 100) / total : undefined,
        ...measurements(received, total, rate(received, performance.now())),
      });
  };
  const program = await provision(directory, signal, fetchBytes, progress).catch((error) => {
    throw Error(error.message === 'integrity' ? 'integrity' : 'tool');
  });
  signal.throwIfAborted();
  const session = login?.begin(remember);
  try {
    return await attempt(session);
  } catch (error) {
    if (!session?.hasSaved || error.message !== 'expired-login' || signal.aborted || !session.valid())
      throw error;
    // Repeat a rejected sign-in once via QR. Network errors and interrupted
    // transfers must never start a second download or forget working logins.
    await login.forget();
    signal.throwIfAborted();
    return attempt(login.begin(remember));
  }
  async function attempt(session) {
    const base = session?.base || login?.temporaryBase();
    const temp = await fs.mkdtemp(base ? path.join(base, 'winerift-login-') : path.join(directory, 'login-'));
    let saving;
    try {
      const name = session?.hasSaved ? await session.restore(temp) : undefined;
      const auth = name
        ? ['-username', name, '-remember-password']
        : session?.valid()
          ? ['-qr', '-remember-password']
          : ['-qr'];
      report({ phase: 'connecting' });
      await new Promise((resolve, reject) => {
        signal.throwIfAborted();
        const child = spawn(
          program,
          [
            '-app',
            String(id),
            '-os',
            platform,
            ...auth,
            '-loginid',
            String(randomInt(1, 0xffffffff)),
            '-dir',
            target,
            '-validate',
          ],
          {
            cwd: temp,
            detached: true,
            shell: false,
            stdio: ['ignore', 'pipe', 'ignore'],
            env: {
              HOME: temp,
              TMPDIR: temp,
              XDG_CONFIG_HOME: temp,
              XDG_DATA_HOME: temp,
              XDG_CACHE_HOME: temp,
              PATH: '/usr/bin:/bin',
              LANG: 'C.UTF-8',
              DOTNET_CLI_TELEMETRY_OPTOUT: '1',
            },
          }
        );
        let timedOut = false,
          rejected = false,
          ready = false,
          failed = false;
        const stop = () => {
          if (child.pid && child.exitCode === null && !child.signalCode) {
            try {
              process.kill(-child.pid, 'SIGKILL');
            } catch {
              child.kill('SIGKILL');
            }
          }
        };
        const timeout = () => {
          timedOut = true;
          stop();
        };
        let timer = setTimeout(timeout, 240000);
        signal.addEventListener('abort', stop, { once: true });
        const meter = depotProgress({
          target,
          pid: child.pid,
          report: (status) => {
            if (!signal.aborted) report(status);
          },
        });
        const sampling = setInterval(meter.sample, 500);
        const output = depotOutput(
          (status) => {
            if (!ready && ['preparing', 'downloading'].includes(status.phase)) {
              ready = true;
              if (session?.valid() && !name && !rejected && !signal.aborted)
                saving = session.rememberProfile(temp);
              clearTimeout(timer);
              timer = setTimeout(timeout, 86400000);
            }
            if (!signal.aborted) meter.update(status);
          },
          meter.manifest,
          () => {
            if (!ready && !rejected) {
              rejected = true;
              stop();
            }
          }
        );
        child.stdout.setEncoding('utf8');
        child.stdout.on('data', (chunk) => output.push(chunk));
        child.once('error', () => {
          failed = true;
        });
        child.once('close', (code) => {
          clearTimeout(timer);
          clearInterval(sampling);
          meter.close();
          signal.removeEventListener('abort', stop);
          try {
            if (failed) throw Error('tool');
            if (rejected) throw Error(name ? 'expired-login' : 'login');
            if (timedOut) throw Error(ready ? 'download' : 'login');
            signal.throwIfAborted();
            output.finish(code);
            resolve();
          } catch (error) {
            reject(error);
          }
        });
      });
    } finally {
      await saving;
      await fs.rm(temp, { recursive: true, force: true });
    }
  }
}
module.exports = { depotTool, depotOutput, downloadDepot };
