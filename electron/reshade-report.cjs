const fs = require('node:fs/promises');
const path = require('node:path');

const MAX_LOG_BYTES = 8 * 1024 * 1024;
const markerText = 'firejail-game-manager\n';

async function regularFile(file, root) {
  if (!file || !isWithin(root, file)) return null;
  const stat = await fs.lstat(file).catch(() => null);
  if (!stat?.isFile() || stat.isSymbolicLink()) return null;
  const real = await fs.realpath(file).catch(() => null);
  if (!real || !isWithin(root, real)) return null;
  return stat;
}

async function readLocal(file, root, maxBytes = 1024 * 1024) {
  const stat = await regularFile(file, root);
  if (!stat || stat.size > maxBytes) return {stat, text: ''};
  return {stat, text: await fs.readFile(file, 'utf8').catch(() => '')};
}

function parseIni(text) {
  const values = new Map();
  let section = '';
  for (const line of text.split(/\r?\n/)) {
    const header = line.match(/^\s*\[([^\]]+)\]\s*$/);
    if (header) { section = header[1].toLowerCase(); continue; }
    const entry = line.match(/^\s*([^=;#]+?)\s*=\s*(.*?)\s*$/);
    if (entry) values.set(`${section}.${entry[1].trim().toLowerCase()}`, entry[2]);
  }
  return values;
}

function keyCode(values, name) {
  const raw = values.get(name.includes('.') ? name : 'general.' + name);
  if (!raw) return undefined;
  const code = Number(raw.split(',')[0].trim());
  return Number.isInteger(code) && code >= 0 && code <= 255 ? code : undefined;
}

function expectedEffects(presetValues) {
  const techniques = presetValues.get('general.techniques') || presetValues.get('.techniques') || '';
  return [...new Set(techniques.split(',').map(item => item.trim()).filter(Boolean)
    .map(item => (item.includes('@') ? item.slice(item.lastIndexOf('@') + 1) : item).toLowerCase())
    .filter(item => /^[a-z0-9_. -]+\.fx$/.test(item)))];
}

async function readManagedMarker(root) {
  const backup = path.join(root, '.steam-reshade-backup');
  const backupStat = await fs.lstat(backup).catch(() => null);
  if (!backupStat?.isDirectory() || backupStat.isSymbolicLink()) return false;
  const marker = path.join(backup, 'installed');
  const stat = await fs.lstat(marker).catch(() => null);
  if (!stat?.isFile() || stat.isSymbolicLink() || stat.size > 128) return false;
  return (await fs.readFile(marker, 'utf8').catch(() => '')) === markerText;
}

function isWithin(root, target) {
  const rel = path.relative(root, target);
  return rel !== '' && !path.isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${path.sep}`);
}

async function resolvePreset(root, iniValues) {
  const configured = iniValues.get('general.currentpresetpath') || iniValues.get('general.presetpath') || 'ReShadePreset.ini';
  if (configured.includes('\0')) return null;
  const candidate = path.resolve(root, configured.replaceAll('\\', path.sep));
  if (!isWithin(root, candidate)) return null;
  return candidate;
}

async function report(exe) {
  if (typeof exe !== 'string' || !path.isAbsolute(exe) || path.extname(exe).toLowerCase() !== '.exe' || exe.includes('\0')) {
    throw new Error('Nieprawidłowa ścieżka pliku EXE gry.');
  }
  const actualExe = await fs.realpath(exe);
  const exeStat = await fs.stat(actualExe);
  if (!exeStat.isFile()) throw new Error('Plik EXE gry nie jest zwykłym plikiem.');
  const root = path.dirname(actualExe);
  const iniPath = path.join(root, 'ReShade.ini');
  const dllPath = path.join(root, 'dxgi.dll');
  const logPath = path.join(root, 'ReShade.log');
  const [ini, dllStat, log, marker] = await Promise.all([
    readLocal(iniPath, root), regularFile(dllPath, root), readLocal(logPath, root, MAX_LOG_BYTES),
    readManagedMarker(root),
  ]);
  const iniValues = parseIni(ini.text);
  const presetPath = await resolvePreset(root, iniValues);
  const preset = presetPath ? await readLocal(presetPath, root) : {stat: null, text: ''};
  const presetValues = parseIni(preset.text);
  const expected = expectedEffects(presetValues);

  const compiledSet = new Set();
  const errors = [];
  let version;
  let logExe;
  for (const line of log.text.split(/\r?\n/)) {
    const init = line.match(/Initializing crosire's ReShade version ['"]([^'"]+)['"]/i);
    if (init) version = init[1];
    const target = line.match(/Initializing crosire's ReShade version .*? into ['"]([^'"]+\.exe)['"]/i);
    if (target) logExe = target[1];
    const done = line.match(/Successfully compiled ['"]([^'"]+\.fx)['"]/i);
    if (done) compiledSet.add(path.basename(done[1].replaceAll('\\', '/')).toLowerCase());
    if (/\|\s*ERROR\s*\||DXGI_ERROR_[A-Z0-9_]+|Failed to create empty texture resource/i.test(line)) {
      if (errors.length < 100) errors.push(line.slice(0, 1000));
    }
  }
  const compiled = expected.filter(effect => compiledSet.has(effect));
  const logTime = log.stat ? log.stat.mtime.toISOString() : undefined;
  const newestConfigTime = Math.max(ini.stat?.mtimeMs || 0, preset.stat?.mtimeMs || 0, dllStat?.mtimeMs || 0);
  const normalizeWinPath = value => path.win32.normalize(value.replaceAll('/', '\\')).replace(/\\+$/, '').toLowerCase();
  const expectedWinExe = normalizeWinPath(logExe ? path.win32.dirname(logExe) + '\\' + path.basename(actualExe) : actualExe);
  const otherExe = logExe && normalizeWinPath(logExe) !== expectedWinExe;
  const stale = !log.stat || log.stat.size > MAX_LOG_BYTES || (newestConfigTime > log.stat.mtimeMs + 1000) || !!otherExe;
  const managed = marker && !!dllStat;
  const installed = managed || (!!dllStat && !!ini.stat && !!preset.stat);

  return {
    ...(version ? {version} : {}),
    ...(presetPath && preset.stat ? {preset: presetPath} : {}),
    ...(keyCode(iniValues, 'input.keyoverlay') !== undefined ? {overlay: keyCode(iniValues, 'input.keyoverlay')} : keyCode(iniValues, 'general.keyoverlay') !== undefined ? {overlay: keyCode(iniValues, 'general.keyoverlay')} : {}),
    ...(keyCode(iniValues, 'input.keyeffects') !== undefined ? {effects: keyCode(iniValues, 'input.keyeffects')} : keyCode(iniValues, 'general.keyeffects') !== undefined ? {effects: keyCode(iniValues, 'general.keyeffects')} : {}),
    compiled, expected, errors, ...(logTime ? {logTime} : {}), stale, managed, installed,
  };
}

module.exports = { report, parseIni, expectedEffects, MAX_LOG_BYTES };
