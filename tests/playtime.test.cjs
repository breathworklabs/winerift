const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { elapsedSeconds, addPlaytime } = require('../electron/playtime.cjs');

test('elapsed time is whole non-negative seconds', () => {
  assert.equal(elapsedSeconds(1000, 6999), 5);
  assert.equal(elapsedSeconds(7000, 1000), 0);
});

test('playtime accumulates in library and preserves other fields', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'game-time-'));
  const file = path.join(dir, 'library.json');
  await fs.writeFile(file, JSON.stringify({ version: 1, games: [{ id: 'g1', name: 'Game', playtimeSeconds: 30, marker: true }] }));
  assert.equal(await addPlaytime({ file, gameId: 'g1', seconds: 45 }), 75);
  const saved = JSON.parse(await fs.readFile(file, 'utf8'));
  assert.equal(saved.games[0].playtimeSeconds, 75);
  assert.equal(saved.games[0].marker, true);
  await fs.rm(dir, { recursive: true });
});

test('playtime refuses missing games and invalid seconds', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'game-time-'));
  const file = path.join(dir, 'library.json');
  await fs.writeFile(file, JSON.stringify({ version: 1, games: [] }));
  await assert.rejects(addPlaytime({ file, gameId: 'missing', seconds: 1 }), /Nie znaleziono/);
  await assert.rejects(addPlaytime({ file, gameId: 'g', seconds: -1 }), /Nieprawidłowa/);
  await fs.rm(dir, { recursive: true });
});

test('last launch uses active and historic starts, and survives manual time edits',async t=>{
  const {lastLaunch,setPlaytime}=require('../electron/playtime.cjs');
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'recent-game-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const file=path.join(dir,'library.json'),log=path.join(dir,'demo.log');
  await fs.writeFile(file,JSON.stringify({version:1,games:[{id:'demo'}]}));
  await fs.writeFile(log,'abc');
  await fs.writeFile(log+'.json',JSON.stringify({size:3,mtime:(await fs.stat(log)).mtimeMs,seconds:10,startedAt:100}));
  assert.equal(await lastLaunch({},log),100);
  await fs.appendFile(log,'!');
  assert.equal(await lastLaunch({},log),0);
  await addPlaytime({file,gameId:'demo',seconds:45,startedAt:200});
  await setPlaytime({file,gameId:'demo',seconds:600});
  const game=JSON.parse(await fs.readFile(file,'utf8')).games[0];
  assert.equal(await lastLaunch(game,log),200);
  assert.equal(await lastLaunch(game,log,{startedAt:300}),300);
});

test('session history and counter are committed exactly once and survive manual correction',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'wgm-history-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const file=path.join(dir,'library.json');
  await fs.writeFile(file,JSON.stringify({version:1,games:[{id:'g',playtimeSeconds:60}]}));
  const event={file,gameId:'g',seconds:20,startedAt:1000};
  assert.equal(await addPlaytime(event),80);
  assert.equal(await addPlaytime(event),80);
  await require('../electron/playtime.cjs').setPlaytime({...event,seconds:500});
  assert.equal(await addPlaytime({...event,startedAt:32000}),520);
  assert.deepEqual(JSON.parse(await fs.readFile(file,'utf8')).games[0].playSessions,
    [{startedAt:1000,seconds:20},{startedAt:32000,seconds:20}]);
});
