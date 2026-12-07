import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createProjectMemoryStore} from '../backend/projectMemoryStore.js';
import {withPrivateBoundary} from '../backend/privacyBoundary.js';

const note=()=>({text:'PUBLIC_NOTE_CONTENT_NOT_A_PROJECT_NAME',approved:true,
  source:{label:'PUBLIC source label',excerpt:'PUBLIC_SOURCE_CONTENT_NOT_A_PROJECT_NAME'}});
const code=value=>error=>error.code===value&&error.message===value;
function fixture(t,filesystem=fs) {
  const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-project-catalog-store-'));
  t.after(()=>fs.rmSync(temporary,{recursive:true,force:true}));
  const root=path.join(temporary,'records');
  return {temporary,root,store:createProjectMemoryStore({rootDir:root,fs:filesystem})};
}
function disk(root) {
  if(!fs.existsSync(root))return null;
  return fs.readdirSync(root).sort().map(name=>{
    const file=path.join(root,name),stat=fs.lstatSync(file);
    return [name,stat.mode,stat.nlink,stat.isSymbolicLink()?fs.readlinkSync(file):fs.readFileSync(file).toString('base64')];
  });
}

test('missing and metadata-only catalogs are empty and read-only',async t=>{
  const filesystem=Object.create(fs);let writes=0;
  for(const key of ['mkdirSync','writeFileSync','renameSync','unlinkSync','fsyncSync'])filesystem[key]=(...args)=>{writes++;return fs[key](...args);};
  const f=fixture(t,filesystem);
  assert.deepEqual(await f.store.listProjects(),[]);assert.equal(fs.existsSync(f.root),false);assert.equal(writes,0);
  const saved=await f.store.put('public-disabled',note(),null);await f.store.disable('public-disabled',saved.revision);
  const before=disk(f.root);writes=0;
  assert.deepEqual(await f.store.listProjects(),[]);assert.deepEqual(disk(f.root),before);assert.equal(writes,0);
});

test('cold catalog returns fresh sorted canonical IDs, including empty generations but excluding disabled ones',async t=>{
  const f=fixture(t),longId='a'+'x'.repeat(47);
  for(const id of ['z-public','a_public','a-public',longId])await f.store.put(id,note(),null);
  const empty=await f.store.put('empty-public',note(),null);await f.store.remove('empty-public',empty.notes[0].id,empty.revision);
  const removed=await f.store.put('disabled-public',note(),null);await f.store.disable('disabled-public',removed.revision);
  const before=disk(f.root),cold=createProjectMemoryStore({rootDir:f.root});
  const ids=await cold.listProjects();assert.deepEqual(ids,['a-public','a_public',longId,'empty-public','z-public']);
  assert.doesNotMatch(JSON.stringify(ids),/PUBLIC_NOTE|PUBLIC_SOURCE|revision|storeId|records/);
  ids.push('invented-public');assert.equal((await cold.listProjects()).length,5);assert.deepEqual(disk(f.root),before);
});

test('catalog includes all16 maximum-length IDs and refuses a seventeenth generation whole without repair',async t=>{
  const f=fixture(t),ids=Array.from({length:16},(_,i)=>'p'+String(i).padStart(2,'0')+'x'.repeat(45));
  for(const id of ids)await f.store.put(id,note(),null);
  assert.deepEqual(await f.store.listProjects(),ids);
  await assert.rejects(f.store.put('seventeenth-public',note(),null),code('MEMORY_QUOTA_EXCEEDED'));
  const extra=JSON.parse(fs.readFileSync(path.join(f.root,'project-'+ids[0]+'.json'),'utf8'));extra.projectId='seventeenth-public';
  fs.writeFileSync(path.join(f.root,'project-seventeenth-public.json'),JSON.stringify(extra),{mode:0o600});
  const before=disk(f.root);await assert.rejects(f.store.listProjects(),code('MEMORY_STORAGE_CORRUPT'));assert.deepEqual(disk(f.root),before);
});

