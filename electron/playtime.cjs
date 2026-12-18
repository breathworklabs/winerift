const fs = require('node:fs/promises');
const path = require('node:path');

function elapsedSeconds(startedAt, endedAt = Date.now()) {
  if (!Number.isFinite(startedAt) || !Number.isFinite(endedAt) || endedAt < startedAt) return 0;
  return Math.floor((endedAt - startedAt) / 1000);
}

async function updatePlaytime({ file, gameId, seconds, startedAt, replace = false }) {
  if (typeof gameId !== 'string' || !gameId || !Number.isSafeInteger(seconds) || seconds < 0) {
    throw new Error('Nieprawidłowa sesja czasu gry.');
  }
  const parsed = JSON.parse(await fs.readFile(file, 'utf8'));
  if (parsed.version !== 1 || !Array.isArray(parsed.games)) throw new Error('Nieprawidłowa biblioteka gier.');
  const game = parsed.games.find(item => item.id === gameId);
  if (!game) throw new Error('Nie znaleziono gry do zapisania czasu.');
  const current = Number.isSafeInteger(game.playtimeSeconds) && game.playtimeSeconds >= 0 ? game.playtimeSeconds : 0;
  // Commit the counter and its session together. A manual correction only edits the counter.
  if(!replace && Number.isSafeInteger(startedAt) && startedAt>0 && startedAt<=Date.now() && seconds>=2) {
    game.playSessions ??= [];
    if(game.playSessions.some(session=>session.startedAt===startedAt))return current;
    game.playSessions.push({startedAt,seconds});
    game.lastLaunchedAt = Math.max(game.lastLaunchedAt || 0,startedAt);
  }
  game.playtimeSeconds = replace ? seconds : current + seconds;
  const temp = `${file}.${process.pid}.tmp`;
  try {
    await fs.writeFile(temp, JSON.stringify(parsed, null, 2), { mode: 0o600, flush: true });
    await fs.rename(temp, file);
  } catch (error) {
    await fs.rm(temp, {force:true}).catch(() => {});
    throw error;
  }
  return game.playtimeSeconds;
}

const addPlaytime = options => updatePlaytime(options);
const setPlaytime = options => updatePlaytime({ ...options, replace: true });
async function lastLaunch(game,logFile,active) {
  if(active?.startedAt)return active.startedAt;
  if(Number.isSafeInteger(game.lastLaunchedAt) && game.lastLaunchedAt>0 && game.lastLaunchedAt<=Date.now())return game.lastLaunchedAt;
  // Older libraries kept the actual start time only in the exit report.
  try {
    const meta=await fs.lstat(logFile+'.json');
    if(!meta.isFile() || meta.size>4096)return 0;
    const report=JSON.parse(await fs.readFile(logFile+'.json','utf8'));
    const log=await fs.lstat(logFile);
    if(log.isFile() && log.size===report.size && log.mtimeMs===report.mtime &&
       report.seconds>=2 && Number.isSafeInteger(report.startedAt) &&
       report.startedAt>0 && report.startedAt<=Date.now())return report.startedAt;
  } catch { /* No usable session recorded. */ }
  return 0;
}
module.exports = { lastLaunch, elapsedSeconds, addPlaytime, setPlaytime };
