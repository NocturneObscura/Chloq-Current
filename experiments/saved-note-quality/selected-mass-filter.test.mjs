import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createProjectMemorySnapshots} from '../../backend/projectMemorySnapshots.js';
import {ProjectMemoryError,assertProjectMemoryOutboundAllowed} from '../../backend/projectMemoryContext.js';
import {withPrivateBoundary} from '../../backend/privacyBoundary.js';
import {runSelectedMassFilter} from './selected-mass-filter.mjs';

const epoch='e741a362-59b1-4cf3-8e88-9840f041b993';
const rowNoteId='n:'+epoch+':1',ruleNoteId='n:'+epoch+':3';
const revision=epoch+':5';
const approval=(noteId,noteRevision,payload)=>({id:noteId,revision:noteRevision,approved:true,policy:'local_only',
  text:typeof payload==='string'?payload:JSON.stringify(payload),
  source:{id:'s:'+noteRevision}});
const rows={kind:'mass-rows-v1',rows:[
  {name:'Lark',grams:8000},{name:'Fern',grams:10000},{name:'Gull',grams:12000}]};
const rule={kind:'mass-rule-v1',lower:{grams:8000,inclusive:false},upper:{grams:12000,inclusive:false}};
const makeAuthority=()=>{
  let memoryReference=null;
  const controller=new AbortController();
  return {identity:{handle:'a'.repeat(64),scope:'b'.repeat(64)},privateMode:false,signal:controller.signal,
    get memoryReference(){return memoryReference;},
    bindMemoryReference(ref){memoryReference=ref;},invalidateMemoryReference(){controller.abort();},
    cancel(){controller.abort();},status:()=>({remainingMs:1500})};
};
async function fixture(t,{rowsData=rows,ruleData=rule,approve=true}={}){
  const authority=makeAuthority();
  let check=()=>{};
  const records=[approval(rowNoteId,epoch+':2',rowsData),approval(ruleNoteId,epoch+':4',ruleData)];
  records[1].approved=approve;
  const snapshot=createProjectMemorySnapshots({getStore:()=>({
    acquireRecallLease:async()=>({assertCurrent:()=>check(),release:async()=>{}}),
    readSnapshot:async(projectId,ids,expectedRevision)=>{
      assert.deepEqual(ids,[rowNoteId,ruleNoteId]);
      assert.equal(expectedRevision,revision);
      return {projectId,revision,enabled:true,notes:records};
    },
  })});
  t.after(()=>snapshot.close());
  const selection={enabled:true,projectId:'indigo',revision,noteIds:[rowNoteId,ruleNoteId]};
  const start=()=>snapshot.createForInteraction({authority,selection});
  const run=(overrides={})=>runSelectedMassFilter({snapshots:snapshot,authority,rowNoteId,ruleNoteId,...overrides});
  return {snapshot,authority,start,run,setCheck:next=>{check=next;}};
}
const code=expected=>({code:expected});
test('existing snapshot authority binds two selected approvals, returning Fern only',async t=>{
  const f=await fixture(t);
  await f.start();
  assert.deepEqual(f.run(),{status:'answered',names:['Fern']});
  assert.throws(()=>f.snapshot.withSelectedNoteData(f.authority,()=>assertProjectMemoryOutboundAllowed()),
    code('MEMORY_OUTBOUND_FORBIDDEN'));
});
test('no matching selection or private scope refuses before returning data',async t=>{
  const f=await fixture(t);await f.start();
  assert.deepEqual(f.run({ruleNoteId:rowNoteId}),{status:'refused',code:'TYPED_SELECTION_REQUIRED'});
  const other=makeAuthority();other.bindMemoryReference(f.authority.memoryReference);
  assert.throws(()=>f.run({authority:other}),code('MEMORY_SNAPSHOT_INVALID'));
  assert.throws(()=>withPrivateBoundary(()=>f.run()),code('MEMORY_PRIVATE_FORBIDDEN'));
});
test('unapproved rule is refused by the existing snapshot manager',async t=>{
  const f=await fixture(t,{approve:false});
  await assert.rejects(f.start(),code('MEMORY_SNAPSHOT_INVALID'));
});
test('prose and duplicate keys do not become an approved typed rule',async t=>{
  const a=await fixture(t,{ruleData:'More than eight kilograms.'});await a.start();
  assert.deepEqual(a.run(),{status:'refused',code:'INVALID_TYPED_INPUT'});
  const b=await fixture(t,{ruleData:JSON.stringify(rule).replace('"grams":8000','"grams":1,"grams":8000')});await b.start();
  assert.deepEqual(b.run(),{status:'refused',code:'INVALID_TYPED_INPUT'});
});
test('project invalidation makes the previously selected pair stale',async t=>{
  const f=await fixture(t);await f.start();
  f.snapshot.invalidateProject('indigo');
  assert.throws(()=>f.run(),code('MEMORY_SNAPSHOT_STALE'));
});
test('freshness is rechecked before publishing, even after the filter computed',async t=>{
  const f=await fixture(t);await f.start();
  let checks=0;
  f.setCheck(()=>{if(++checks===3)throw new ProjectMemoryError('MEMORY_SNAPSHOT_STALE');});
  assert.throws(()=>f.run(),code('MEMORY_SNAPSHOT_STALE'));
  assert.equal(checks,3);
});
