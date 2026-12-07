import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createProjectMemoryStore} from '../backend/projectMemoryStore.js';
import {withPrivateBoundary} from '../backend/privacyBoundary.js';

const note=text=>({text,approved:true,source:{label:'Public fixture',excerpt:text}});
const code=value=>error=>error.code===value&&error.message===value;
function fixture(t,options={}) {
  const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-recall-owner-'));t.after(()=>fs.rmSync(temporary,{recursive:true,force:true}));
  const root=path.join(temporary,'records');return {temporary,root,store:createProjectMemoryStore({rootDir:root,...options})};
}

test('recall owner allows the shared store and excludes a second store until all leases release',async t=>{
  const f=fixture(t);await f.store.put('harbor-demo',note('Public original.'),null);
  const first=await f.store.acquireRecallLease(),second=await f.store.acquireRecallLease();
  first.assertCurrent();second.assertCurrent();
  const owner=JSON.parse(fs.readFileSync(path.join(f.root,'.recall-owner'),'utf8'));
  assert.equal(owner.pid,process.pid);assert.match(owner.startTime,/^\d+$/);assert.match(owner.bootId,/^[a-f0-9-]{36}$/i);
  assert.ok(fs.statSync(path.join(f.root,'.recall-owner')).size<=512);
  assert.equal(fs.statSync(path.join(f.root,'.recall-owner')).mode&0o777,0o600);
  const other=createProjectMemoryStore({rootDir:f.root});
  await assert.rejects(other.list('harbor-demo'),code('MEMORY_STORE_BUSY'));
  const current=await f.store.list('harbor-demo');await f.store.put('harbor-demo',note('Public correction.'),current.revision);
  await first.release();await assert.rejects(other.list('harbor-demo'),code('MEMORY_STORE_BUSY'));
  await second.release();await first.release();assert.equal((await other.list('harbor-demo')).notes.length,2);
  assert.equal(fs.existsSync(path.join(f.root,'.recall-owner')),false);
});

test('missing and private recall acquisition never creates a store or ownership file',async t=>{
  const f=fixture(t);await assert.rejects(f.store.acquireRecallLease(),code('MEMORY_NOTE_NOT_FOUND'));
  assert.equal(fs.existsSync(f.root),false);
  await assert.rejects(withPrivateBoundary(()=>f.store.acquireRecallLease()),code('MEMORY_PRIVATE_FORBIDDEN'));
  assert.equal(fs.existsSync(f.root),false);
});

test('foreign or orphan recall owner is refused without deletion or takeover',async t=>{
  const f=fixture(t);await f.store.put('harbor-demo',note('Public original.'),null);
  const file=path.join(f.root,'.recall-owner'),bytes='{"public":"orphan evidence"}\n';fs.writeFileSync(file,bytes,{mode:0o600});
  await assert.rejects(f.store.acquireRecallLease(),code('MEMORY_STORE_BUSY'));
  assert.equal(fs.readFileSync(file,'utf8'),bytes);
});

test('recall release cannot unlink a replacement inode',async t=>{
  const f=fixture(t);await f.store.put('harbor-demo',note('Public original.'),null);
  const lease=await f.store.acquireRecallLease(),file=path.join(f.root,'.recall-owner');
  fs.renameSync(file,path.join(f.temporary,'original-owner'));fs.writeFileSync(file,'PUBLIC replacement',{mode:0o600});
  assert.throws(()=>lease.assertCurrent(),code('MEMORY_RECOVERY_REQUIRED'));
  await assert.rejects(lease.release(),code('MEMORY_RECOVERY_REQUIRED'));
  assert.equal(fs.readFileSync(file,'utf8'),'PUBLIC replacement');
});

test('recall ownership checks refuse private scope and an edited owned marker without reading content',async t=>{
  const f=fixture(t);await f.store.put('harbor-demo',note('Public original.'),null);
  const lease=await f.store.acquireRecallLease();lease.assertCurrent();
  withPrivateBoundary(()=>assert.throws(()=>lease.assertCurrent(),code('MEMORY_PRIVATE_FORBIDDEN')));
  fs.appendFileSync(path.join(f.root,'.recall-owner'),'PUBLIC changed marker');
  assert.throws(()=>lease.assertCurrent(),code('MEMORY_RECOVERY_REQUIRED'));
  await assert.rejects(f.store.list('harbor-demo'),code('MEMORY_RECOVERY_REQUIRED'));
  await assert.rejects(f.store.acquireRecallLease(),code('MEMORY_RECOVERY_REQUIRED'));
});

