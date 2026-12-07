import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {createProjectMemoryStore} from '../backend/projectMemoryStore.js';
import {withPrivateBoundary} from '../backend/privacyBoundary.js';

const corpus=JSON.parse(fs.readFileSync(new URL('./fixtures/project-memory-cases.json',import.meta.url),'utf8'));
const publicNote=(text=corpus.originalFact)=>({text,approved:true,source:{...corpus.source}});
const code=expected=>error=>error.code===expected&&!error.message.includes('PUBLIC_SECRET_PATH');

test('normal project data cannot overlap the configured model asset tree; private guard still comes first',()=>{
  const previous=process.env.CHLOQ_MODEL_DIR;process.env.CHLOQ_MODEL_DIR='/public/asset-fixture';
  try {
    for(const rootDir of ['/public/asset-fixture','/public/asset-fixture/notes','/public'])
      assert.throws(()=>createProjectMemoryStore({rootDir}),code('MEMORY_STORAGE_UNSAFE'));
    assert.throws(()=>withPrivateBoundary(()=>createProjectMemoryStore({rootDir:'/public/asset-fixture'})),code('MEMORY_PRIVATE_FORBIDDEN'));
  } finally {if(previous===undefined)delete process.env.CHLOQ_MODEL_DIR;else process.env.CHLOQ_MODEL_DIR=previous;}
});
function fixture(t,filesystem=fs) {
  const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-memory-store-'));
  t.after(()=>fs.rmSync(temporary,{recursive:true,force:true}));
  const root=path.join(temporary,'records');
  return {temporary,root,store:createProjectMemoryStore({rootDir:root,fs:filesystem}),
    project:project=>path.join(root,`project-${project}.json`)};
}

test('constructor and missing-project list do not create storage',async t=>{
  const f=fixture(t);assert.equal(fs.existsSync(f.root),false);
  assert.deepEqual(await f.store.list('harbor-demo'),{projectId:'harbor-demo',enabled:false,revision:null,notes:[]});
  assert.equal(fs.existsSync(f.root),false);
});

test('approved exact record/source and restrictive permissions survive a fresh store instance',async t=>{
  const f=fixture(t),saved=await f.store.put('harbor-demo',publicNote(),null);
  const reloaded=await createProjectMemoryStore({rootDir:f.root}).list('harbor-demo');
  assert.deepEqual(reloaded,saved);assert.equal(reloaded.enabled,true);
  assert.equal(reloaded.notes[0].text,corpus.originalFact);
  assert.equal(reloaded.notes[0].source.excerpt,corpus.source.excerpt);
  assert.equal(reloaded.notes[0].source.excerptSha256,crypto.createHash('sha256').update(corpus.source.excerpt).digest('hex'));
  assert.equal(reloaded.notes[0].approved,true);assert.equal(reloaded.notes[0].policy,'local_only');
  assert.equal(fs.statSync(f.root).mode&0o777,0o700);
  for(const name of fs.readdirSync(f.root))assert.equal(fs.statSync(path.join(f.root,name)).mode&0o777,0o600);
});

