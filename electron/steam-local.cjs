// Read-only Steam discovery. A Store match in a Wine profile is not a Steam installation.
const fs = require('node:fs/promises');
const path = require('node:path');
const { homedir } = require('node:os');
const toolIds = new Set([228980, 1070560, 1391110, 1628350, 4183110, 993090, 1493710, 2805730, 3658110]);
const validId = (id) => Number.isInteger(id) && id > 0 && id <= 0xffffffff;
function isGame(appId, name) {
  return (
    validId(appId) &&
    !toolIds.has(appId) &&
    typeof name === 'string' &&
    name.trim().length > 0 &&
    !/^(?:Proton(?: -)? (?:Experimental|Hotfix|Next|\d)|Steam Linux Runtime\b|Steamworks Common Redistributables\b|SteamVR$|Steam Cloud Play\b|Steamworks SDK\b)|\bDedicated Server$/i.test(
      name
    )
  );
}

// Only text KeyValues. Reject incomplete files (Steam may be in the middle of rewriting one).
function readVdf(text) {
  const token = /\s*(?:"((?:[^"\\]|\\.)*)"|(\{|\})|(\/\/[^\n]*))/y;
  const root = Object.create(null),
    stack = [root];
  let key,
    pos = 0;
  while (pos < text.length) {
    token.lastIndex = pos;
    const match = token.exec(text);
    if (!match) {
      if (!text.slice(pos).trim()) break;
      throw Error('Invalid Steam file');
    }
    pos = token.lastIndex;
    if (match[3]) continue;
    const parent = stack.at(-1);
    if (match[2] === '}') {
      if (stack.length === 1 || key !== undefined) throw Error('Invalid Steam section');
      stack.pop();
    } else if (match[2] === '{') {
      if (stack.length >= 32 || key === undefined) throw Error('Invalid Steam nesting');
      stack.push((parent[key] = Object.create(null)));
      key = undefined;
    } else {
      const word = match[1].replace(/\\(["\\])/g, '$1');
      if (key === undefined) key = word.toLowerCase();
      else {
        parent[key] = word;
        key = undefined;
      }
    }
  }
  if (stack.length !== 1 || key !== undefined) throw Error('Incomplete Steam file');
  return root;
}

async function boundedFile(file, max = 2 * 1024 * 1024) {
  const info = await fs.lstat(file);
  if (!info.isFile() || info.size > max) throw Error('Invalid file');
  return fs.readFile(file);
}
async function folders(home) {
  const roots = new Map(),
    clients = new Set();
  for (const base of [
    '.local/share/Steam',
    '.steam/steam',
    '.steam/root',
    '.var/app/com.valvesoftware.Steam/.local/share/Steam',
    '.var/app/com.valvesoftware.Steam/data/Steam',
    'snap/steam/common/.local/share/Steam',
  ]) {
    const real = await fs.realpath(path.join(home, base)).catch(() => null);
    if (!real || clients.has(real)) continue;
    clients.add(real);
    const apps = path.join(real, 'steamapps');
    if (!roots.has(apps)) roots.set(apps, []);
    for (const file of [
      path.join(apps, 'libraryfolders.vdf'),
      path.join(real, 'config/libraryfolders.vdf'),
    ]) {
      try {
        const vdf = readVdf((await boundedFile(file)).toString()).libraryfolders;
        for (const [key, entry] of Object.entries(vdf)) {
          if (!/^\d+$/.test(key)) continue;
          const raw = typeof entry === 'string' ? entry : entry.path;
          if (typeof raw !== 'string' || !path.isAbsolute(raw) || /[\x00-\x1f]/.test(raw)) continue;
          const dir = path.join(await fs.realpath(raw).catch(() => raw), 'steamapps');
          const ids = Object.keys(entry.apps || {})
            .map(Number)
            .filter(validId);
          roots.set(dir, ids);
        }
        break;
      } catch {
        /* Older clients may use the other location. */
      }
    }
  }
  return { roots, clients: [...clients] };
}
function integer(value) {
  const n = Number(value);
  return typeof value === 'string' && /^\d+$/.test(value) && Number.isSafeInteger(n) ? n : undefined;
}
function timestamp(value) {
  const seconds = integer(value);
  return seconds && seconds <= 0xffffffff ? seconds * 1000 : undefined;
}
// Completed installs can retain the counters for an old download. Only expose
// a transfer reported for pending/active work, never infer it from SizeOnDisk.
function transferInfo(data, state, flags) {
  if (!['update', 'updating', 'installing'].includes(state)) return undefined;
  const pending = state === 'update';
  const scheduled = pending ? timestamp(data.scheduledautoupdate) : undefined;
  const total = integer(data.bytestodownload);
  const received = integer(data.bytesdownloaded);
  const paused = !!(flags & 512);
  const transfer = { scheduled, paused };
  if (total && received !== undefined && received <= total && (!pending || received === 0)) {
    transfer.total = total;
    if (!pending) transfer.received = received;
  }
  return transfer;
}
async function manifest(dir, appId) {
  const file = path.join(dir, 'appmanifest_' + appId + '.acf');
  const data = readVdf((await boundedFile(file)).toString()).appstate;
  if (!data || integer(data.appid) !== appId || typeof data.name !== 'string') throw Error('Bad manifest');
  const name = data.name.trim().slice(0, 300);
  if (!isGame(appId, name)) return null;
  const flags = integer(data.stateflags);
  if (flags === undefined || flags > 0xffffffff) throw Error('Unknown Steam state');
  const folder = data.installdir;
  if (
    typeof folder !== 'string' ||
    !folder ||
    /[\\/\x00-\x1f]/.test(folder) ||
    folder === '.' ||
    folder === '..'
  )
    throw Error('Bad Steam folder');
  const install = path.join(dir, 'common', folder);
  const present = await fs.stat(install).then(
    (s) => s.isDirectory(),
    () => false
  );
  // StateFlags is a bit field. 6, for example, is installed AND needs an update.
  const full = !!(flags & 4);
  const downloading = !!(flags & (8 | 256 | 512 | 1024 | 0xf80000));
  if (!full && flags === 1) return null;
  const state =
    flags & (2048 | 32768) || (full && !present)
      ? 'unavailable'
      : !full
        ? downloading || flags & 2
          ? 'installing'
          : 'unavailable'
        : downloading
          ? 'updating'
          : flags & (2 | 32 | 128)
            ? 'update'
            : 'installed';
  const config = data.userconfig || {};
  const proton =
    config.platform_override_source === 'windows' ||
    (await fs.stat(path.join(dir, 'compatdata', String(appId), 'pfx', 'drive_c')).then(
      (s) => s.isDirectory(),
      () => false
    ));
  const runtime = proton ? 'proton' : config.platform_override_source === 'linux' ? 'linux' : undefined;
  return {
    appId,
    name,
    state,
    transfer: transferInfo(data, state, flags),
    runtime,
    playing: !!(flags & 8192) && present,
    lastPlayed: timestamp(data.lastplayed) || 0,
    lastUpdated: present ? timestamp(data.lastupdated) : undefined,
    buildId: present ? integer(data.buildid) || undefined : undefined,
    bytes: present ? integer(data.sizeondisk) : undefined,
    library: path.dirname(dir),
    install: present ? install : undefined,
  };
}

// Only a single local user is unambiguous. Do not discover games from a user's
// history or expose other fields from localconfig.vdf to the renderer.
async function addPlaytime(clients, entries) {
  if (clients.length !== 1 || !entries.size) return;
  const root = path.join(clients[0], 'userdata');
  if ((await fs.realpath(root)) !== root) return;
  const users = (await fs.readdir(root)).filter((name) => /^[1-9][0-9]*$/.test(name));
  if (users.length !== 1) return;
  const file = path.join(root, users[0], 'config', 'localconfig.vdf');
  if ((await fs.realpath(file)) !== file) return;
  const data = readVdf((await boundedFile(file, 4 * 1024 * 1024)).toString());
  const apps = data.userlocalconfigstore?.software?.valve?.steam?.apps;
  if (!apps) return;
  for (const game of entries.values()) {
    if (!game.install || !['installed', 'update', 'updating'].includes(game.state)) continue;
    const minutes = integer(apps[game.appId]?.playtime);
    if (minutes !== undefined && minutes <= 0xffffffff) game.localPlaytimeSeconds = minutes * 60;
  }
}

async function scanSteam(home = homedir(), previous = []) {
  const { roots, clients } = await folders(home);
  const old = new Map(previous.map((row) => [row.appId, row]));
  const entries = new Map(),
    offline = [],
    failed = [];
  function unavailable(appId, dir) {
    if (entries.has(appId) || toolIds.has(appId)) return;
    const entry = old.get(appId);
    if (entry)
      entries.set(appId, {
        ...entry,
        playing: false,
        install: undefined,
        localPlaytimeSeconds: undefined,
        transfer: undefined,
        state: 'unavailable',
      });
    else if (validId(appId))
      entries.set(appId, {
        appId,
        name: 'Steam #' + appId,
        library: path.dirname(dir),
        state: 'unavailable',
      });
  }
  for (const [dir, ids] of roots) {
    let names;
    try {
      names = await fs.readdir(dir);
    } catch {
      offline.push(path.dirname(dir));
      for (const id of ids) unavailable(id, dir);
      continue;
    }
    const manifests = names
      .map((n) => n.match(/^appmanifest_([1-9]\d{0,9})\.acf$/)?.[1])
      .map(Number)
      .filter(validId);
    for (let i = 0; i < manifests.length; i += 12) {
      await Promise.all(
        manifests.slice(i, i + 12).map(async (id) => {
          try {
            const entry = await manifest(dir, id);
            if (entry && (!entries.has(id) || entries.get(id).state === 'unavailable'))
              entries.set(id, entry);
          } catch {
            failed.push(id);
            if (old.has(id)) unavailable(id, dir);
          }
        })
      );
    }
  }
  for (const entry of previous) {
    const dir = path.join(entry.library, 'steamapps');
    if (!roots.has(dir) && !(await fs.stat(dir).catch(() => null))) {
      if (!offline.includes(entry.library)) offline.push(entry.library);
      unavailable(entry.appId, dir);
    }
  }
  // Missing, changing or inaccessible local account data never blocks discovery.
  await addPlaytime(clients, entries).catch(() => {});
  return { games: [...entries.values()].sort((a, b) => a.appId - b.appId), clients, offline, failed };
}

const imageNames = {
  portrait: ['library_600x900', 'library_capsule'],
  header: ['header', 'library_header'],
  hero: ['library_hero'],
};
async function imageData(file) {
  const data = await boundedFile(file, 12 * 1024 * 1024);
  const mime =
    data[0] === 0xff && data[1] === 0xd8
      ? 'jpeg'
      : data.toString('hex', 0, 8) === '89504e470d0a1a0a'
        ? 'png'
        : data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP'
          ? 'webp'
          : data.toString('ascii', 4, 12) === 'ftypavif'
            ? 'avif'
            : null;
  return mime ? 'data:image/' + mime + ';base64,' + data.toString('base64') : null;
}
async function localArt(clients, appId, kind, metadataOnly = false) {
  if (!validId(appId) || !Object.hasOwn(imageNames, kind)) return null;
  for (const client of clients) {
    const cache = path.join(client, 'appcache/librarycache');
    const dir = path.join(cache, String(appId));
    const children = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    const dirs = [
      dir,
      ...children
        .filter((d) => d.isDirectory() && /^[a-f0-9]{40}$/i.test(d.name))
        .slice(0, 32)
        .map((d) => path.join(dir, d.name)),
    ];
    const candidates = [];
    for (const base of dirs) {
      const names = base === dir ? children.map((c) => c.name) : await fs.readdir(base).catch(() => []);
      for (const name of names) {
        const [stem, ext, ...rest] = name.split('.');
        if (!rest.length && imageNames[kind].includes(stem) && /^(?:jpg|jpeg|webp|png|avif)$/.test(ext))
          candidates.push(path.join(base, name));
      }
    }
    for (const name of imageNames[kind]) candidates.push(path.join(cache, appId + '_' + name + '.jpg'));
    for (const file of candidates) {
      try {
        if ((await fs.realpath(file)) !== file) continue;
        if (metadataOnly) {
          const stat = await fs.lstat(file);
          if (stat.isFile() && stat.size <= 12 * 1024 * 1024)
            return { file, stamp: [stat.mtimeMs, stat.size] };
          continue;
        }
        const result = await imageData(file);
        if (result) return result;
      } catch {
        /* Cache entries can disappear during a client update. */
      }
    }
  }
  return null;
}
module.exports = { validId, isGame, readVdf, folders, scanSteam, localArt, imageData };
