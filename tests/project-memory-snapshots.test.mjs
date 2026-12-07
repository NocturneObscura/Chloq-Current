import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createProjectMemoryStore} from '../backend/projectMemoryStore.js';
import {createProjectMemorySnapshots} from '../backend/projectMemorySnapshots.js';
import {InteractionBudgets} from '../backend/interactionBudget.js';
import {elapsedBudget} from '../backend/elapsedBudget.js';
import {withPrivateBoundary} from '../backend/privacyBoundary.js';
import {withProjectMemoryContext,projectMemoryMessages,assertProjectMemoryCurrent} from '../backend/projectMemoryContext.js';

const normal={privateMode:false,privacyToken:null};
const code=expected=>error=>error.code===expected&&error.message===expected;
const note=(text='Public Harbor port is 4317.')=>({text,approved:true,source:{label:'Public brief',reference:'fixture:brief',excerpt:text}});
async function fixture(t,options={}) {
  const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-memory-snapshots-')),root=path.join(temporary,'records');
  let cache,calls=0,now=0;
  const filesystem=Object.create(fs),registry=new InteractionBudgets();
  const store=createProjectMemoryStore({rootDir:root,fs:filesystem,onMutation:event=>cache?.invalidateProject(event.projectId)});
  const saved=await store.put('harbor-demo',note(),null);
  cache=createProjectMemorySnapshots({getStore:()=>{calls++;return store;},...options});
  const authority=(binding=normal)=>registry.create(elapsedBudget(5000,{platform:'test',monotonic:()=>now}),binding);
  t.after(async()=>{await cache.close().catch(()=>{});registry.close();fs.rmSync(temporary,{recursive:true,force:true});});
  return {root,cache,store,filesystem,registry,saved,authority,calls:()=>calls,setTime:value=>{now=value;},
    selection:{enabled:true,projectId:'harbor-demo',revision:saved.revision,noteIds:[saved.notes[0].id]}};
}

test('snapshot binds exact source/revision to original interaction and survives HTTP lease detachment',async t=>{
  const f=await fixture(t),authority=f.authority();
  const created=await f.cache.createForInteraction({selection:f.selection,authority});
  assert.deepEqual(authority.memoryReference,created.reference);
  authority.publish([1]);authority.release();
  const worker=f.registry.claim(authority.identity,normal,1),context=f.cache.resolveForInteraction(worker);
  assert.equal(f.cache.resolveForInteraction(worker,{...created.reference}),context);
  withProjectMemoryContext(context,()=>{
    const messages=projectMemoryMessages([{role:'system',content:'Public system.'},{role:'user',content:'Which port?'}]);
    assert.equal(messages[0].content,'Public system.');assert.ok(messages[1].content.includes('Public Harbor port is 4317.'));
    assert.ok(messages[1].content.includes(f.saved.revision));assert.ok(messages[1].content.includes(f.saved.notes[0].source.id));
  });
  const metadata=f.cache.describeForInteraction(worker);
  assert.equal(metadata.projectId,'harbor-demo');assert.equal(metadata.revision,f.saved.revision);
  assert.equal(metadata.policy,'local_only');assert.ok(metadata.contextBytes<=1024);
  assert.equal(JSON.stringify(metadata).includes('Public Harbor port'),false);
  assert.equal(f.cache.stats().activeSnapshots,1);worker.release();
});

test('private/invalid selection refuses before obtaining a store or writer lease',async t=>{
  const f=await fixture(t);
  for(const selection of [null,{}, {...f.selection,noteIds:[]},{...f.selection,projectId:'../bad'}, {...f.selection,policy:'cloud'},
    {...f.selection,noteIds:[...f.selection.noteIds,...f.selection.noteIds]}])
    await assert.rejects(f.cache.createForInteraction({selection,authority:f.authority()}),code('MEMORY_SELECTION_INVALID'));
  await assert.rejects(withPrivateBoundary(()=>f.cache.createForInteraction({selection:f.selection,authority:f.authority()})),code('MEMORY_PRIVATE_FORBIDDEN'));
  await assert.rejects(f.cache.createForInteraction({selection:f.selection,authority:f.authority({privateMode:true,privacyToken:'public-token'})}),code('MEMORY_PRIVATE_FORBIDDEN'));
  assert.equal(f.calls(),0);assert.equal(fs.existsSync(path.join(f.root,'.recall-owner')),false);
});