test('same expected revision commits once across concurrent store instances',async t=>{
  const f=fixture(t),first=await f.store.put('harbor-demo',publicNote(),null);
  const other=createProjectMemoryStore({rootDir:f.root});
  const outcomes=await Promise.allSettled([f.store.put('harbor-demo',publicNote('First concurrent note.'),first.revision),other.put('harbor-demo',publicNote('Second concurrent note.'),first.revision)]);
  assert.equal(outcomes.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(outcomes.find(r=>r.status==='rejected').reason.code,'MEMORY_REVISION_CONFLICT');
  assert.equal((await other.list('harbor-demo')).notes.length,2);
});

test('editing preserves note identity, refreshes source/revision and removes superseded text',async t=>{
  const f=fixture(t),first=await f.store.put('harbor-demo',publicNote(),null),note=first.notes[0];
  const second=await f.store.put('harbor-demo',{...publicNote(corpus.correctedFact),id:note.id,source:{...corpus.source,excerpt:corpus.correctedFact}},first.revision);
  assert.equal(second.notes[0].id,note.id);assert.notEqual(second.revision,first.revision);
  assert.notEqual(second.notes[0].source.id,note.source.id);
  assert.equal(fs.readFileSync(f.project('harbor-demo'),'utf8').includes(corpus.originalFact),false);
  await assert.rejects(f.store.remove('harbor-demo',note.id,first.revision),code('MEMORY_REVISION_CONFLICT'));
});

test('explicit repeats and conflicting approved sources stay distinct and projects stay separate',async t=>{
  const f=fixture(t),a=await f.store.put('harbor-demo',publicNote(),null);
  const b=await f.store.put('harbor-demo',publicNote(),a.revision);
  assert.equal(b.notes.length,2);assert.notEqual(b.notes[0].id,b.notes[1].id);
  await f.store.put('another-project',publicNote('A conflicting fictional port is 9001.'),null);
  assert.equal((await f.store.list('harbor-demo')).notes.length,2);
  assert.equal((await f.store.list('another-project')).notes[0].text,'A conflicting fictional port is 9001.');
});

test('delete and disable remove active source text; recreated identities never reuse acknowledged ones',async t=>{
  const f=fixture(t),first=await f.store.put('store',publicNote(),null);
  const empty=await f.store.remove('store',first.notes[0].id,first.revision);
  assert.equal(empty.notes.length,0);assert.notEqual(empty.revision,first.revision);
  const disabled=await f.store.disable('store',empty.revision);
  assert.deepEqual(disabled,{projectId:'store',enabled:false,revision:null,notes:[]});
  assert.equal(fs.existsSync(f.project('store')),false);
  assert.equal(fs.readFileSync(path.join(f.root,'store.json'),'utf8').includes(corpus.originalFact),false);
  const again=await f.store.put('store',publicNote(),null);
  assert.notEqual(again.notes[0].id,first.notes[0].id);assert.notEqual(again.revision,first.revision);
  await assert.rejects(f.store.put('store',{...publicNote(),id:first.notes[0].id},again.revision),code('MEMORY_NOTE_NOT_FOUND'));
});

test('tombstone pruning does not reset durable identity allocation',async t=>{
  const f=fixture(t),seen=new Set();
  for(let n=0;n<131;n++) {
    const p=await f.store.put('harbor-demo',publicNote(),null);
    assert.equal(seen.has(p.notes[0].id),false);seen.add(p.notes[0].id);
    await f.store.disable('harbor-demo',p.revision);
  }
  const metadata=JSON.parse(fs.readFileSync(path.join(f.root,'store.json'),'utf8'));
  assert.equal(metadata.tombstones.length,128);
  const fresh=await createProjectMemoryStore({rootDir:f.root}).put('harbor-demo',publicNote(),null);
  assert.equal(seen.has(fresh.notes[0].id),false);
});

test('missing approval/source, unknown fields and oversized records refuse without creating a store',async t=>{
  const f=fixture(t);
  for(const note of [{text:'Unapproved',source:corpus.source},{...publicNote(),source:{}},{...publicNote(),cloudAllowed:true}])
    await assert.rejects(f.store.put('harbor-demo',note,null),code('MEMORY_REQUEST_INVALID'));
  await assert.rejects(f.store.put('harbor-demo',{...publicNote('x'.repeat(1024)),source:{...corpus.source,excerpt:'y'.repeat(1024)}},null),code('MEMORY_RECORD_TOO_LARGE'));
  assert.equal(fs.existsSync(f.root),false);
});

test('note and project quotas refuse excess without losing the current generation',async t=>{
  const f=fixture(t);let p=await f.store.put('harbor-demo',publicNote(),null);
  for(let n=1;n<32;n++)p=await f.store.put('harbor-demo',publicNote('Public note '+n),p.revision);
  await assert.rejects(f.store.put('harbor-demo',publicNote(),p.revision),code('MEMORY_QUOTA_EXCEEDED'));
  assert.equal((await f.store.list('harbor-demo')).notes.length,32);
  for(let n=1;n<16;n++)await f.store.put('project-'+n,publicNote(),null);
  await assert.rejects(f.store.put('project-17',publicNote(),null),code('MEMORY_QUOTA_EXCEEDED'));
  assert.equal(fs.existsSync(f.project('project-17')),false);
});

test('traversal and symlink root/ancestor/project refuse without following the target',async t=>{
  const f=fixture(t);
  await assert.rejects(f.store.list('../PUBLIC_SECRET_PATH'),code('MEMORY_REQUEST_INVALID'));
  const target=path.join(f.temporary,'target');fs.mkdirSync(target,{mode:0o700});fs.symlinkSync(target,f.root);
  await assert.rejects(f.store.list('harbor-demo'),code('MEMORY_STORAGE_UNSAFE'));
  assert.deepEqual(fs.readdirSync(target),[]);fs.unlinkSync(f.root);
  const linkedParent=path.join(f.temporary,'linked-parent');fs.symlinkSync(target,linkedParent);
  await assert.rejects(createProjectMemoryStore({rootDir:path.join(linkedParent,'nested')}).list('harbor-demo'),code('MEMORY_STORAGE_UNSAFE'));
  await f.store.put('harbor-demo',publicNote(),null);
  fs.unlinkSync(f.project('harbor-demo'));fs.symlinkSync(path.join(target,'PUBLIC_SECRET_PATH'),f.project('harbor-demo'));
  await assert.rejects(f.store.list('harbor-demo'),code('MEMORY_STORAGE_UNSAFE'));
});

test('corrupt project, missing allocator and regressed high-water refuse without repair',async t=>{
  for(const kind of ['corrupt','missing','regressed']) {
    const f=fixture(t);await f.store.put('harbor-demo',publicNote(),null);
    if(kind==='corrupt')fs.writeFileSync(f.project('harbor-demo'),'PUBLIC_SECRET_PATH not json');
    else if(kind==='missing')fs.unlinkSync(path.join(f.root,'store.json'));
    else {const file=path.join(f.root,'store.json'),m=JSON.parse(fs.readFileSync(file));m.nextSequence=1;fs.writeFileSync(file,JSON.stringify(m));}
    const before=fs.readFileSync(f.project('harbor-demo'));
    await assert.rejects(f.store.list('harbor-demo'),code('MEMORY_STORAGE_CORRUPT'));
    assert.deepEqual(fs.readFileSync(f.project('harbor-demo')),before);
  }
});

test('prepublication allocator/project rename failures retain prior data and future writes recover',async t=>{
  for(const target of ['store.json','project-harbor-demo.json']) {
    const filesystem=Object.create(fs),f=fixture(t,filesystem),first=await f.store.put('harbor-demo',publicNote(),null);
    filesystem.renameSync=(from,to)=>{if(path.basename(to)===target)throw Error('PUBLIC_SECRET_PATH disk failure');return fs.renameSync(from,to);};
    await assert.rejects(f.store.put('harbor-demo',publicNote('Changed after disk failure.'),first.revision),code('MEMORY_STORAGE_UNAVAILABLE'));
    assert.deepEqual(await f.store.list('harbor-demo'),first);
    filesystem.renameSync=fs.renameSync;
    const next=await f.store.put('harbor-demo',publicNote('Recovered normal save.'),first.revision);
    assert.equal(next.notes.length,2);assert.equal(fs.existsSync(path.join(f.root,'.stage')),false);
  }
});

test('directory fsync failure after publication reports uncertainty and requires explicit reconciliation',async t=>{
  const filesystem=Object.create(fs),f=fixture(t,filesystem),first=await f.store.put('harbor-demo',publicNote(),null);
  let published=false;
  filesystem.renameSync=(from,to)=>{fs.renameSync(from,to);if(path.basename(to)==='project-harbor-demo.json')published=true;};
  filesystem.fsyncSync=fd=>{if(published&&fs.fstatSync(fd).isDirectory())throw Error('PUBLIC_SECRET_PATH fsync failure');return fs.fsyncSync(fd);};
  await assert.rejects(f.store.put('harbor-demo',publicNote('Durability uncertain.'),first.revision),code('MEMORY_COMMIT_UNCERTAIN'));
  assert.equal((await createProjectMemoryStore({rootDir:f.root}).list('harbor-demo')).notes.length,2);
});

test('orphan staging/lock and unexpected files refuse without deleting evidence',async t=>{
  for(const name of ['.stage','.mutation-lock','unexpected.txt']) {
    const f=fixture(t);await f.store.put('harbor-demo',publicNote(),null);
    const file=path.join(f.root,name);fs.writeFileSync(file,'PUBLIC evidence',{mode:0o600});
    await assert.rejects(f.store.list('harbor-demo'),error=>['MEMORY_RECOVERY_REQUIRED','MEMORY_STORAGE_UNSAFE'].includes(error.code));
    assert.equal(fs.readFileSync(file,'utf8'),'PUBLIC evidence');
  }
});

test('private scope and private markers refuse before any injected filesystem call',async t=>{
  let calls=0;const filesystem=new Proxy(fs,{get(target,key){const value=target[key];return typeof value==='function'?(...args)=>{calls++;return value(...args);}:value;}});
  const f=fixture(t,filesystem);
  await assert.rejects(Promise.resolve().then(()=>withPrivateBoundary(()=>f.store.list('harbor-demo'))),code('MEMORY_PRIVATE_FORBIDDEN'));
  await assert.rejects(Promise.resolve().then(()=>withPrivateBoundary(()=>createProjectMemoryStore({rootDir:f.root,fs:filesystem}))),code('MEMORY_PRIVATE_FORBIDDEN'));
  for(const note of [{...publicNote(),text:'#private PUBLIC'}, {...publicNote(),source:{...corpus.source,excerpt:'\n#PRIVATE PUBLIC'}}])
    await assert.rejects(f.store.put('harbor-demo',note,null),code('MEMORY_PRIVATE_FORBIDDEN'));
  assert.equal(calls,0);assert.equal(fs.existsSync(f.root),false);
});

test('snapshots require exact project revision and whole selected existing records',async t=>{
  const f=fixture(t),a=await f.store.put('harbor-demo',publicNote(),null);
  const snapshot=await f.store.readSnapshot('harbor-demo',[a.notes[0].id],a.revision);
  assert.equal(snapshot.revision,a.revision);assert.deepEqual(snapshot.notes,a.notes);
  await f.store.put('harbor-demo',publicNote(corpus.correctedFact),a.revision);
  await assert.rejects(f.store.readSnapshot('harbor-demo',[a.notes[0].id],a.revision),code('MEMORY_REVISION_CONFLICT'));
});

test('store roots inside a Git worktree refuse without creating retained content',async t=>{
  const f=fixture(t);fs.writeFileSync(path.join(f.temporary,'.git'),'gitdir: PUBLIC fixture');
  await assert.rejects(f.store.put('harbor-demo',publicNote(),null),code('MEMORY_STORAGE_UNSAFE'));
  assert.equal(fs.existsSync(f.root),false);
});

test('a stored note cannot claim an identity allocated after its own revision',async t=>{
  const f=fixture(t),a=await f.store.put('harbor-demo',publicNote(),null);
  const b=await f.store.put('harbor-demo',publicNote('Another public record.'),a.revision);
  const data=JSON.parse(fs.readFileSync(f.project('harbor-demo'),'utf8'));
  data.notes[0].id='n:'+b.revision;data.notes.splice(1,1);
  fs.writeFileSync(f.project('harbor-demo'),JSON.stringify(data));
  await assert.rejects(f.store.list('harbor-demo'),code('MEMORY_STORAGE_CORRUPT'));
});

test('disable directory-sync failure reports uncertainty after content removal',async t=>{
  const filesystem=Object.create(fs),f=fixture(t,filesystem),a=await f.store.put('harbor-demo',publicNote(),null);
  let removed=false;
  filesystem.unlinkSync=file=>{fs.unlinkSync(file);if(file===f.project('harbor-demo'))removed=true;};
  filesystem.fsyncSync=fd=>{if(removed&&fs.fstatSync(fd).isDirectory())throw Error('PUBLIC_SECRET_PATH sync failure');return fs.fsyncSync(fd);};
  await assert.rejects(f.store.disable('harbor-demo',a.revision),code('MEMORY_COMMIT_UNCERTAIN'));
  assert.equal(fs.existsSync(f.project('harbor-demo')),false);
});

test('present falsy or type-coerced allocator metadata is corrupt even without projects',async t=>{
  const f=fixture(t),a=await f.store.put('harbor-demo',publicNote(),null);
  await f.store.disable('harbor-demo',a.revision);
  const file=path.join(f.root,'store.json'),valid=JSON.parse(fs.readFileSync(file));
  for(const value of [null,false,0,'',{...valid,storeId:[valid.storeId]}]) {
    const corrupt=JSON.stringify(value)+'\n';fs.writeFileSync(file,corrupt);
    await assert.rejects(f.store.list('harbor-demo'),code('MEMORY_STORAGE_CORRUPT'));
    await assert.rejects(f.store.put('harbor-demo',publicNote(),null),code('MEMORY_STORAGE_CORRUPT'));
    assert.equal(fs.readFileSync(file,'utf8'),corrupt);
  }
});

test('an empty credential override still protects the actual default credential directory without I/O',()=>{
  const previous=process.env.CHLOQ_KEYSTORE_DIR;let calls=0;
  const filesystem=new Proxy(fs,{get(target,key){const value=target[key];return typeof value==='function'?(...args)=>{calls++;return value(...args);}:value;}});
  try {
    process.env.CHLOQ_KEYSTORE_DIR='';
    assert.throws(()=>createProjectMemoryStore({rootDir:path.join(os.homedir(),'.chloq','project-memory'),fs:filesystem}),code('MEMORY_STORAGE_UNSAFE'));
    assert.equal(calls,0);
  } finally {if(previous===undefined)delete process.env.CHLOQ_KEYSTORE_DIR;else process.env.CHLOQ_KEYSTORE_DIR=previous;}
});

test('new root directory entry is synced in its parent before allocator publication',async t=>{
  const filesystem=Object.create(fs),f=fixture(t,filesystem),events=[],descriptors=new Map();
  filesystem.mkdirSync=(file,...args)=>{fs.mkdirSync(file,...args);events.push('mkdir:'+file);};
  filesystem.openSync=(file,...args)=>{const fd=fs.openSync(file,...args);descriptors.set(fd,String(file));return fd;};
  filesystem.closeSync=fd=>{descriptors.delete(fd);return fs.closeSync(fd);};
  filesystem.fsyncSync=fd=>{events.push('sync:'+descriptors.get(fd));return fs.fsyncSync(fd);};
  filesystem.renameSync=(from,to)=>{events.push('publish:'+path.basename(to));return fs.renameSync(from,to);};
  await f.store.put('harbor-demo',publicNote(),null);
  const creation=events.indexOf('mkdir:'+f.root),parentSync=events.indexOf('sync:'+f.temporary),publish=events.indexOf('publish:store.json');
  assert.ok(parentSync>creation&&parentSync<publish,JSON.stringify(events));
});

test('new parent-entry sync failure cannot acknowledge or publish a first record',async t=>{
  const filesystem=Object.create(fs),f=fixture(t,filesystem),descriptors=new Map();
  filesystem.openSync=(file,...args)=>{const fd=fs.openSync(file,...args);descriptors.set(fd,String(file));return fd;};
  filesystem.closeSync=fd=>{descriptors.delete(fd);return fs.closeSync(fd);};
  filesystem.fsyncSync=fd=>{if(descriptors.get(fd)===f.temporary)throw Error('PUBLIC_SECRET_PATH parent sync');return fs.fsyncSync(fd);};
  await assert.rejects(f.store.put('harbor-demo',publicNote(),null),code('MEMORY_STORAGE_UNAVAILABLE'));
  // A failed setup left the directory present but its parent entry unconfirmed.
  await assert.rejects(f.store.put('harbor-demo',publicNote(),null),code('MEMORY_STORAGE_UNAVAILABLE'));
  assert.equal(fs.existsSync(path.join(f.root,'store.json')),false);assert.equal(fs.existsSync(f.project('harbor-demo')),false);
});
