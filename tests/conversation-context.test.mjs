import test from 'node:test';import assert from 'node:assert/strict';
import {orchestrate} from '../backend/executionOrchestrator.js';
import {decomposeTask} from '../backend/taskDecomposer.js';import {validateDecomposition} from '../backend/decompositionValidator.js';
import {getConfig} from '../backend/config.js';import {withPrivateBoundary} from '../backend/privacyBoundary.js';
const history=[{role:'user',content:'PUBLIC constraint'}];
const plan={tasks:[{id:1,description:'PUBLIC',complexity:20,reasoning_type:'simple_qa',needs_web:false,depends_on:[]}]};
test('trusted planning entry points reject invalid history before metrics/model/fallback',async()=>{
 for(const value of [null,{},[{role:'system',content:'PUBLIC'}],Array.from({length:21},()=>({role:'user',content:''}))]){
  for(const call of [()=>orchestrate('PUBLIC',{conversationHistory:value,mockMode:true}),()=>decomposeTask('PUBLIC',{},true,{conversationHistory:value}),()=>validateDecomposition(plan,'PUBLIC',true,{conversationHistory:value})])
   await assert.rejects(call,e=>[400,413].includes(e.status));
 }
});
test('history refuses effective configured simulation rather than silently ignoring context',async()=>{
 const config=getConfig(),before=config.ollama.mockMode;
 try{config.ollama.mockMode=true;
  await assert.rejects(()=>orchestrate('PUBLIC',{conversationHistory:history}),e=>e.code==='CONVERSATION_SIMULATION_UNSUPPORTED');
  await assert.rejects(()=>orchestrate('#private PUBLIC',{conversationHistory:history,mockMode:true}),e=>e.code==='CONVERSATION_SIMULATION_UNSUPPORTED');
  await assert.rejects(()=>decomposeTask('PUBLIC',{},true,{conversationHistory:history}),e=>e.code==='CONVERSATION_SIMULATION_UNSUPPORTED');
  await assert.rejects(()=>validateDecomposition(plan,'PUBLIC',true,{conversationHistory:history}),e=>e.code==='CONVERSATION_SIMULATION_UNSUPPORTED');
 }finally{config.ollama.mockMode=before;}
});
test('direct planner helpers refuse private markers/scope before normal planning',async()=>{
 for(const call of [()=>decomposeTask('PUBLIC',{},true,{conversationHistory:[{role:'user',content:'#private PUBLIC fixture'}]}),
 ()=>validateDecomposition(plan,'PUBLIC',true,{conversationHistory:[{role:'user',content:'#private PUBLIC fixture'}]}),
 ()=>withPrivateBoundary(()=>decomposeTask('PUBLIC',{},true,{conversationHistory:history})),
 ()=>withPrivateBoundary(()=>validateDecomposition(plan,'PUBLIC',true,{conversationHistory:history}))])await assert.rejects(call,e=>e.status===403);
});
test('history validator copies raw role/content, never normalizes or silently slices',async()=>{
 const {validateConversationHistory}=await import('../backend/conversationContext.js');
 const h=[{role:'assistant',content:'<x> 🧪é中文 </x>   '},{role:'user',content:''}];const copied=validateConversationHistory(h);
 assert.deepEqual(copied,h);assert.notEqual(copied,h);assert.notEqual(copied[0],h[0]);h[0].content='changed';assert.notEqual(copied[0].content,h[0].content);
 assert.deepEqual(validateConversationHistory(undefined),[]);
});

// Sparse arrays cannot arrive through JSON, but direct trusted entry points
// promise the same schema refusal before simulation/metrics/fallback.
for(const [name,value] of [['one-hole',Array(1)],['middle-hole',[...history,,...history]]]){
 for(const stage of ['schema','orchestrator','decomposer','validator'])test(`sparse ${name} refuses at ${stage} before fallback`,async()=>{
  if(stage==='schema'){
   const {validateConversationHistory}=await import('../backend/conversationContext.js');
   assert.throws(()=>validateConversationHistory(value),e=>e.code==='INVALID_CONVERSATION_HISTORY'&&e.status===400);return;
  }
  const call=stage==='orchestrator'?()=>orchestrate('PUBLIC',{mockMode:true,conversationHistory:value}):
   stage==='decomposer'?()=>decomposeTask('PUBLIC',{},true,{conversationHistory:value}):
   ()=>validateDecomposition(plan,'PUBLIC',true,{conversationHistory:value});
  await assert.rejects(call,e=>e.code==='INVALID_CONVERSATION_HISTORY'&&e.status===400);
 });
}