test('mixed, standalone, changed and restarted references cannot borrow a snapshot',async t=>{
  const f=await fixture(t),a=f.authority(),created=await f.cache.createForInteraction({selection:f.selection,authority:a});
  a.publish([1]);a.release();const worker=f.registry.claim(a.identity,normal,1);
  assert.throws(()=>f.cache.resolveForInteraction(worker,{snapshotId:'b'.repeat(64)}),code('MEMORY_SNAPSHOT_INVALID'));
  assert.throws(()=>f.cache.resolveForInteraction(worker,{...created.reference,projectId:'other'}),code('MEMORY_SNAPSHOT_INVALID'));
  assert.throws(()=>f.cache.resolveForInteraction(null,created.reference),code('MEMORY_SNAPSHOT_INVALID'));
  const other=f.authority();other.bindMemoryReference(created.reference);
  assert.throws(()=>f.cache.resolveForInteraction(other,created.reference),code('MEMORY_SNAPSHOT_INVALID'));
  const fresh=createProjectMemorySnapshots({getStore:()=>{throw Error('No lookup on restart');}});
  try{assert.throws(()=>fresh.resolveForInteraction(worker,created.reference),code('MEMORY_SNAPSHOT_STALE'));}
  finally{await fresh.close();}
  worker.release();other.release();
});

test('original expiry disposes content and never grants a fresh worker budget',async t=>{
  const f=await fixture(t),a=f.authority();await f.cache.createForInteraction({selection:f.selection,authority:a});
  const context=f.cache.resolveForInteraction(a);a.publish([1]);a.release();f.setTime(5000);
  assert.throws(()=>withProjectMemoryContext(context,()=>{}),code('MEMORY_SNAPSHOT_EXPIRED'));
  assert.equal(a.signal.aborted,true);assert.equal(f.cache.stats().activeSnapshots,0);assert.equal(f.cache.stats().totalBytes,0);
  assert.throws(()=>f.registry.claim(a.identity,normal,1),/DEADLINE/);
  await f.cache.flushReleases();assert.equal(fs.existsSync(path.join(f.root,'.recall-owner')),false);
});

test('successful mutation revokes pending work and cancels original authority before acknowledgement',async t=>{
  const f=await fixture(t),a=f.authority();await f.cache.createForInteraction({selection:f.selection,authority:a});
  const context=f.cache.resolveForInteraction(a);a.publish([1]);a.release();
  let release;const pending=new Promise(resolve=>{release=resolve;});
  const late=withProjectMemoryContext(context,async()=>{await pending;assertProjectMemoryCurrent();return 'A stale result must not publish.';});
  await f.store.put('harbor-demo',note('Public new project constraint.'),f.saved.revision);
  assert.equal(a.signal.aborted,true);assert.equal(f.cache.stats().activeSnapshots,0);
  release();await assert.rejects(late,code('MEMORY_SNAPSHOT_STALE'));
  assert.throws(()=>f.cache.resolveForInteraction(a),code('MEMORY_SNAPSHOT_STALE'));
  await f.cache.flushReleases();assert.equal(fs.existsSync(path.join(f.root,'.recall-owner')),false);
});

