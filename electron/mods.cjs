const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { promisify } = require('node:util');
const exec = promisify(require('node:child_process').execFile);
const { pipeline } = require('node:stream/promises');
const { createReadStream, createWriteStream } = require('node:fs');
const inside = (root, p) => p === root || p.startsWith(root + path.sep);
const overlap = (a, b) => inside(a, b) || inside(b, a);
const key = (s) => s.normalize('NFC').toLowerCase();
const reasons = {
  ENOSPC: 'Brak miejsca na dysku',
  SAVE_IN_GAME:
    'Sprawdź zapisy w katalogu gry. Wskaż osobny folder zapisów i wyłącz mody, które zmieniają jego pliki. Wybierz „Graj bez modów”, aby zachować postęp.',
  root: 'Nie można bezpiecznie wyznaczyć katalogu gry.',
  drive_c: 'Nie można bezpiecznie wyznaczyć katalogu gry.',
  source: 'Wybierz osobny folder moda lub plik ZIP spoza katalogu gry.',
  path: 'Nieprawidłowa ścieżka w paczce.',
  link: 'Paczka zawiera dowiązanie lub plik specjalny.',
  code: 'Paczka zawiera kod wykonywalny.',
  limit: 'Przekroczono limit paczki (2 GiB lub 10 000 wpisów).',
  duplicate: 'Powtórzona ścieżka w paczce.',
  empty: 'Paczka jest pusta.',
  type: 'Nieobsługiwany typ pliku',
  collision: 'Konflikt pliku i katalogu lub dowiązanie',
  ambiguous: 'Niejednoznaczna pisownia ścieżki',
  'EXE changed': 'Katalog gry zmienił się. Sprawdź ścieżkę pliku EXE.',
};
const fail = (detail) => {
  const [code, ...rest] = detail.split(': ');
  throw new Error(
    (Object.hasOwn(reasons, code) ? reasons[code] : 'Mods · ' + code) +
      (rest.length ? ' · ' + rest.join(': ') : '')
  );
};
const missing = (e) => {
  if (e.code !== 'ENOENT') throw e;
  return null;
};
const hash = (id) => createHash('sha256').update(id).digest('hex');
const uuid = (id) => typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id);

