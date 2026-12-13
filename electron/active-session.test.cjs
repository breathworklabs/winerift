const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {recover,identity}=require('./active-session.cjs');

test('restart requires the same live group leader, boot ID and process start time',async t=>{
  const root=await fs.mkdtemp('/tmp/wgm-session-');
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const log=path.join(root,'fixture.log');
  await fs.mkdir(path.join(root,'42'));
  await fs.mkdir(path.join(root,'sys/kernel/random'),{recursive:true});
  await fs.writeFile(path.join(root,'sys/kernel/random/boot_id'),'boot-a\n');
  const writeProc=(state='S',group=42)=>fs.writeFile(path.join(root,'42/stat'),
    '42 (game ) demo) '+state+' 1 '+group+' '+'0 '.repeat(16)+'321 0');
  await writeProc();
  assert.equal(await identity(42,root),'boot-a:321');
  const saved={pid:42,startedAt:Date.now()-1500,key:'boot-a:321',launchSignature:'b'.repeat(64),proton:true};
  const write=patch=>fs.writeFile(log+'.active',JSON.stringify({...saved,...patch}));
  await write();
  assert.equal((await recover(log,root)).protonLog,log);
  for(const patch of [{key:'boot-b:321'},{key:'boot-a:322'},{pid:43},{startedAt:Date.now()+60000}]){
    await write(patch);
    assert.equal(await recover(log,root),null);
    await assert.rejects(fs.stat(log+'.active'),{code:'ENOENT'});
  }
  await writeProc('Z');
  assert.equal(await identity(42,root),null);
  await writeProc('S',43);
  assert.equal(await identity(42,root),null);
});