test('selection awaiting an old disk read cannot register after a mutation',async t=>{
  const f=await fixture(t),a=f.authority(),read=f.store.readSnapshot;let reached,release;
  const ready=new Promise(resolve=>{reached=resolve;}),pending=new Promise(resolve=>{release=resolve;});
  f.store.readSnapshot=async(...args)=>{const data=await read(...args);reached();await pending;return data;};
  const selecting=f.cache.createForInteraction({selection:f.selection,authority:a});await ready;
  await f.store.put('harbor-demo',note('Public update during selection.'),f.saved.revision);release();
  await assert.rejects(selecting,code('MEMORY_SNAPSHOT_STALE'));assert.equal(a.signal.aborted,true);
  assert.equal(f.cache.stats().activeSnapshots,0);await f.cache.flushReleases();
  assert.equal(fs.existsSync(path.join(f.root,'.recall-owner')),false);
});

test('uncertain published mutation also invalidates and releases snapshots',async t=>{
  const f=await fixture(t),a=f.authority();await f.cache.createForInteraction({selection:f.selection,authority:a});a.publish([1]);a.release();
  let published=false,failures=1;
  f.filesystem.renameSync=(from,to)=>{fs.renameSync(from,to);if(path.basename(to)==='project-harbor-demo.json')published=true;};
  f.filesystem.fsyncSync=fd=>{if(published&&fs.fstatSync(fd).isDirectory()&&failures-->0)throw Error('PUBLIC uncertain publication');return fs.fsyncSync(fd);};
  await assert.rejects(f.store.put('harbor-demo',note('Public uncertain update.'),f.saved.revision),code('MEMORY_COMMIT_UNCERTAIN'));
  assert.equal(a.signal.aborted,true);assert.equal(f.cache.stats().activeSnapshots,0);
  await f.cache.flushReleases();assert.equal(fs.existsSync(path.join(f.root,'.recall-owner')),false);
});

test('capacity refuses new snapshots without evicting a live one',async t=>{
  const f=await fixture(t,{maxSnapshots:1}),a=f.authority();await f.cache.createForInteraction({selection:f.selection,authority:a});
  a.publish([1]);a.release();const original=f.cache.resolveForInteraction(a);
  const refused=f.authority();
  await assert.rejects(f.cache.createForInteraction({selection:f.selection,authority:refused}),code('MEMORY_SNAPSHOT_CAPACITY'));
  assert.equal(refused.signal.aborted,true);assert.throws(()=>refused.publish([1]),/INTERACTION_CANCELLED/);
  assert.equal(f.cache.resolveForInteraction(a),original);assert.equal(f.cache.stats().activeSnapshots,1);
});

test('closed cache cancels a fresh rejected authority while duplicate live bindings remain intact',async t=>{
  const f=await fixture(t),a=f.authority();await f.cache.createForInteraction({selection:f.selection,authority:a});
  await assert.rejects(f.cache.createForInteraction({selection:f.selection,authority:a}),code('MEMORY_SNAPSHOT_INVALID'));
  assert.equal(a.signal.aborted,false);assert.ok(f.cache.resolveForInteraction(a));
  await f.cache.close();const fresh=f.authority();
  await assert.rejects(f.cache.createForInteraction({selection:f.selection,authority:fresh}),code('MEMORY_SNAPSHOT_UNAVAILABLE'));
  assert.equal(fresh.signal.aborted,true);assert.throws(()=>fresh.publish([1]),/INTERACTION_CANCELLED/);
});

test('whole-note reference overflow refuses without truncation or altering stored records',async t=>{
  const f=await fixture(t),large={...note('x'.repeat(900)),source:{label:'Public source',excerpt:'Public short excerpt.'}};
  const current=await f.store.put('harbor-demo',large,f.saved.revision),a=f.authority();
  await assert.rejects(f.cache.createForInteraction({selection:{enabled:true,projectId:'harbor-demo',revision:current.revision,noteIds:[current.notes[1].id]},authority:a}),code('MEMORY_CONTEXT_TOO_LARGE'));
  assert.equal((await f.store.list('harbor-demo')).notes[1].text.length,900);assert.equal(f.cache.stats().activeSnapshots,0);
  await f.cache.flushReleases();assert.equal(fs.existsSync(path.join(f.root,'.recall-owner')),false);
});

