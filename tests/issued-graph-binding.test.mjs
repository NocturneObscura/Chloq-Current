import test from 'node:test';
import assert from 'node:assert/strict';
import {InteractionBudgets} from '../backend/interactionBudget.js';
import {elapsedBudget} from '../backend/elapsedBudget.js';
import {planStructuredTool} from '../backend/structuredToolPlanner.js';

const original=()=>planStructuredTool('Convert 250 cm to m');
const code=value=>error=>error.code===value&&error.message===value;
function fixture(work,{privateMode=false}={}) {
  const registry=new InteractionBudgets(),binding={privateMode,privacyToken:privateMode?'PUBLIC_PRIVATE_TOKEN':null};let now=0;
  try {
    const authority=registry.create(elapsedBudget(600,{platform:'test',monotonic:()=>now}),binding);
    authority.bindConversation({prompt:'Convert 250 cm to m',history:[]});
    authority.publish([1,2],{priorHistoryTaskIds:[1,2],graphTasks:[{taskId:1,graph:original()}]});authority.release();
    const claim=(graph,taskId=1,override=binding)=>registry.claim(authority.identity,override,taskId,[],{executionKind:'graph',requireStandalone:true,graph});
    return work({registry,binding,authority,claim,set:value=>now=value});
  } finally {registry.close();}
}
test('object property order is harmless; graph and task routes still share one attempt',()=>fixture(({registry,binding,authority,claim})=>{
  const reverse=value=>Array.isArray(value)?value.map(reverse):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).reverse().map(([k,v])=>[k,reverse(v)])):value;
  claim(reverse(original())).release();
  assert.throws(()=>registry.claim(authority.identity,binding,1,[],{executionKind:'structured-tool',graph:original()}),code('INTERACTION_TASK_ALREADY_USED'));
}));
for(const changed of ['purpose','value','origin','tool','outputs','executors','array-order','unknown-field'])test('changed issued graph '+changed+' refuses without consuming the correct retry',()=>fixture(({claim})=>{
  const graph=original(),task=graph.tasks[0];
  if(changed==='purpose')task.purpose='PUBLIC_SUBSTITUTED_PURPOSE';
  if(changed==='value')task.inputs[0].value=500;
  if(changed==='origin')task.inputs[0].origin='model';
  if(changed==='tool')task.toolId='exact_power_sum';
  if(changed==='outputs')task.outputs=['value'];
  if(changed==='executors')task.permittedExecutors=['model'];
  if(changed==='array-order')task.inputs.reverse();
  if(changed==='unknown-field')task.extra='PUBLIC_EXTRA';
  assert.throws(()=>claim(graph),code('INTERACTION_GRAPH_MISMATCH'));claim(original()).release();
}));
test('a task without an issued graph refuses before claim and still accepts its task route',()=>fixture(({registry,binding,authority,claim})=>{
  assert.throws(()=>claim(original(),2),code('INTERACTION_GRAPH_NOT_ISSUED'));
  registry.claim(authority.identity,binding,2,[]).release();
}));
test('an issued structured task cannot fall back to an unbound task family',()=>fixture(({registry,binding,authority,claim})=>{
  assert.throws(()=>registry.claim(authority.identity,binding,1,[]),code('INTERACTION_GRAPH_FAMILY_MISMATCH'));
  claim(original()).release();
}));
test('identical private graphs receive distinct ephemeral keyed commitments',()=>{
  const commitments=[];
  for(let n=0;n<2;n++)fixture(({registry,authority})=>commitments.push(Buffer.from(registry.records.get(authority.identity.handle).graphs.get(1))),{privateMode:true});
  assert.notDeepEqual(commitments[0],commitments[1]);
});
test('malformed, oversized, nonfinite and deep graphs cannot consume an issued task',()=>fixture(({claim})=>{
  let deep={};for(let n=0;n<20;n++)deep={nested:deep};
  for(const bad of [null,[],{text:'x'.repeat(16385)},{value:Infinity},deep,{nodes:Array.from({length:1025},()=>null)}])
    assert.throws(()=>claim(bad),code('INVALID_INTERACTION_GRAPH'));
  claim(original()).release();
}));
test('private graph authority cannot change its privacy binding',()=>fixture(({claim,binding})=>{
  assert.throws(()=>claim(original(),1,{privateMode:false,privacyToken:null}),code('INTERACTION_PRIVACY_MISMATCH'));
  assert.throws(()=>claim(original(),1,{...binding,privacyToken:'PUBLIC_OTHER_TOKEN'}),code('INTERACTION_PRIVACY_MISMATCH'));
  claim(original()).release();
},{privateMode:true}));
test('cancellation and expiry erase graph commitments and do not revive attempts',()=>{
  for(const expired of [false,true])fixture(({registry,binding,authority,claim,set})=>{
    const record=registry.records.get(authority.identity.handle),key=record.conversation.key;
    assert.equal(record.graphs.size,1);assert.ok(!JSON.stringify([...record.graphs.values()]).includes('Convert'));
    if(expired){set(601);assert.throws(()=>claim(original()),code('REQUEST_DEADLINE_EXCEEDED'));}
    else {registry.cancel(authority.identity,binding);assert.throws(()=>claim(original()),code('INTERACTION_CANCELLED'));}
    assert.equal(record.graphs.size,0);assert.equal(record.conversation,null);assert.ok(key.every(value=>value===0));
  });
});
test('failed graph publication is atomic and does not retain mutable graph objects',()=>{
  const registry=new InteractionBudgets();try {
    const authority=registry.create(elapsedBudget(600,{platform:'test',monotonic:()=>0}),{privateMode:false});authority.bindConversation({prompt:'Convert 250 cm to m',history:[]});
    assert.throws(()=>authority.publish([1],{graphTasks:[{taskId:1,graph:{invalid:Infinity}}]}),code('INVALID_INTERACTION_GRAPH'));
    const graph=original();authority.publish([1],{priorHistoryTaskIds:[1],graphTasks:[{taskId:1,graph}]});authority.release();graph.tasks[0].inputs[0].value=999;
    registry.claim(authority.identity,{privateMode:false},1,[],{executionKind:'graph',graph:original()}).release();
  } finally {registry.close();}
});
