import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {InteractionBudgets} from '../backend/interactionBudget.js';
import {elapsedBudget} from '../backend/elapsedBudget.js';
import {requestCancellation,requestBudgetClock,bindRequestBudget,assertRequestBudget} from '../backend/requestCancellation.js';
const binding={privateMode:false,privacyToken:null};
const fake=()=>{let now=0;return {clock:elapsedBudget(600,{platform:'test',monotonic:()=>now}),set:x=>{now=x;}};};

test('one immutable memory reference binds before publication and survives later worker attachment',()=>{
 const r=new InteractionBudgets(),t=fake();
 try {
  const a=r.create(t.clock,binding),reference={snapshotId:'a'.repeat(64)};
  assert.equal(a.privateMode,false);assert.equal(a.memoryReference,null);
  for(const invalid of [null,{},'a'.repeat(64),{snapshotId:'bad'},{snapshotId:'a'.repeat(64),text:'PUBLIC'}])
   assert.throws(()=>a.bindMemoryReference(invalid),/INVALID_INTERACTION_MEMORY/);
  a.bindMemoryReference(reference);reference.snapshotId='b'.repeat(64);
  assert.deepEqual(a.memoryReference,{snapshotId:'a'.repeat(64)});assert.equal(Object.isFrozen(a.memoryReference),true);
  assert.throws(()=>a.bindMemoryReference({snapshotId:'a'.repeat(64)}),/ALREADY_BOUND/);
  a.publish([1]);a.release();const worker=r.claim(a.identity,binding,1);
  assert.deepEqual(worker.memoryReference,{snapshotId:'a'.repeat(64)});worker.release();
  assert.deepEqual(Object.keys(a.identity).sort(),['handle','scope']);
  r.cancel(a.identity,binding);assert.deepEqual(a.memoryReference,{snapshotId:'a'.repeat(64)});
 } finally {r.close();}
});

test('memory revocation affects only a bound interaction and preserves an earlier stop',()=>{
 const r=new InteractionBudgets(),t=fake(),reference={snapshotId:'a'.repeat(64)};
 try {
  const stale=r.create(t.clock,binding),cancelled=r.create(t.clock,binding),unbound=r.create(t.clock,binding);
  const expiredClock=fake(),expired=r.create(expiredClock.clock,binding);
  for(const lease of [stale,cancelled,expired])lease.bindMemoryReference(reference);
  cancelled.cancel();expiredClock.set(600);
  for(const lease of [stale,cancelled,expired,unbound])lease.invalidateMemoryReference();
  assert.equal(stale.signal.reason.code,'MEMORY_SNAPSHOT_STALE');
  assert.equal(stale.signal.reason.status,409);
  assert.equal(cancelled.signal.reason.code,'INTERACTION_CANCELLED');
  assert.equal(expired.signal.reason.code,'REQUEST_DEADLINE_EXCEEDED');
  assert.equal(expired.signal.reason.status,504);
  assert.equal(unbound.signal.aborted,false);
 } finally {r.close();}
});

test('private or already published interactions cannot acquire a later memory reference',()=>{
 const r=new InteractionBudgets(),t=fake(),reference={snapshotId:'a'.repeat(64)};
 try {
  const privateLease=r.create(t.clock,{privateMode:true,privacyToken:'public-fixture-token'});
  assert.equal(privateLease.privateMode,true);assert.throws(()=>privateLease.bindMemoryReference(reference),/INTERACTION_MEMORY_FORBIDDEN/);privateLease.release();
  const published=r.create(t.clock,binding);published.publish([1]);
  assert.throws(()=>published.bindMemoryReference(reference),/INTERACTION_PLAN_ALREADY_USED/);published.release();
 } finally {r.close();}
});

