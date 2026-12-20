const fs = require('node:fs/promises');
const { createReadStream } = require('node:fs');
const { createHash, randomUUID } = require('node:crypto');
const path = require('node:path');
const { overlaps } = require('./safety.cjs');
const { inspectLaunchScript } = require('./script-profile.cjs');

const hash = (value) => createHash('sha256').update(value).digest('hex');
const inside = (root, file) => file.startsWith(root + path.sep);
const unsafe = () => new Error('Niebezpieczna ścieżka zapisu lub dowiązanie.');
const corrupt = () => new Error('Kopia jest niekompletna lub uszkodzona.');
async function stat(file) {
  try {
    return await fs.lstat(file);
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
}
async function digest(file) {
  const h = createHash('sha256');
  for await (const chunk of createReadStream(file, {
    flags: fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW,
  }))
    h.update(chunk);
  return h.digest('hex');
}
async function free(dir, bytes) {
  const disk = await fs.statfs(dir);
  if (disk.bavail * disk.bsize < bytes + 1048576)
    throw new Error('Brak miejsca na bezpieczne skopiowanie zapisów.');
}
async function directory(dir) {
  if (
    !path.isAbsolute(dir) ||
    path.resolve(dir) !== dir ||
    dir === '/' ||
    (await fs.realpath(dir)) !== dir ||
    !(await fs.lstat(dir)).isDirectory()
  )
    throw unsafe();
}
async function roots(game, home) {
  const result = [];
  const add = (dir, mode) => {
    if (dir) result.push({ dir: path.resolve(dir), mode });
  };
  let prefix = game.protonCompatDataPath ? path.join(game.protonCompatDataPath, 'pfx') : game.winePrefix;
  let exe = game.executable;
  if (game.launchScript) {
    const script = await fs.realpath(game.launchScript);
    if (!inside(path.join(home, '.local/bin'), script) || (await fs.stat(script)).size > 256000)
      throw unsafe();
    const text = await fs.readFile(script, 'utf8');
    const profile = inspectLaunchScript(text);
    if (profile.gameHome && text.includes('--private="$game_home"')) {
      const compat = text.match(/STEAM_COMPAT_DATA_PATH="\$HOME\/([\w-]+)"/)?.[1];
      prefix = path.join(profile.gameHome, compat ? compat + '/pfx' : 'prefix');
      add(path.join(profile.gameHome, 'game'), 'game');
      exe = profile.executablePathHint;
      if (exe) {
        const real = await fs.realpath(exe).catch(() => null);
        if (real && inside(profile.gameHome, real)) exe = real;
      }
    }
  }
  if (prefix) add(path.join(prefix, 'drive_c/users'), 'profile');
  if (exe) {
    add(path.dirname(exe), 'game');
    const binary = await require('./unreal-exe.cjs').gameBinary(exe);
    if (/[/]Binaries[/]Win(32|64)[/][^/]+-Win(32|64)-Shipping[.]exe$/i.test(binary)) {
      const project = path.resolve(path.dirname(binary), '../..');
      // Scan the project, not the bootstrap directory containing other games.
      if (project !== '/' && project !== home) add(project, 'unreal');
    }
  }
  if (game.installDir && !prefix) add(game.installDir, 'game');
  return result;
}

function createSaveStore(userData, home) {
  const vault = path.join(userData, 'save-backups');
  const setting = (id) => path.join(vault, hash(id) + '.folder');
  const location = (id) => {
    if (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id)) throw corrupt();
    return path.join(vault, id);
  };
  async function init() {
    await fs.mkdir(vault, { recursive: true, mode: 0o700 });
    await directory(vault);
  }
  async function manual(id) {
    try {
      return await fs.readFile(setting(id), 'utf8');
    } catch (e) {
      if (e.code === 'ENOENT') return '';
      throw e;
    }
  }
  async function setFolder(id, dir) {
    await init();
    if (!dir) {
      await fs.rm(setting(id), { force: true });
      return;
    }
    await directory(dir);
    if (overlaps(dir, userData) || dir === home) throw unsafe();
    const tmp = setting(id) + randomUUID();
    await fs.writeFile(tmp, dir, { flag: 'wx', mode: 0o600 });
    await fs.rename(tmp, setting(id));
  }
  async function scan(game) {
    const folder = await manual(game.id);
    const sources = await roots(game, home);
    if (folder) sources.push({ dir: folder, mode: 'manual' });
    const files = new Map();
    const saveDirs = new Set();
    let visited = 0;
    async function walk(dir, mode, depth = 0, saveFolder = false) {
      if (depth > 32) throw unsafe();
      for (const item of await fs.readdir(dir, { withFileTypes: true })) {
        if (++visited > 100000) throw new Error('Za dużo plików do sprawdzenia. Wybierz mniejszy katalog.');
        const file = path.join(dir, item.name);
        if (item.isSymbolicLink()) {
          if (mode === 'manual' || saveFolder) throw unsafe();
          continue;
        }
        if (item.isDirectory()) {
          const saves =
            saveFolder ||
            /^(saves?|savegames?|saved games|save files|savedata|steamsdata|steamdata|profiles?)$/i.test(
              item.name
            );
          if ((mode === 'game' || mode === 'unreal') && saves && !saveFolder) saveDirs.add(file);
          if ((mode === 'game' || mode === 'unreal') && !saves && !/^(saved|userdata|data)$/i.test(item.name))
            continue;
          if (
            mode === 'profile' &&
            /^(temp|cache|code cache|shadercache|crashdumps|node_modules)$/i.test(item.name)
          )
            continue;
          await walk(file, mode, depth + 1, saves);
        } else if (
          item.isFile() &&
          (mode === 'manual' ||
            saveFolder ||
            /\.(sav|save|lsv|timber|savegame|ess|sl2|rpgsave|autosave)(\.bak)?$/i.test(item.name))
        ) {
          if (mode !== 'manual' && /\.(dll|exe|bat|cmd|sh|so|msi)$/i.test(item.name)) continue;
          const info = await fs.lstat(file);
          if (!info.isFile() || (await fs.realpath(file)) !== file) throw unsafe();
          files.set(file, { path: file, size: info.size, mtime: info.mtimeMs });
        }
      }
    }
    for (const { dir, mode } of sources) {
      if (overlaps(dir, userData) || dir === home) throw unsafe();
      if (!(await stat(dir)) && mode !== 'manual') continue;
      await directory(dir);
      await walk(dir, mode);
    }
    return {
      folder,
      saveDirs: [...saveDirs].sort(),
      files: [...files.values()].sort((a, b) => a.path.localeCompare(b.path)),
    };
  }
  async function snapshot(game, reason, files, verifyList = false) {
    if (!files.length) return null;
    await init();
    await free(
      vault,
      files.reduce((n, f) => n + f.size, 0)
    );
    const tmp = await fs.mkdtemp(path.join(vault, '.partial-'));
    try {
      const entries = [];
      const sources = await roots(game, home);
      const selected = await manual(game.id);
      if (selected) sources.push({ mode: 'manual', dir: selected });
      for (const file of files) {
        // Keep each original filename intact, even for identically named slots.
        const group = String(entries.length).padStart(5, '0');
        await fs.mkdir(path.join(tmp, group), { mode: 0o700 });
        const name = path.join(group, path.basename(file.path));
        const dest = path.join(tmp, name);
        if ((await fs.realpath(file.path)) !== file.path) throw unsafe();
        await fs.copyFile(file.path, dest, fs.constants.COPYFILE_EXCL);
        await fs.chmod(dest, 0o600);
        const sha = await digest(dest);
        const current = await fs.lstat(file.path);
        if (
          !current.isFile() ||
          current.size !== file.size ||
          current.mtimeMs !== file.mtime ||
          sha !== (await digest(file.path))
        )
          throw corrupt();
        const source = sources.find((s) => inside(s.dir, file.path));
        if (!source) throw unsafe();
        entries.push({
          ...file,
          name,
          sha,
          mode: source.mode,
          relative: path.relative(source.dir, file.path),
        });
      }
      if (verifyList && JSON.stringify((await scan(game)).files) !== JSON.stringify(files)) throw corrupt();
      const data = JSON.stringify(
        { gameId: game.id, gameName: game.name, created: Date.now(), reason, entries },
        null,
        2
      );
      const id = hash(data);
      await fs.writeFile(path.join(tmp, 'manifest.json'), data, { flag: 'wx', mode: 0o600 });
      await fs.rename(tmp, location(id));
      return id;
    } catch (error) {
      await fs.rm(tmp, { recursive: true, force: true });
      throw error;
    }
  }
  async function read(id) {
    const dir = location(id);
    await directory(dir);
    const manifest = path.join(dir, 'manifest.json');
    if (!(await fs.lstat(manifest)).isFile()) throw corrupt();
    const data = await fs.readFile(manifest, 'utf8');
    if (hash(data) !== id) throw corrupt();
    const info = JSON.parse(data);
    if (!Array.isArray(info.entries) || !info.entries.length) throw corrupt();
    return info;
  }
  async function history(gameId) {
    if (!(await stat(vault))) return [];
    await directory(vault);
    const list = [];
    for (const id of await fs.readdir(vault)) {
      if (!/^[a-f0-9]{64}$/.test(id)) continue;
      let info;
      try {
        info = await read(id);
      } catch {
        // A damaged manifest must not hide the remaining restore points.
        if (!gameId)
          list.push({ id, reason: 'damaged', created: 0, count: 0, size: 0, gameName: id.slice(0, 12) });
        continue;
      }
      const { entries, ...meta } = info;
      if (!gameId || meta.gameId === gameId)
        list.push({ id, ...meta, count: entries.length, size: entries.reduce((n, e) => n + e.size, 0) });
    }
    return list.sort((a, b) => b.created - a.created);
  }
  async function backup(game, reason) {
    const { files } = await scan(game);
    return snapshot(game, reason, files, true);
  }
  async function planTransfer(game, id) {
    const info = await read(id);
    const sources = await roots(game, home);
    const selected = await manual(game.id);
    if (selected) sources.push({ mode: 'manual', dir: selected });
    const mapped = new Set();
    const paths = [];
    for (const entry of info.entries) {
      const same = sources.find((s) => inside(s.dir, entry.path));
      const profile = entry.path.split('/drive_c/users/');
      const mode = entry.mode ?? (profile.length === 2 ? 'profile' : undefined);
      const target = sources.find((s) => s.mode === mode);
      const relative = entry.relative ?? (profile.length === 2 ? profile[1] : undefined);
      let file;
      if (same) file = entry.path;
      else if (
        target &&
        relative &&
        !path.isAbsolute(relative) &&
        !relative.split('/').some((p) => !p || p === '.' || p === '..')
      ) {
        file = path.join(target.dir, relative);
      } else if (selected && !entry.mode) file = path.join(selected, path.basename(entry.path));
      if (
        !file ||
        mapped.has(file) ||
        path.basename(file) !== path.basename(entry.name) ||
        overlaps(file, userData)
      )
        throw new Error(
          'Nie można dopasować zapisów. Wskaż wydzielony folder zapisów i sprawdź nazwy plików.'
        );
      if (!selected || !inside(selected, file)) {
        if (
          !/\.(sav|save|lsv|timber|savegame|ess|sl2|rpgsave|autosave)(\.bak)?$/i.test(file) &&
          !file
            .split('/')
            .some((p) =>
              /^(saves?|savegames?|saved games|save files|savedata|steamsdata|steamdata|profiles?)$/i.test(p)
            )
        )
          throw unsafe();
        if (/\.(dll|exe|bat|cmd|sh|so|msi)$/i.test(file)) throw unsafe();
      }
      mapped.add(file);
      paths.push(file);
    }
    return paths;
  }
  async function restore(game, id, transferPaths) {
    const info = await read(id);
    if (transferPaths) {
      const paths = await planTransfer(game, id);
      if (JSON.stringify(transferPaths) !== JSON.stringify(paths)) throw unsafe();
      info.entries.forEach((entry, i) => {
        entry.path = paths[i];
      });
    } else if (info.gameId !== game.id) throw unsafe();
    const { folder, files } = await scan(game);
    const allowed = await roots(game, home);
    if (folder) allowed.push({ dir: folder });
    const staged = [];
    const restored = [];
    const previous = [];
    // Validate every payload before touching any live save.
    for (const entry of info.entries) {
      const root = allowed.find((r) => inside(r.dir, entry.path));
      if (
        !root ||
        path.resolve(entry.path) !== entry.path ||
        !/^\d{5,6}$/.test(path.dirname(entry.name)) ||
        path.basename(entry.name) !== path.basename(entry.path) ||
        overlaps(entry.path, userData)
      )
        throw unsafe();
      await directory(root.dir);
      const src = path.join(location(id), entry.name);
      if (
        (await fs.realpath(src)) !== src ||
        !(await fs.lstat(src)).isFile() ||
        (await digest(src)) !== entry.sha
      )
        throw corrupt();
    }
    try {
      for (const entry of info.entries) {
        const file = entry.path;
        const src = path.join(location(id), entry.name);
        const root = allowed.find((r) => inside(r.dir, file));
        let parent = root.dir;
        for (const part of path.relative(root.dir, path.dirname(file)).split(path.sep).filter(Boolean)) {
          parent = path.join(parent, part);
          if (!(await stat(parent))) await fs.mkdir(parent, { mode: 0o700 });
          await directory(parent);
        }
        const current = await stat(file);
        if (current && (!current.isFile() || !files.some((f) => f.path === file))) throw unsafe();
        await free(path.dirname(file), entry.size);
        const tmp = path.join(path.dirname(file), '.restore-' + randomUUID());
        await fs.copyFile(src, tmp, fs.constants.COPYFILE_EXCL);
        staged.push({ tmp, file, current });
        if ((await digest(tmp)) !== entry.sha) throw corrupt();
      }
      await snapshot(game, 'restore', files);
      for (const item of staged) {
        await directory(path.dirname(item.file));
        const now = await stat(item.file);
        if (now?.ino !== item.current?.ino || now?.ctimeMs !== item.current?.ctimeMs) throw unsafe();
        if (now) {
          const old = path.join(path.dirname(item.file), '.previous-' + randomUUID());
          await fs.rename(item.file, old);
          previous.push({ file: item.file, old });
        }
        await fs.rename(item.tmp, item.file);
        restored.push(item.file);
      }
    } catch (error) {
      const replaced = new Set(previous.map((item) => item.file));
      for (const file of restored.reverse()) if (!replaced.has(file)) await fs.rm(file, { force: true });
      for (const { file, old } of previous.reverse()) await fs.rename(old, file);
      throw error;
    } finally {
      for (const item of staged) await fs.rm(item.tmp, { force: true });
    }
    for (const { old } of previous) await fs.unlink(old);
  }
  return { scan, backup, history, planTransfer, restore, setFolder, read, location };
}
module.exports = { createSaveStore };