function parts(value) {
  if (typeof value !== 'string' || value.length > 512) fail('path');
  if (!value) return [];
  const result = value.split('/');
  for (const p of result)
    if (
      !p ||
      p.startsWith('.') ||
      /[\\:*?"<>|\x00-\x1f]|[ .]$/.test(p) ||
      /^(con|aux|prn|nul|com[0-9]|lpt[0-9])(\.|$)/i.test(p)
    )
      fail('path: ' + p);
  return result;
}
async function rootFor(game, store) {
  if (
    !game?.wizardManaged ||
    game.launchScript ||
    !game.firejail?.enabled ||
    !game.firejail.privateDir ||
    !game.executable
  )
    fail('Firejail');
  const exe = game.executable,
    priv = game.firejail.privateDir;
  if (!path.isAbsolute(exe) || (await fs.realpath(exe)) !== exe || (await fs.realpath(priv)) !== priv)
    fail('EXE');
  let root = path.dirname(exe);
  if (/\/Binaries\/Win64$/i.test(root) && /-Win64-Shipping\.exe$/i.test(exe)) {
    const project = path.resolve(root, '../..');
    const parent = path.dirname(project);
    root = (await fs.stat(path.join(parent, path.basename(project) + '.exe')).catch(missing))
      ? parent
      : project;
  }
  if (
    !path.isAbsolute(priv) ||
    priv === '/' ||
    !path.isAbsolute(root) ||
    (overlap(root, process.env.HOME) && !inside(priv, root))
  )
    fail('root');
  const prefix = game.runtimeKind === 'proton' ? game.protonCompatDataPath : game.winePrefix;
  if (
    !prefix ||
    !inside(priv, prefix) ||
    inside(root, priv) ||
    inside(root, prefix) ||
    overlap(root, store) ||
    root.split('/').length < 4 ||
    /[:,\n]/.test(root)
  )
    fail('root');
  if (inside(priv, root) && !inside(path.join(priv, 'game'), root)) {
    const drive = path.join(prefix, game.runtimeKind === 'proton' ? 'pfx' : '', 'drive_c');
    const rel = path.relative(drive, root);
    if (
      !inside(drive, root) ||
      !rel ||
      /^(users|windows|programdata)(\/|$)/i.test(rel) ||
      /^(games|program files( \(x86\))?)$/i.test(rel)
    )
      fail('drive_c');
  }
  return root;
}

// Case-folding is used for comparison only. Preserve the exact spelling in the game.
async function indexMods(root, mods) {
  const dirs = new Map(),
    seen = new Map(),
    winners = new Map(),
    conflicts = [];
  const summaries = [];
  for (const mod of mods) {
    if (!uuid(mod.id) || !Number.isInteger(mod.strip) || mod.strip < 0 || !Array.isArray(mod.files))
      fail('manifest');
    const paths = [];
    let replaced = 0;
    for (const [index, file] of mod.files.entries()) {
      const src = parts(file.name);
      const components = [...parts(mod.target), ...src.slice(mod.strip)];
      if (src.length <= mod.strip || !components.length) fail('path');
      let dir = root;
      let exists = false;
      for (const [i, part] of components.entries()) {
        const last = i === components.length - 1;
        if (!dirs.has(dir)) {
          const list = (await fs.readdir(dir).catch(missing)) || [];
          const entries = new Map();
          for (const item of list) entries.set(key(item), entries.has(key(item)) ? null : item);
          dirs.set(dir, entries);
        }
        const entries = dirs.get(dir);
        if (entries.get(key(part)) === null) fail('ambiguous: ' + part);
        const actual = entries.get(key(part));
        const target = path.join(dir, actual || part);
        if (actual) {
          const st = await fs.lstat(target);
          if (!(last ? st.isFile() : st.isDirectory())) fail('collision: ' + part);
        }
        exists = !!actual;
        const k = key(target);
        const prior = seen.get(k);
        if (prior && (prior.last !== last || (last && prior.id === mod.id))) fail('collision: ' + part);
        dir = prior?.path || target;
        if (mod.enabled) seen.set(k, { last, path: dir, id: mod.id });
      }
      const name = path.relative(root, dir);
      if (exists) replaced++;
      paths.push({ name, exists });
      if (!mod.enabled) continue;
      const previous = winners.get(key(name));
      if (previous) conflicts.push({ name, loser: previous.title });
      winners.set(key(name), { name, title: mod.name, id: mod.id, index, sha: file.sha });
    }
    const { files, ...info } = mod;
    summaries.push({ ...info, count: files.length, replaced, paths });
  }
  for (const conflict of conflicts) conflict.winner = winners.get(key(conflict.name)).title;
  return { mods: summaries, conflicts, winners };
}

function storeFor(data, home) {
  const store = path.join(data, 'mods');
  const base = (id) => path.join(store, hash(id));
  const manifest = (id) => path.join(base(id), 'manifest.json');
  const pending = new Map();
  async function read(id) {
    const raw = await fs.readFile(manifest(id), 'utf8').catch(missing);
    if (raw === null) return { version: 1, mods: [] };
    const state = JSON.parse(raw);
    if (state.version !== 1 || !Array.isArray(state.mods)) fail('manifest');
    return state;
  }
  async function write(id, state) {
    const tmp = manifest(id) + '.' + randomUUID();
    try {
      await fs.writeFile(tmp, JSON.stringify(state), { flag: 'wx', mode: 0o600, flush: true });
      await fs.rename(tmp, manifest(id));
    } finally {
      await fs.rm(tmp, { force: true });
    }
  }
  async function inspect(game) {
    const state = await read(game.id);
    const root = await rootFor(game, store);
    const previousRoot = state.root && state.root !== root ? state.root : undefined;
    let mods, conflicts, warning;
    try {
      ({ mods, conflicts } = await indexMods(root, state.mods));
    } catch (error) {
      // An update may have changed a target into a directory. Removal must still work.
      warning = error.message;
      conflicts = [];
      mods = state.mods.map(({ files, ...mod }) => ({ ...mod, count: files.length, replaced: 0, paths: [] }));
    }
    const sessions = await listSessions(game.id);
    const pendingSaves = await require('./mod-recovery.cjs').describeSessions(
      sessions,
      root,
      game.firejail.privateDir
    );
    return {
      root,
      previousRoot,
      mods,
      conflicts,
      warning,
      available: await fs.access('/usr/bin/bwrap', fs.constants.X_OK).then(
        () => true,
        () => false
      ),
      sessions,
      pendingSaves,
    };
  }
  async function cancel(id) {
    const mod = pending.get(id);
    if (!mod) return;
    pending.delete(id);
    await fs.rm(path.join(base(id), 'draft-' + mod.id), { recursive: true, force: true });
  }
  async function preview(game, source) {
    const root = await rootFor(game, store);
    const real = await fs.realpath(source);
    if (real !== source || overlap(store, source) || overlap(root, source)) fail('source');
    await cancel(game.id);
    const id = randomUUID(),
      dir = path.join(base(game.id), 'draft-' + id);
    await fs.mkdir(base(game.id), { recursive: true, mode: 0o700 });
    if ((await fs.realpath(base(game.id))) !== base(game.id)) fail('store');
    await fs.mkdir(dir, { mode: 0o700 });
    try {
      const { stdout } = await exec(
        '/usr/bin/python3',
        ['-I', path.join(__dirname, 'mod-import.py'), source, dir],
        { timeout: 180000, maxBuffer: 16 * 1024 * 1024 }
      );
      const files = JSON.parse(stdout);
      const mod = {
        id,
        name: path.basename(source).replace(/\.zip$/i, ''),
        files,
        size: files.reduce((n, f) => n + f.size, 0),
        target: '',
        strip: 0,
        enabled: true,
      };
      const siblings = (await fs.readdir(root)).map(key);
      const first = files[0].name.split('/');
      let maxStrip = 0;
      while (
        maxStrip < first.length - 1 &&
        files.every(
          (f) => f.name.split('/')[maxStrip] === first[maxStrip] && f.name.split('/').length > maxStrip + 1
        )
      )
        maxStrip++;
      for (let n = 0; n <= maxStrip; n++)
        if (siblings.includes(key(first[n]))) {
          mod.strip = n;
          break;
        }
      pending.set(game.id, { ...mod, maxStrip, root });
      return await map(game, mod.strip, '');
    } catch (e) {
      pending.delete(game.id);
      await fs.rm(dir, { recursive: true, force: true });
      fail(e.stderr?.trim() || e.message);
    }
  }
  async function map(game, strip, target) {
    const mod = pending.get(game.id);
    if (
      !mod ||
      mod.root !== (await rootFor(game, store)) ||
      !Number.isInteger(strip) ||
      strip < 0 ||
      strip > mod.maxStrip
    )
      fail('mapping');
    parts(target);
    const state = await read(game.id);
    const result = await indexMods(mod.root, [...state.mods, { ...mod, strip, target }]);
    return {
      ...result.mods.at(-1),
      folders: mod.files[0].name.split('/').slice(0, mod.maxStrip),
      conflicts: result.conflicts,
    };
  }
  async function change(game, action, arg = {}) {
    if (action === 'cancel') {
      await cancel(game.id);
      return;
    }
    const state = await read(game.id);
    const root = await rootFor(game, store);
    const moved = state.root && state.root !== root;
    const mods = state.mods;
    const i = mods.findIndex((m) => m.id === arg.id);
    if (moved && action !== 'remove' && action !== 'rebind' && !(action === 'toggle' && mods[i]?.enabled))
      fail('EXE changed');
    if (action === 'rebind') {
      if (!moved || arg.root !== root || arg.previousRoot !== state.root || arg.confirm !== true)
        fail('EXE changed');
      await indexMods(root, mods);
    } else if (action === 'add') {
      const draft = pending.get(game.id);
      if (!draft || draft.id !== arg.id || arg.confirm !== true) fail('preview');
      await map(game, arg.strip, arg.target);
      const mod = { ...draft };
      delete mod.maxStrip;
      delete mod.root;
      mods.push({
        ...mod,
        strip: arg.strip,
        target: arg.target,
        version: String(arg.version || '').slice(0, 60),
      });
    } else if (i < 0 || !uuid(arg.id)) fail('id');
    else if (action === 'toggle') mods[i].enabled = !mods[i].enabled;
    else if (action === 'remove') mods.splice(i, 1);
    else if (action === 'up' && i > 0) mods.splice(i - 1, 0, ...mods.splice(i, 1));
    else if (action === 'down' && i < mods.length - 1) mods.splice(i + 1, 0, ...mods.splice(i, 1));
    else fail('action');
    if (action !== 'remove' && !(action === 'toggle' && !mods[i].enabled))
      await indexMods(
        root,
        mods.filter((m) => m.enabled)
      );
    const installed = action === 'add' ? path.join(base(game.id), arg.id) : null;
    const draft = action === 'add' ? path.join(base(game.id), 'draft-' + arg.id) : null;
    if (installed) await fs.rename(draft, installed);
    try {
      await write(game.id, {
        version: 1,
        root: mods.length ? (moved && action !== 'rebind' ? state.root : root) : undefined,
        mods,
      });
    } catch (error) {
      if (installed) await fs.rename(installed, draft);
      throw error;
    }
    if (action === 'add') pending.delete(game.id);
    if (action === 'remove') await fs.rm(path.join(base(game.id), arg.id), { recursive: true, force: true });
    return inspect(game);
  }

  const journal = (id) => path.join(base(id), 'sessions');
  async function listSessions(id) {
    const dir = journal(id);
    const items = [];
    for (const name of (await fs.readdir(dir).catch(missing)) || []) {
      if (!/^[a-f0-9-]{36}\.json$/.test(name)) continue;
      const entry = JSON.parse(await fs.readFile(path.join(dir, name), 'utf8'));
      items.push(entry);
    }
    return items.sort((a, b) => b.created - a.created);
  }

  async function prepare(game, scan) {
    const state = await read(game.id);
    if (!state.mods.some((m) => m.enabled)) return null;
    const root = await rootFor(game, store);
    if (root !== state.root) fail('EXE changed');
    const priv = game.firejail.privateDir;
    const cwd = game.workingDir || path.dirname(game.executable);
    if (!inside(root, cwd) || (await fs.realpath(cwd)) !== cwd) fail('workingDir');
    if ((await fs.realpath(priv)) !== priv || /[,:\n]/.test(priv)) fail('root');
    const { stdout } = await exec('/usr/bin/bwrap', ['--help']).catch(() => ({ stdout: '' }));
    if (!stdout.includes('--overlay-src')) fail('bubblewrap --overlay');
    const saves = await scan(game);
    const { winners } = await indexMods(
      root,
      state.mods.filter((m) => m.enabled)
    );
    // Bind only dedicated save directories, never the game root or a mod asset.
    const folders = new Set((saves.saveDirs || []).filter((dir) => inside(root, dir)));
    if (saves.folder && overlap(root, saves.folder)) folders.add(saves.folder);
    const mounts = [];
    for (const dir of [...folders].sort()) {
      if (
        !inside(root, dir) ||
        dir === root ||
        inside(dir, game.executable) ||
        inside(dir, cwd) ||
        (await fs.realpath(dir)) !== dir ||
        !(await fs.lstat(dir)).isDirectory()
      )
        fail('SAVE_IN_GAME');
      if (mounts.some((parent) => inside(parent, dir))) continue;
      const relative = key(path.relative(root, dir));
      for (const name of winners.keys()) if (overlap(relative, name)) fail('SAVE_IN_GAME');
      mounts.push(dir);
    }
    if (saves.files.some((f) => inside(root, f.path) && !mounts.some((dir) => inside(dir, f.path))))
      fail('SAVE_IN_GAME');
    // Firejail --private hides the manager store. Publish only verified winners
    // to an isolated sibling directory, hidden from the game after mounting.
    const local = inside(home, priv);
    const parent = local ? priv : path.dirname(priv);
    if (inside(root, parent) || priv === home) fail('staging');
    const disk = await fs.statfs(parent);
    const bytes = state.mods.filter((m) => m.enabled).reduce((sum, m) => sum + m.size, 0);
    if (disk.bavail * disk.bsize < bytes) fail('ENOSPC');
    const stage = await fs.mkdtemp(path.join(parent, '.wgm-mods-'));
    const id = randomUUID();
    const entry = {
      id,
      stage,
      created: Date.now(),
      root,
      mods: state.mods.filter((m) => m.enabled).map((m) => m.name),
    };
    const lower = path.join(stage, 'assets'),
      upper = path.join(stage, 'writes'),
      work = path.join(stage, 'work');
    try {
      for (const dir of [lower, upper, work]) await fs.mkdir(dir, { mode: 0o700 });
      for (const f of winners.values()) {
        const from = path.join(base(game.id), f.id, String(f.index)),
          dest = path.join(lower, f.name);
        if ((await fs.realpath(from)) !== from || !(await fs.lstat(from)).isFile()) fail('source');
        await fs.mkdir(path.dirname(dest), { recursive: true });
        const digest = createHash('sha256');
        const input = createReadStream(from);
        input.on('data', (chunk) => digest.update(chunk));
        await pipeline(input, createWriteStream(dest, { flags: 'wx', mode: 0o400 }));
        if (digest.digest('hex') !== f.sha) fail('SHA256: ' + f.name);
      }
      await fs.mkdir(journal(game.id), { recursive: true });
      const record = path.join(journal(game.id), id + '.json');
      await fs.writeFile(record + '.tmp', JSON.stringify(entry), { flag: 'wx', mode: 0o600 });
      await fs.rename(record + '.tmp', record);
    } catch (error) {
      await fs.rm(stage, { recursive: true, force: true });
      throw error;
    }
    const target = inside(priv, root) ? path.join(home, path.relative(priv, root)) : root;
    const map = (file) => path.join(target, path.relative(root, file));
    // The mount exists only in bwrap's namespace. There is no host mount
    // to detach, even when the Electron process dies during play.
    // Bubblewrap resolves bind sources on the host side of the overlay.
    const visible = (file) =>
      local && inside(priv, file) ? path.join(home, path.relative(priv, file)) : file;
    const args = [
      '/usr/bin/bwrap',
      '--dev-bind',
      '/',
      '/',
      ...(target !== root && !local ? ['--ro-bind', root, root] : []),
      '--overlay-src',
      visible(root),
      '--overlay-src',
      visible(lower),
      '--overlay',
      visible(upper),
      visible(work),
      target,
      ...mounts.flatMap((dir) => ['--bind', visible(dir), map(dir)]),
      '--tmpfs',
      visible(stage),
      '--chdir',
      map(cwd),
      '--',
    ];
    return { entry, args, executable: map(game.executable), cwd: local ? '/' : parent };
  }

  async function finish(gameId, entry) {
    if (!entry || !uuid(entry.id)) return;
    const { stage } = entry;
    if (!/^\.wgm-mods-[A-Za-z0-9]{6}$/.test(path.basename(stage)) || (await fs.realpath(stage)) !== stage)
      fail('stage');
    const stat = await fs.stat(stage);
    if (stat.uid !== process.getuid() || (stat.mode & 0o077) !== 0) fail('stage');
    // Never recurse through a host mount, including a nested bind mount.
    const mounted = (await fs.readFile('/proc/self/mountinfo', 'utf8')).split('\n').some((line) =>
      inside(
        stage,
        (line.split(' ')[4] || '').replace(/\\([0-7]{3})/g, (_, code) =>
          String.fromCharCode(parseInt(code, 8))
        )
      )
    );
    if (mounted) fail('mount busy');
    const record = path.join(journal(gameId), entry.id + '.json');
    const writes = path.join(stage, 'writes');
    if ((await fs.realpath(writes)) !== writes) fail('writes');
    for (const dir of ['assets', 'work']) {
      const target = path.join(stage, dir);
      if (await fs.lstat(target).catch(missing)) {
        if ((await fs.realpath(target)) !== target) fail('stage');
        await fs.rm(target, { recursive: true, force: true });
      }
    }
    if (!(await fs.readdir(writes)).length) {
      await fs.rmdir(writes);
      await fs.rmdir(stage);
      await fs.unlink(record);
    } else {
      const { stdout } = await exec('/usr/bin/du', ['-sb', '--', writes]);
      const recovery = await require('./mod-recovery.cjs')
        .candidates(writes)
        .catch(() => []);
      await fs.writeFile(
        record + '.tmp',
        JSON.stringify({ ...entry, recovery, bytes: parseInt(stdout, 10) }),
        {
          mode: 0o600,
          flag: 'wx',
        }
      );
      await fs.rename(record + '.tmp', record);
      return (await require('./mod-recovery.cjs')
        .hasChanges(entry, recovery)
        .catch(() => true))
        ? recovery.filter((file) => file.save).length
        : 0;
    }
  }
  async function recover(game) {
    const dir = base(game.id);
    if (!pending.has(game.id) && (await fs.realpath(dir).catch(missing)) === dir) {
      for (const item of await fs.readdir(dir, { withFileTypes: true })) {
        if (item.isDirectory() && item.name.startsWith('draft-') && uuid(item.name.slice(6)))
          await fs.rm(path.join(dir, item.name), { recursive: true, force: true });
      }
    }
    for (const entry of await listSessions(game.id)) {
      if (
        entry.bytes !== undefined ||
        ![path.dirname(game.firejail?.privateDir || ''), game.firejail?.privateDir].includes(
          path.dirname(entry.stage)
        )
      )
        continue;
      await finish(game.id, entry).catch((e) => console.warn('Mods:', e.message));
    }
  }
  async function forgetSession(gameId, id) {
    if (!uuid(id)) fail('id');
    await fs.unlink(path.join(journal(gameId), id + '.json'));
  }
  return {
    location: base,
    forgetSession,
    inspect,
    read,
    preview,
    map,
    change,
    prepare,
    finish,
    recover,
    cancel,
    listSessions,
  };
}
module.exports = { storeFor, rootFor, indexMods };