test('original clock survives response finish; claims and client fields cannot renew it',()=>{
 const r=new InteractionBudgets();const t=fake();
 try{
  const p=r.create(t.clock,binding);p.publish([1,2]);p.release();t.set(300);
  const a=r.claim(p.identity,binding,1);a.release();
  assert.throws(()=>r.claim(p.identity,binding,1),/ALREADY_USED/);
  t.set(599);const b=r.claim(p.identity,binding,2);assert.equal(b.status().remainingMs,1);b.release();
  t.set(600);assert.throws(()=>r.claim(p.identity,binding,2),/DEADLINE/);
  assert.throws(()=>r.claim({...p.identity,remainingMs:180000},binding,1),/INVALID/);
 }finally{r.close();}
});
test('mixed identities/private sessions/restart/unknown metadata fail closed',()=>{
 const r=new InteractionBudgets();const t=fake();
 try{
  const a=r.create(t.clock,binding);a.publish([1]);a.release();
  const b=r.create(t.clock,{privateMode:true,privacyToken:'public-fixture-token-A'});b.publish([1]);b.release();
  for(const id of [null,{}, {handle:a.identity.handle}, {...a.identity,scope:[a.identity.scope]}, {...a.identity,scope:b.identity.scope}])
   assert.throws(()=>r.claim(id,binding,1),/INVALID|SCOPE/);
  assert.throws(()=>r.claim(b.identity,binding,1),/PRIVACY/);
  assert.throws(()=>r.claim(b.identity,{privateMode:true,privacyToken:'public-fixture-token-B'},1),/PRIVACY/);
  const c=r.claim(b.identity,{privateMode:true,privacyToken:'public-fixture-token-A'},1);c.release();
  const restarted=new InteractionBudgets();try{assert.throws(()=>restarted.claim(a.identity,binding,1),/UNKNOWN/);}finally{restarted.close();}
 }finally{r.close();}
});
test('caps never evict live work; distinct IDs with repeated content remain valid',()=>{
 const r=new InteractionBudgets({maxRecords:2,maxActive:1,maxGlobalActive:2});const t=fake();
 try{
  const a=r.create(t.clock,binding);a.publish([1,2]);
  assert.throws(()=>r.claim(a.identity,binding,1),/CAPACITY/);a.release();
  const b=r.create(t.clock,binding);b.publish([1]);b.release();
  assert.throws(()=>r.create(t.clock,binding),/CAPACITY/);
  const x=r.claim(a.identity,binding,1);x.release();const y=r.claim(a.identity,binding,2);y.release();
  assert.throws(()=>r.claim(a.identity,binding,3),/NOT_ISSUED/);
 }finally{r.close();}
});
test('shared attachment cancels siblings but successful response only detaches',()=>{
 const r=new InteractionBudgets();const t=fake();
 const req=new EventEmitter(),res=new EventEmitter();
 try{
  const p=r.create(t.clock,binding);p.publish([1,2]);
  const signal=requestCancellation(req,res,{timeoutMs:1000});bindRequestBudget(signal,p);
  res.writableEnded=true;res.emit('finish');assert.equal(p.signal.aborted,false);
  const a=r.claim(p.identity,binding,1),b=r.claim(p.identity,binding,2);
  const req2=new EventEmitter(),res2=new EventEmitter();const s=requestCancellation(req2,res2,{timeoutMs:1000});bindRequestBudget(s,a);
  req2.emit('aborted');assert.equal(b.signal.aborted,true);assert.throws(()=>assertRequestBudget(s));b.release();
 }finally{r.close();}
});
test('ingress clock is not reconstructed and synchronous shared expiry wins before timers',()=>{
 const r=new InteractionBudgets();const t=fake();const req=new EventEmitter(),res=new EventEmitter();
 try{
  const p=r.create(t.clock,binding);p.publish([1]);p.release();
  const s=requestCancellation(req,res,{timeoutMs:1000});assert.ok(requestBudgetClock(s));
  bindRequestBudget(s,r.claim(p.identity,binding,1));t.set(601);
  assert.throws(()=>assertRequestBudget(s),/deadline/i);assert.equal(s.aborted,true);
 }finally{res.writableEnded=true;res.emit('finish');r.close();}
});
test('clock regression and missing observations fail closed',()=>{
 for(const kind of ['regression','missing']){
  const r=new InteractionBudgets();const t=fake();
  try{const p=r.create(t.clock,binding);p.publish([1]);p.release();t.set(50);p.status();t.set(kind==='regression'?20:NaN);
   assert.throws(()=>r.claim(p.identity,binding,1),/CLOCK/);
  }finally{r.close();}
 }
});

test('a Linux suspend step expires the original interaction while a later HTTP budget still has time',()=>{
 let boot=100,mono=0;const clock=elapsedBudget(600,{platform:'linux',monotonic:()=>mono,boot:()=>boot});
 const r=new InteractionBudgets();const req=new EventEmitter(),res=new EventEmitter();
 try{
  const p=r.create(clock,binding);p.publish([1]);p.release();boot=500;
  const signal=requestCancellation(req,res,{timeoutMs:1000});bindRequestBudget(signal,r.claim(p.identity,binding,1));
  boot=750;assert.throws(()=>assertRequestBudget(signal),/deadline/);assert.equal(signal.aborted,true);
 }finally{res.writableEnded=true;res.emit('finish');r.close();}
});
test('expired shared authority blocks search, search fallback and both cloud providers synchronously',async()=>{
 const {searchWeb}=await import('../backend/webSearch.js');const {invokeModel}=await import('../backend/modelInvocation.js');
 const r=new InteractionBudgets(),t=fake(),req=new EventEmitter(),res=new EventEmitter();
 const original=globalThis.fetch;let calls=0;
 try{
  const p=r.create(t.clock,binding);p.publish([1]);p.release();
  const signal=requestCancellation(req,res,{timeoutMs:1000});bindRequestBudget(signal,r.claim(p.identity,binding,1));
  globalThis.fetch=async()=>{calls++;t.set(601);return new Response('',{status:503});};
  await assert.rejects(searchWeb('PUBLIC fixture',undefined,{signal}),/deadline/);assert.equal(calls,1);
  for(const provider of ['gemini','nvidia'])await assert.rejects(invokeModel({provider,purpose:'worker',signal,
   task:{},apiKey:'synthetic-only',model:'synthetic',contents:[],messages:[{role:'user',content:'PUBLIC'}],
   fetchImpl:async()=>{calls++;throw Error('must not dispatch');}}),/deadline/);
  assert.equal(calls,1);
 }finally{globalThis.fetch=original;res.writableEnded=true;res.emit('finish');r.close();}
});

