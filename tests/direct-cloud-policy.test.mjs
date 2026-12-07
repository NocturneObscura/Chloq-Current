import test from 'node:test';import assert from 'node:assert/strict';import * as engine from '../backend/executionOrchestrator.js';
import {withPrivateBoundary,createPrivacyToken} from '../backend/privacyBoundary.js';
import {issueProjectMemoryContext,withProjectMemoryContext} from '../backend/projectMemoryContext.js';
import {localFallbackEligibility} from '../backend/fallbackPolicy.js';
const metrics={cpu_usage_percent:100,cpu_temp_celsius:95,ram_available_mb:100,ram_free_mb:100,ram_total_mb:8192};
test('execution mode enum is strict with the existing balanced default',()=>{
 assert.equal(typeof engine.validateExecutionMode,'function');
 for(const value of [undefined,'balanced'])assert.equal(engine.validateExecutionMode(value),'balanced');
 assert.equal(engine.validateExecutionMode('cloud'),'cloud');
 for(const value of [null,false,0,1,'','Cloud','local',[],{}])assert.throws(()=>engine.validateExecutionMode(value),e=>e.code==='EXECUTION_MODE_INVALID'&&e.status===400);
});
test('direct cloud greeting is intact and unknown, with explicit no-local-fallback hint',async()=>{
 const prompt='  hello  ',plan=await engine.orchestrate(prompt,{executionMode:'cloud',metrics,mockMode:false});
 assert.equal(plan.metadata.execution_mode,'cloud');assert.equal(plan.metadata.decomposition_source,'intact_cloud_policy');assert.equal(plan.metadata.validation_scope,'intact_cloud_policy');assert.equal(plan.metadata.validation_passed,false);assert.equal(plan.metadata.semantic_verdict,'unverified');assert.equal(plan.metadata.fallback_reason,undefined);
 assert.equal(plan.decomposition.tasks.length,1);const t=plan.decomposition.tasks[0];assert.equal(t.description,prompt);assert.equal(t.id,1);assert.equal(t.hub,'cloud');assert.equal(t.hub_hint,'cloud');assert.equal(t.needs_web,null);assert.equal(t.reasoning_type,'unknown');assert.equal(t.original_complexity,null);assert.equal(t.adjusted_complexity,null);assert.equal(t.selected_model,undefined);assert.equal(plan.confidence,null);assert.deepEqual(plan.execution_plan.groups[0].tasks,[1]);
 assert.equal(localFallbackEligibility({...t,reasoning_type:'simple_qa',complexity:10,needs_web:false},{modelId:'smollm3-3b',registry:{tiers:{'3B':{id:'smollm3-3b'}}}}).eligible,false);
 const ordinary=await engine.orchestrate(prompt,{executionMode:'balanced',metrics,mockMode:false});assert.equal(ordinary.decomposition.tasks[0].selected_model,'local:greeting-rule');assert.equal(ordinary.metadata.execution_mode,undefined);
});
test('direct helper rejects private flags, markers, ALS, tokens and memory before metric access',async()=>{
 const guarded=(extra={})=>({...extra,executionMode:'cloud',mockMode:false,get metrics(){throw Error('METRICS_MUST_NOT_BE_READ');}});
 for(const extra of [{privateMode:true},{privacyToken:createPrivacyToken()},{privacyToken:'PUBLIC_UNKNOWN_TOKEN'},{conversationHistory:[{role:'user',content:'PUBLIC #private prior'}]}])
  await assert.rejects(engine.orchestrate('hello',guarded(extra)),e=>e.status===403);
 await assert.rejects(engine.orchestrate('PUBLIC #private hello',guarded()),e=>e.code==='EXECUTION_MODE_SCOPE_CONFLICT');
 await assert.rejects(withPrivateBoundary(()=>engine.orchestrate('hello',guarded())),e=>e.code==='EXECUTION_MODE_SCOPE_CONFLICT');
 const capability=issueProjectMemoryContext({snapshotId:'a'.repeat(64),reference:'PUBLIC synthetic memory',assertCurrent:()=>true});
 await assert.rejects(withProjectMemoryContext(capability,()=>engine.orchestrate('hello',guarded())),e=>e.code==='EXECUTION_MODE_SCOPE_CONFLICT');
});
test('direct cloud refuses effective simulation and invalid mock types',async()=>{
 for(const extra of [{mockMode:true},{mockMode:null},{mockMode:'false'},{simulatedComplexity:0},{simulatedComplexity:null},{simulatedComplexity:NaN}])
  await assert.rejects(engine.orchestrate('hello',{executionMode:'cloud',metrics,...extra}),e=>e.status===400);
 const signal=AbortSignal.abort();await assert.rejects(engine.orchestrate('hello',{executionMode:'cloud',metrics,signal}));
});
