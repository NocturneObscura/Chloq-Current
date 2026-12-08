import {test} from 'node:test';
import assert from 'node:assert/strict';
import {evaluateQuantityPolicy,runSelectedQuantityFilter} from '../backend/typedQuantityExperiment.js';

const bound=(value,inclusive)=>({value,inclusive});
const row=(id,value,tags=[])=>({id,value,tags});
const rule=(lower=null,upper=null,excludeTags=[])=>({lower,upper,excludeTags});
const rows=(unit,items)=>({kind:'quantity-rows-v1',unit,rows:items});
const policy=(unit,rules)=>({kind:'quantity-policy-v1',unit,rules});
const run=(a,b)=>evaluateQuantityPolicy(a,b);
const ok=ids=>({status:'answered',ids});
const bad=code=>({status:'refused',code});
const invalid=bad('INVALID_TYPED_INPUT');

test('strict boundaries exclude equality at both ends without losing original IDs',()=>{
  assert.deepEqual(run(rows('mg_per_l',[row('V2',3500),row('V3',3600),row('V4',7400),row('V5',7500)]),
    policy('mg_per_l',[rule(bound(3500,false),bound(7500,false))])),ok(['V3','V4']));
});
test('mixed endpoints, negative values, and exclusions are independent checks',()=>{
  assert.deepEqual(run(rows('cents',[row('C1',-100),row('C2',0,['void']),row('C3',100),row('C4',-101),row('C5',20)]),
    policy('cents',[rule(bound(-100,true),bound(100,false),['void'])])),ok(['C1','C5']));
});
test('an explicit inclusive revision may add endpoints but does not erase exclusions',()=>{
  const a=rows('days',[row('A1',20),row('A2',14,['opened']),row('A3',21),row('A4',19)]);
  assert.deepEqual(run(a,policy('days',[rule(null,bound(20,false),['opened'])])),ok(['A4']));
  assert.deepEqual(run(a,policy('days',[rule(null,bound(20,true),['opened'])])),ok(['A1','A4']));
});
test('disagreement is an explicit refusal even if current rows cannot distinguish the rules',()=>{
  const a=rows('days',[row('A',10)]);
  const rules=[rule(null,bound(20,false)),rule(null,bound(20,true))];
  for(const r of [rules,[...rules].reverse()])
    assert.deepEqual(run(a,policy('days',r)),bad('TYPED_RULE_CONFLICT'));
});
test('same-authority agreement is order-independent; wholly unbounded values are still typed',()=>{
  assert.deepEqual(run(rows('ms',[row('R1',0,['void']),row('R2',1)]),
    policy('ms',[rule(null,null,['debug','void']),rule(null,null,['void','debug'])])),ok(['R2']));
});
test('empty valid result differs from invalid, missing or incompatible data',()=>{
  const p=policy('ms',[rule(bound(20,true),null)]);
  assert.deepEqual(run(rows('ms',[row('R1',10)]),p),ok([]));
  assert.deepEqual(run(rows('ms',[]),p),ok([]));
  assert.deepEqual(run(rows('seconds',[row('R1',10)]),p),bad('TYPED_UNIT_MISMATCH'));
  assert.deepEqual(run(rows('ms',[{id:'R1',tags:[]}]),p),invalid);
});
test('rejects unsafe integers, malformed bounds, ambiguous IDs or tags, invalid and oversized sets',()=>{
  const p=policy('ms',[rule(bound(20,true),null)]);
  for(const invalidRows of [
    [row('R1',Number.MAX_SAFE_INTEGER+1)],[row('R1',20.01)],[row('R1','20')],
    [row('R1',20),row('r1',25)],[row('R1',20,['dup','dup'])],
    [row('R1',20,['VOID'])],Array.from({length:129},(_,i)=>row('R'+i,i))
  ]) assert.deepEqual(run(rows('ms',invalidRows),p),invalid);
  for(const r of [[],[rule(bound(20,'yes'),null)],[rule(bound(25,false),bound(20,true))],Array(9).fill(rule())])
    assert.deepEqual(run(rows('ms',[]),policy('ms',r)),invalid);
});
test('selection uses the current snapshot once, and accepts no prose or duplicate keys',()=>{
  const epoch='e741a362-59b1-4cf3-8e88-9840f041b993';
  const make=(i,x)=>({id:'n:'+epoch+':'+i,source:{id:'s:'+epoch+':'+(i+1)},text:typeof x==='string'?x:JSON.stringify(x)});
  const a=make(1,rows('ms',[row('R1',12)]));
  const data=policy('ms',[rule(bound(10,false),null)]);
  let items=[a,make(3,data)];
  const authority={};
  const snapshots={withSelectedNoteData(handle,fn){assert.equal(handle,authority);return fn(items);}};
  const call=(ruleNoteId=items[1].id)=>runSelectedQuantityFilter({snapshots,authority,rowNoteId:a.id,ruleNoteId});
  assert.deepEqual(call(),ok(['R1']));
  assert.deepEqual(call(a.id),bad('TYPED_SELECTION_REQUIRED'));
  items=[a,make(3,'More than 10 ms only.')]; assert.deepEqual(call(),invalid);
  items=[a,make(3,JSON.stringify(data).replace('"value":10','"value":100,"value":10'))]; assert.deepEqual(call(),invalid);
  items=[a,{...make(3,data),source:{id:'s:'+epoch+':2'}}];assert.deepEqual(call(),invalid);
});
