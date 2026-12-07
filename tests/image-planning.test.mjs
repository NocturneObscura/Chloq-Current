import test from 'node:test';import assert from 'node:assert/strict';import {orchestrate} from '../backend/executionOrchestrator.js';
const metrics={cpu_usage_percent:100,cpu_temp_celsius:95,ram_available_mb:100,ram_free_mb:100,ram_total_mb:8192};
test('image policy retains the exact whole request in one cloud task with unknown difficulty',async()=>{
 const prompt=' PUBLIC compare the image and explain each condition 🧭 '+ '雪'.repeat(1800);
 const plan=await orchestrate(prompt,{hasImage:true,mockMode:false,metrics});
 assert.equal(plan.decomposition.tasks.length,1);const t=plan.decomposition.tasks[0];assert.equal(t.id,1);assert.equal(t.description,prompt);assert.equal(t.hub,'cloud');assert.equal(t.original_complexity,null);assert.equal(t.adjusted_complexity,null);assert.equal(t.reasoning_type,'unknown');assert.equal(t.needs_web,null);assert.equal(t.selected_model??null,null);
 assert.equal(plan.metadata.decomposition_source,'intact_image_policy');assert.equal(plan.metadata.validation_passed,false);assert.equal(plan.metadata.semantic_verdict,'unverified');assert.equal(plan.confidence,null);assert.equal(plan.vector.c3,null);assert.deepEqual(plan.execution_plan.groups[0].tasks,[1]);
});
test('history simulation and cancellation still refuse before image policy',async()=>{
 await assert.rejects(orchestrate('PUBLIC image',{hasImage:true,mockMode:true,metrics,conversationHistory:[{role:'user',content:'PUBLIC prior'}]}),e=>e.code==='CONVERSATION_SIMULATION_UNSUPPORTED');
 const controller=new AbortController();controller.abort();await assert.rejects(orchestrate('PUBLIC image',{hasImage:true,metrics,signal:controller.signal}));
});

test('explicit image simulation retains its simulation contract',async()=>{
 const plan=await orchestrate('PUBLIC image simulation',{hasImage:true,mockMode:true,simulatedComplexity:42,metrics});
 assert.equal(plan.metadata.decomposition_source,'user_simulation');assert.equal(plan.decomposition.tasks[0].original_complexity,42);
});