test('ordinary queue saturation cannot reject the reserved owned-cleanup operation',async t=>{
  const f=fixture(t);await f.store.put('harbor-demo',note('Public original.'),null);
  const lease=await f.store.acquireRecallLease(),reads=Array.from({length:32},()=>f.store.list('harbor-demo'));
  const closing=lease.release().then(()=>({released:true}),error=>({error}));
  const readResults=await Promise.allSettled(reads),result=await closing;
  assert.equal(result.released,true);assert.equal(fs.existsSync(path.join(f.root,'.recall-owner')),false);
  for(const failed of readResults.filter(r=>r.status==='rejected'))assert.equal(failed.reason.code,'MEMORY_STORE_BUSY');
});

test('bounded recall lease count refuses a65th lease and still permits orderly release',async t=>{
  const f=fixture(t);await f.store.put('harbor-demo',note('Public original.'),null);const leases=[];
  for(let n=0;n<64;n++)leases.push(await f.store.acquireRecallLease());
  await assert.rejects(f.store.acquireRecallLease(),code('MEMORY_QUOTA_EXCEEDED'));
  for(const lease of leases)await lease.release();assert.equal(fs.existsSync(path.join(f.root,'.recall-owner')),false);
});

test('publication observer receives content-free committed events before mutation acknowledgement',async t=>{
  const events=[];let f;f=fixture(t,{onMutation:event=>{
    assert.equal(fs.existsSync(path.join(f.root,'.mutation-lock')),true);
    events.push({...event});
  }});
  const first=await f.store.put('harbor-demo',note('Public original.'),null);
  assert.deepEqual(events,[{projectId:'harbor-demo',outcome:'committed'}]);
  const empty=await f.store.remove('harbor-demo',first.notes[0].id,first.revision);
  await f.store.disable('harbor-demo',empty.revision);assert.equal(events.length,3);
  assert.equal(JSON.stringify(events).includes('Public original'),false);
});

test('prepublication failure does not signal a changed project; uncertain publication does',async t=>{
  const filesystem=Object.create(fs),events=[],f=fixture(t,{fs:filesystem,onMutation:event=>{events.push(event);}});
  const first=await f.store.put('harbor-demo',note('Public original.'),null);events.length=0;
  filesystem.renameSync=(from,to)=>{if(path.basename(to)==='project-harbor-demo.json')throw Error('PUBLIC prepublication failure');return fs.renameSync(from,to);};
  await assert.rejects(f.store.put('harbor-demo',note('Public changed.'),first.revision),code('MEMORY_STORAGE_UNAVAILABLE'));assert.deepEqual(events,[]);
  let published=false;
  filesystem.renameSync=(from,to)=>{fs.renameSync(from,to);if(path.basename(to)==='project-harbor-demo.json')published=true;};
  filesystem.fsyncSync=fd=>{if(published&&fs.fstatSync(fd).isDirectory())throw Error('PUBLIC directory sync failure');return fs.fsyncSync(fd);};
  await assert.rejects(f.store.put('harbor-demo',note('Public uncertain.'),first.revision),code('MEMORY_COMMIT_UNCERTAIN'));
  assert.deepEqual(events,[{projectId:'harbor-demo',outcome:'uncertain'}]);
  assert.equal((await f.store.list('harbor-demo')).notes.length,2);
});

test('failed observer never yields a false save acknowledgement or raw error',async t=>{
  const f=fixture(t,{onMutation:()=>{throw Error('PUBLIC_SECRET_PATH observer');}});
  await assert.rejects(f.store.put('harbor-demo',note('Public written before observer failure.'),null),code('MEMORY_COMMIT_UNCERTAIN'));
  assert.equal((await f.store.list('harbor-demo')).notes[0].text,'Public written before observer failure.');
});

test('postpublication cleanup errors cannot hide a changed project from the observer',async t=>{
  for(const target of ['.stage','.mutation-lock']) {
    const filesystem=Object.create(fs),events=[],f=fixture(t,{fs:filesystem,onMutation:event=>{events.push(event);}});
    const first=await f.store.put('harbor-demo',note('Public original.'),null);events.length=0;
    let published=false;
    filesystem.renameSync=(from,to)=>{fs.renameSync(from,to);if(path.basename(to)==='project-harbor-demo.json')published=true;};
    filesystem.lstatSync=(file,...args)=>{if(published&&path.basename(file)===target)throw Object.assign(Error('PUBLIC cleanup failure'),{code:'EIO'});return fs.lstatSync(file,...args);};
    if(target==='.mutation-lock')filesystem.fsyncSync=fd=>{if(published&&fs.fstatSync(fd).isDirectory())throw Error('PUBLIC prior sync uncertainty');return fs.fsyncSync(fd);};
    await assert.rejects(f.store.put('harbor-demo',note('Public published before cleanup failure.'),first.revision),code('MEMORY_COMMIT_UNCERTAIN'));
    assert.deepEqual(events,[{projectId:'harbor-demo',outcome:'uncertain'}]);
    assert.equal(JSON.parse(fs.readFileSync(path.join(f.root,'project-harbor-demo.json'),'utf8')).notes.length,2);
  }
});