test('tool admission cannot cross shared expiry and start execution; reservation releases once',async()=>{
 const {executeToolGraph}=await import('../backend/graphExecutor.js'),{planStructuredTool}=await import('../backend/structuredToolPlanner.js'),{CapacityLedger}=await import('../backend/capacityLedger.js');
 const r=new InteractionBudgets(),t=fake(),req=new EventEmitter(),res=new EventEmitter(),ledger=new CapacityLedger();let releases=0;
 try{
  const p=r.create(t.clock,{});p.publish([1]);p.release();const signal=requestCancellation(req,res,{timeoutMs:1000});bindRequestBudget(signal,r.claim(p.identity,{},1));
  const reserve=ledger.reserve.bind(ledger),release=ledger.release.bind(ledger);
  ledger.reserve=(...a)=>{const accepted=reserve(...a);t.set(601);return accepted;};ledger.release=(...a)=>{releases++;return release(...a);};
  const result=executeToolGraph(planStructuredTool('Convert 250 cm to m'),{enabled:true,availableRamMb:12000,ledger,signal});
  assert.ok(Object.values(result.results).every(x=>x.executionStatus!=='completed'));
  assert.equal(releases,1);assert.equal(ledger.reservedRamMb,0);assert.equal(signal.aborted,true);
 }finally{res.writableEnded=true;res.emit('finish');r.close();}
});


test('global attachments refuse without consuming task IDs and release idempotently',()=>{
 const r=new InteractionBudgets({maxGlobalActive:2}),t=fake();
 try{
  const a=r.create(t.clock,binding);a.publish([1,2]);a.release();
  const b=r.create(t.clock,binding);b.publish([1,2]);b.release();
  const x=r.claim(a.identity,binding,1),y=r.claim(b.identity,binding,1);
  assert.throws(()=>r.claim(a.identity,binding,2),/CAPACITY/);
  x.release();x.release();assert.equal(r.active,1);
  const z=r.claim(a.identity,binding,2);assert.equal(r.active,2);y.release();z.release();assert.equal(r.active,0);
 }finally{r.close();}
});
test('terminal records remain until original expiry; invalid publication never authorizes tasks',()=>{
 const r=new InteractionBudgets({maxRecords:1}),t=fake();
 try{
  const a=r.create(t.clock,binding);
  for(const ids of [[],[1,1],[0],[33],['1'],Array.from({length:33},(_,i)=>i+1)])assert.throws(()=>a.publish(ids),/INVALID_INTERACTION_TASKS/);
  assert.throws(()=>r.claim(a.identity,binding,1),/PENDING/);a.publish([1]);a.release();r.cancel(a.identity,binding);r.prune();
  assert.equal(r.records.size,1);assert.throws(()=>r.create(t.clock,binding),/CAPACITY/);
  t.set(601);r.prune();assert.equal(r.records.size,0);
  const fresh=fake(),b=r.create(fresh.clock,binding);b.publish([1]);b.release();
 }finally{r.close();}
});

test('finishing an unpublished planner releases its scope and record capacity',()=>{
 const r=new InteractionBudgets({maxRecords:1}),t=fake();
 try{
  const planner=r.create(t.clock,binding);
  planner.bindConversation({prompt:'Public plan rejected before publication'});
  const key=r.records.get(planner.identity.handle).conversation.key;
  planner.release();
  planner.release();
  assert.equal(r.active,0);
  assert.equal(r.records.size,0);
  assert.ok(key.every(byte=>byte===0));
  assert.throws(()=>r.claim(planner.identity,binding,1),/UNKNOWN_INTERACTION/);
  const fresh=r.create(t.clock,binding);
  fresh.publish([1]);
  fresh.release();
  r.claim(fresh.identity,binding,1).release();
 }finally{r.close();}
});