test('independent per-envelope and aggregate byte bounds both refuse impossible one-byte capacity',async t=>{
  for(const [options,expected] of [[{maxSnapshotBytes:1},'MEMORY_SNAPSHOT_TOO_LARGE'],[{maxTotalBytes:1},'MEMORY_SNAPSHOT_CAPACITY']]) {
    const f=await fixture(t,options);
    await assert.rejects(f.cache.createForInteraction({selection:f.selection,authority:f.authority()}),code(expected));
    assert.equal(f.cache.stats().activeSnapshots,0);assert.equal(f.cache.stats().totalBytes,0);await f.cache.flushReleases();
  }
});

test('64 simultaneous invalidations drain writer leases without overflowing the32pending store queue',async t=>{
  const f=await fixture(t),authorities=[];
  for(let n=0;n<64;n++) {
    const a=f.authority();await f.cache.createForInteraction({selection:f.selection,authority:a});a.publish([1]);a.release();authorities.push(a);
  }
  assert.equal(f.cache.stats().activeSnapshots,64);
  await f.store.put('harbor-demo',note('Public project-wide change.'),f.saved.revision);
  assert.ok(authorities.every(a=>a.signal.aborted));await f.cache.flushReleases();
  assert.equal(f.cache.stats().activeSnapshots,0);assert.equal(f.cache.stats().cleanupBlocked,false);
  assert.equal(fs.existsSync(path.join(f.root,'.recall-owner')),false);
});

test('failed owned cleanup revokes current work and blocks future recall rather than claiming recovery',async t=>{
  const f=await fixture(t),a=f.authority();await f.cache.createForInteraction({selection:f.selection,authority:a});a.publish([1]);a.release();
  fs.appendFileSync(path.join(f.root,'.recall-owner'),'PUBLIC edited marker');
  assert.throws(()=>f.cache.resolveForInteraction(a),code('MEMORY_SNAPSHOT_UNAVAILABLE'));
  await assert.rejects(f.cache.flushReleases(),code('MEMORY_SNAPSHOT_UNAVAILABLE'));
  assert.equal(f.cache.stats().cleanupBlocked,true);assert.equal(f.cache.stats().activeSnapshots,0);
  const before=f.calls();await assert.rejects(f.cache.createForInteraction({selection:f.selection,authority:f.authority()}),code('MEMORY_SNAPSHOT_UNAVAILABLE'));
  assert.equal(f.calls(),before);assert.equal(fs.existsSync(path.join(f.root,'.recall-owner')),true);
});

test('a read rejecting at original expiry is observed even when prechecks already refuse',async t=>{
  const f=await fixture(t),a=f.authority();
  f.store.readSnapshot=()=>{f.setTime(5000);return Promise.reject(Error('PUBLIC_READ_FAILED_AT_EXPIRY'));};
  await assert.rejects(f.cache.createForInteraction({selection:f.selection,authority:a}),code('MEMORY_SNAPSHOT_EXPIRED'));
  await new Promise(resolve=>setImmediate(resolve));await f.cache.flushReleases();
  assert.equal(a.signal.aborted,true);assert.equal(f.cache.stats().activeSnapshots,0);
  assert.equal(fs.existsSync(path.join(f.root,'.recall-owner')),false);
});

test('expiry during reference binding cleans an unpublished entry and preserves deadline refusal',async t=>{
  const f=await fixture(t),a=f.authority(),bind=a.bindMemoryReference;
  a.bindMemoryReference=reference=>{f.setTime(5000);bind(reference);};
  await assert.rejects(f.cache.createForInteraction({selection:f.selection,authority:a}),code('MEMORY_SNAPSHOT_EXPIRED'));
  await f.cache.flushReleases();assert.equal(f.cache.stats().activeSnapshots,0);assert.equal(f.cache.stats().totalBytes,0);
  assert.equal(fs.existsSync(path.join(f.root,'.recall-owner')),false);
});