test('unrelated project corruption and allocator failures reject the complete catalog without writes',async t=>{
  for(const kind of ['json','source-hash','allocator','missing-allocator'])await t.test(kind,async t=>{
    const f=fixture(t);await f.store.put('first-public',note(),null);await f.store.put('other-public',note(),null);
    const project=path.join(f.root,'project-other-public.json'),metadata=path.join(f.root,'store.json');
    if(kind==='json')fs.writeFileSync(project,'PUBLIC_RAW_CORRUPTION_MUST_NOT_ESCAPE');
    if(kind==='source-hash'){const data=JSON.parse(fs.readFileSync(project));data.notes[0].source.excerpt='PUBLIC changed';fs.writeFileSync(project,JSON.stringify(data));}
    if(kind==='allocator'){const data=JSON.parse(fs.readFileSync(metadata));data.nextSequence=1;fs.writeFileSync(metadata,JSON.stringify(data));}
    if(kind==='missing-allocator')fs.unlinkSync(metadata);
    const before=disk(f.root);await assert.rejects(f.store.listProjects(),code('MEMORY_STORAGE_CORRUPT'));assert.deepEqual(disk(f.root),before);
  });
});

test('ordinary catalog preserves stage, lock, link, mode and total-quota refusals without deleting evidence',async t=>{
  for(const kind of ['stage','lock','unexpected','symlink','hardlink','mode','total'])await t.test(kind,async t=>{
    const f=fixture(t);await f.store.put('public-project',note(),null);
    const file=path.join(f.root,'project-public-project.json');let wanted='MEMORY_STORAGE_UNSAFE';
    if(kind==='stage'||kind==='lock'){fs.writeFileSync(path.join(f.root,kind==='stage'?'.stage':'.mutation-lock'),'PUBLIC evidence',{mode:0o600});wanted='MEMORY_RECOVERY_REQUIRED';}
    if(kind==='unexpected')fs.writeFileSync(path.join(f.root,'PUBLIC_UNKNOWN_FILE'),'PUBLIC evidence',{mode:0o600});
    if(kind==='symlink'){fs.renameSync(file,path.join(f.temporary,'public-target'));fs.symlinkSync(path.join(f.temporary,'public-target'),file);}
    if(kind==='hardlink')fs.linkSync(file,path.join(f.temporary,'public-linked'));
    if(kind==='mode')fs.chmodSync(file,0o644);
    if(kind==='total'){fs.writeFileSync(file,Buffer.alloc(2097153));wanted='MEMORY_QUOTA_EXCEEDED';}
    const before=disk(f.root);await assert.rejects(f.store.listProjects(),code(wanted));assert.deepEqual(disk(f.root),before);
  });
});

test('catalog follows same-root mutation ordering across store instances',async t=>{
  const f=fixture(t),other=createProjectMemoryStore({rootDir:f.root});
  const saving=f.store.put('public-project',note(),null),listing=other.listProjects();
  const saved=await saving;assert.deepEqual(await listing,['public-project']);
  const removing=f.store.disable('public-project',saved.revision),after=other.listProjects();
  await removing;assert.deepEqual(await after,[]);
});

test('ordinary catalog honors owned and foreign recall leases and reserved cleanup queue slot',async t=>{
  const f=fixture(t);await f.store.put('public-project',note(),null);
  const lease=await f.store.acquireRecallLease(),other=createProjectMemoryStore({rootDir:f.root}),before=disk(f.root);
  assert.deepEqual(await f.store.listProjects(),['public-project']);
  await assert.rejects(other.listProjects(),code('MEMORY_STORE_BUSY'));assert.deepEqual(disk(f.root),before);
  const pending=Array.from({length:32},()=>f.store.listProjects()),closing=lease.release();
  const results=await Promise.allSettled(pending);await closing;
  assert.equal(results.filter(x=>x.status==='fulfilled').length,31);
  assert.ok(results.filter(x=>x.status==='rejected').every(x=>x.reason.code==='MEMORY_STORE_BUSY'));
  assert.equal(fs.existsSync(path.join(f.root,'.recall-owner')),false);assert.deepEqual(await other.listProjects(),['public-project']);
});

test('private catalog refuses before any injected filesystem operation',async t=>{
  let calls=0;const filesystem=new Proxy(fs,{get(target,key){const value=target[key];return typeof value==='function'?(...args)=>{calls++;return value(...args);}:value;}});
  const f=fixture(t,filesystem);
  await assert.rejects(withPrivateBoundary(()=>f.store.listProjects()),code('MEMORY_PRIVATE_FORBIDDEN'));
  assert.equal(calls,0);assert.equal(fs.existsSync(f.root),false);
});
