import test from'node:test';import assert from'node:assert/strict';import{InteractionBudgets}from'../backend/interactionBudget.js';import{elapsedBudget}from'../backend/elapsedBudget.js';import{planStructuredTool}from'../backend/structuredToolPlanner.js';
const description=' PUBLIC issued task 🧭 with exact trailing spaces  ',base=()=>({description,hub:'local',needs_web:false,reasoning_type:'simple_qa',hub_hint:'local',complexity:20,selected_model:'smollm3-3b',allow9B:false});
const code=value=>error=>error.code===value&&error.message===value;
function fixture(run,{privateMode=false,publish=true,descriptor=base()}={}){const registry=new InteractionBudgets(),binding={privateMode,privacyToken:privateMode?'PUBLIC_PRIVATE_TOKEN':null};let now=0;
 try{const a=registry.create(elapsedBudget(600,{platform:'test',monotonic:()=>now}),binding);a.bindConversation({prompt:'PUBLIC original prompt',history:[]});
  if(publish){a.publish([1],{taskDescriptors:[{taskId:1,descriptor}]});a.release();}
  const claim=value=>registry.claim(a.identity,binding,1,[],{taskDescriptor:value});return run({registry,a,binding,claim,set:value=>now=value});
 }finally{registry.close();}}
for(const[field,value]of [['description','PUBLIC unrelated'],['hub','cloud'],['needs_web',true],['reasoning_type','deep_comparison'],['hub_hint','cloud'],['complexity',90],['selected_model','qwen2.5-7b-instruct'],['allow9B',true]])test('changed issued '+field+' refuses before consuming correct retry',()=>fixture(({claim})=>{
 assert.throws(()=>claim({...base(),[field]:value}),code('INTERACTION_TASK_MISMATCH'));claim(base()).release();assert.throws(()=>claim(base()),code('INTERACTION_TASK_ALREADY_USED'));
}));
test('missing nonempty model pin and false versus unknown web cannot downgrade issued policy',()=>fixture(({claim})=>{
 const missing=base();delete missing.selected_model;assert.throws(()=>claim(missing),code('INTERACTION_TASK_MISMATCH'));assert.throws(()=>claim({...base(),needs_web:null}),code('INTERACTION_TASK_MISMATCH'));claim(base()).release();
}));
test('only existing transport aliases match: omitted/null unknowns and non-opt-in false',()=>{
 const descriptor={description,hub:'local',needs_web:null,reasoning_type:'unknown',hub_hint:null,complexity:null,selected_model:null,allow9B:false};
 fixture(({claim})=>claim({description,hub:'local'}).release(),{descriptor});
 fixture(({claim})=>{assert.throws(()=>claim({...descriptor,description:description.trim()}),code('INTERACTION_TASK_MISMATCH'));claim({...descriptor,selected_model:'',allow9B:null}).release();},{descriptor});
});
test('malformed descriptor field types never spend the legitimate attempt',()=>fixture(({claim})=>{
 for(const change of [{needs_web:'false'},{allow9B:1},{hub_hint:[]},{reasoning_type:{}},{complexity:'20'},{complexity:NaN},{selected_model:false},{hub:'LOCAL'},{description:''}])assert.throws(()=>claim({...base(),...change}),code('INVALID_INTERACTION_TASK_DESCRIPTOR'));
 claim(base()).release();
}));
test('publication copies only keyed commitments, input mutations cannot change issued authority',()=>fixture(({registry,a,claim})=>{
 const record=registry.records.get(a.identity.handle);assert.equal(record.taskDescriptors.size,1);assert.ok(!JSON.stringify([...record.taskDescriptors]).includes('PUBLIC issued'));
 claim(base()).release();
}));
test('source descriptor mutation after publish cannot replace the original committed bytes',()=>{
 const original=base();fixture(({claim})=>{original.description='PUBLIC changed after publish';assert.throws(()=>claim(original),code('INTERACTION_TASK_MISMATCH'));claim(base()).release();},{descriptor:original});
});
test('failed descriptor publication is atomic and complete coverage cannot be downgraded',()=>fixture(({registry,a})=>{
 for(const taskDescriptors of [null,[],[{taskId:2,descriptor:base()}],[{taskId:1,descriptor:base()},{taskId:1,descriptor:base()}],[{taskId:1,descriptor:{...base(),hub:undefined}}]]){
  assert.throws(()=>a.publish([1],{taskDescriptors}));const record=registry.records.get(a.identity.handle);assert.equal(record.issued,null);assert.equal(record.taskDescriptors.size,0);
 }
 a.publish([1],{taskDescriptors:[{taskId:1,descriptor:base()}]});a.release();registry.claim(a.identity,{privateMode:false},1,[],{taskDescriptor:base()}).release();
},{publish:false}));
test('graph and descriptor IDs form an exact disjoint partition, all-graph empty descriptor mode is valid',()=>fixture(({registry,a})=>{
 const graph=planStructuredTool('Convert 250 cm to m');
 assert.throws(()=>a.publish([1],{graphTasks:[{taskId:1,graph}],taskDescriptors:[{taskId:1,descriptor:base()}]}));
 a.publish([1],{priorHistoryTaskIds:[1],graphTasks:[{taskId:1,graph}],taskDescriptors:[]});a.release();registry.claim(a.identity,{privateMode:false},1,[],{executionKind:'graph',graph}).release();
},{publish:false}));
test('private nongraph tasks preserve exact current text and token binding',()=>fixture(({registry,a,binding,claim})=>{
 assert.throws(()=>claim({...base(),description:'#private '+description}),code('INTERACTION_TASK_MISMATCH'));
 assert.throws(()=>registry.claim(a.identity,{...binding,privacyToken:'PUBLIC_DIFFERENT'},1,[],{taskDescriptor:base()}),code('INTERACTION_PRIVACY_MISMATCH'));claim(base()).release();
},{privateMode:true}));
test('oneMiB raw description including escapes is whole; extra byte refuses without spending retry',()=>{
 const text='\\"\u0000'.repeat(349525)+'x';assert.equal(Buffer.byteLength(text),1048576);
 const descriptor={...base(),description:text};fixture(({claim})=>{assert.throws(()=>claim({...descriptor,description:text+'x'}),code('INVALID_INTERACTION_TASK_DESCRIPTOR'));claim(descriptor).release();},{descriptor});
});
test('identical descriptors get independent keyed digests; cancel/expiry erase map and key',()=>{
 const hashes=[];
 for(const expired of [false,true])fixture(({registry,a,binding,claim,set})=>{const record=registry.records.get(a.identity.handle),key=record.conversation.key;hashes.push(Buffer.from(record.taskDescriptors.get(1)));
  if(expired){set(601);assert.throws(()=>claim(base()),code('REQUEST_DEADLINE_EXCEEDED'));}else{registry.cancel(a.identity,binding);assert.throws(()=>claim(base()),code('INTERACTION_CANCELLED'));}
  assert.equal(record.taskDescriptors.size,0);assert.ok(key.every(value=>value===0));});assert.notDeepEqual(hashes[0],hashes[1]);
});
test('trusted low-level ID-only legacy publication stays supported',()=>fixture(({registry,a})=>{a.publish([1]);a.release();registry.claim(a.identity,{privateMode:false},1,[]).release();},{publish:false}));
