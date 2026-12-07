import test from 'node:test';import assert from 'node:assert/strict';
import {runPair} from '../scripts/lib/paired_inference.mjs';
const specimen={visibility:'public_fixture',id:'public_case',prompt:'PUBLIC fixture',conversationHistory:[{role:'user',content:'  <limit>7</limit> 🧭  '}],partialInput:'PUBLIC dependency',baseline:{complexity:20,reasoning_type:'simple_qa',needs_web:false,selected_model:'smollm3-3b'}};
const task={id:1,description:specimen.prompt,hub:'local',depends_on:[],original_complexity:20,reasoning_type:'simple_qa',needs_web:false,selected_model:'smollm3-3b'};
const plan={decomposition:{tasks:[task]}};
test('default admission refuses before any planning or generation',async()=>{
 let calls=0;const r=await runPair(specimen,{plan:()=>{calls++;},generate:()=>{calls++;}});assert.equal(calls,0);assert.equal(r.status,'BLOCKED');assert.equal(r.quality,'NOT_MEASURED');assert.equal(r.attemptedArms,0);
});
test('JSON admission report cannot authorize evaluation',async()=>{
 await assert.rejects(runPair(specimen,{admit:{status:'PASS'}}),/ADMISSION_CALLBACK_REQUIRED/);
});
test('private and oversized inputs refuse before even consulting admission',async()=>{
 let calls=0;for(const s of [{...specimen,prompt:'#private PUBLIC'}, {...specimen,partialInput:'x'.repeat(16385)}, {...specimen,visibility:'private'}, {...specimen,conversationHistory:[{role:'system',content:'PUBLIC'}]}])
 await assert.rejects(runPair(s,{admit:()=>{calls++;return true;}}));assert.equal(calls,0);
});
test('only exact intact local plans execute and arm ordering is explicit',async()=>{
 const seen=[];const r=await runPair(specimen,{admit:()=>({admitted:true}),plan:async(p,o)=>{seen.push(['plan',p,o]);return plan;},
 generate:async options=>{seen.push(['generate',options]);return {content:'PUBLIC_OK',completion:{finishReason:'stop'},timings:{}};}});
 assert.equal(r.status,'COMPLETE_UNGRADED');assert.equal(r.arms.length,2);assert.equal(r.sameWorker,true);assert.equal(r.quality,'UNREVIEWED');
 const generated=seen.filter(x=>x[0]==='generate').map(x=>x[1]);assert.equal(generated.length,2);
 for(const x of generated){assert.equal(x.provider,'local');assert.equal(x.maxTokens,512);assert.deepEqual(x.messages.slice(1,-1),specimen.conversationHistory);assert.ok(x.messages.at(-1).content.includes(specimen.partialInput));assert.ok(x.messages.at(-1).content.includes(specimen.prompt));}
 assert.deepEqual(generated[0].messages,generated[1].messages);assert.equal(seen.filter(x=>x[0]==='plan').length,1);
});
for(const [name,change] of [['cloud',{hub:'cloud'}],['web',{needs_web:true}],['rewrite',{description:'different'}],['tool',{selected_model:'local:structured-tool'}],['dependency',{depends_on:[2]}]])test('unsupported '+name+' cannot reach routed generation',async()=>{
 let generated=0;const r=await runPair(specimen,{admit:()=>({admitted:true}),plan:async()=>({decomposition:{tasks:[{...task,...change}]}}),generate:async()=>{generated++;return {content:'PUBLIC_OK',completion:{finishReason:'stop'}};}});
 assert.equal(generated,1);assert.equal(r.arms[1].status,'UNSUPPORTED');assert.equal(r.status,'INCOMPLETE');
});
test('blocked second admission and expired caller do not dispatch later work',async()=>{
 let calls=0,gate=0;const r=await runPair(specimen,{admit:()=>({admitted:++gate===1}),plan:()=>{throw Error('must not plan');},generate:async()=>{calls++;return {content:'ok',completion:{finishReason:'stop'}};}});assert.equal(calls,1);assert.equal(r.arms[1].status,'BLOCKED');
 const c=new AbortController();c.abort();await assert.rejects(runPair(specimen,{signal:c.signal,admit:()=>({admitted:true})}));
});
test('model failures are recorded without echoing provider errors or claiming quality',async()=>{
 const r=await runPair(specimen,{admit:()=>({admitted:true}),plan:async()=>plan,generate:async()=>{throw Error('SECRET_PROVIDER_DETAIL');}});
 assert.equal(r.status,'INCOMPLETE');assert.ok(r.arms.every(a=>a.status==='FAILED'));assert.ok(!JSON.stringify(r).includes('SECRET_PROVIDER_DETAIL'));
});

test('reverse ordering is honored and cleanup holds stop later dispatch',async()=>{
 const seen=[];const r=await runPair(specimen,{order:['planned','direct'],admit:()=>({admitted:true}),plan:async()=>plan,generate:async()=>{seen.push('call');throw Object.assign(Error('hidden'),{code:'LOCAL_RUNTIME_CLEANUP_UNCONFIRMED'});}});
 assert.deepEqual(r.arms.map(a=>a.arm),['planned','direct']);assert.equal(seen.length,1);assert.equal(r.arms[1].reason,'PRIOR_RUNTIME_CLEANUP_UNCONFIRMED');
});
test('cancellation during work retains the cancelled result and prevents another dispatch',async()=>{
 const controller=new AbortController();let calls=0;
 const r=await runPair(specimen,{signal:controller.signal,admit:()=>({admitted:true}),plan:async()=>plan,generate:async()=>{calls++;controller.abort();throw Error('private provider detail');}});
 assert.equal(calls,1);assert.equal(r.status,'INCOMPLETE');assert.equal(r.arms[0].status,'CANCELLED');assert.equal(r.arms[1].status,'CANCELLED');
});
test('expired admission cannot dispatch generation under a fresh invocation timeout',async()=>{
 let calls=0;const r=await runPair(specimen,{timeoutMs:5,admit:async()=>{await new Promise(r=>setTimeout(r,15));return {admitted:true};},generate:async()=>{calls++;}});
 assert.equal(calls,0);assert.ok(r.arms.every(a=>a.status==='CANCELLED'));
});

test('a plan cannot opt into 9B on the experiment caller behalf',async()=>{
 let calls=0;const r=await runPair(specimen,{admit:()=>({admitted:true}),plan:async()=>({decomposition:{tasks:[{...task,allow9B:true}]}}),generate:async()=>{calls++;return {content:'ok',completion:{finishReason:'stop'}};}});
 assert.equal(calls,1);assert.equal(r.arms[1].status,'UNSUPPORTED');
});

test('a planner fallback cannot hide a retained native capacity hold',async()=>{
 const {capacityLedger}=await import('../backend/capacityLedger.js');const id='public-paired-test-hold';let admitted=0,generated=0;
 try{
  const r=await runPair(specimen,{order:['planned','direct'],admit:()=>{admitted++;return {admitted:true};},
   plan:async()=>{assert.equal(capacityLedger.reserve(id,600,10000),true);return {decomposition:{tasks:[{...task,hub:'cloud'}]}};},
   generate:async()=>{generated++;return {content:'ok',completion:{finishReason:'stop'}};}});
  assert.equal(admitted,1);assert.equal(generated,0);assert.equal(r.arms[0].reason,'NATIVE_CAPACITY_NOT_IDLE');assert.equal(r.arms[1].status,'BLOCKED');assert.equal(capacityLedger.reservedRamMb,600);
 }finally{capacityLedger.release(id);}
});

test('capped output retains bounded finish evidence and timing counters without becoming completed',async()=>{
 const r=await runPair(specimen,{admit:()=>({admitted:true}),plan:async()=>plan,generate:async()=>({content:'partial public output',completion:{finishReason:'length',secret:'provider detail'},timings:{predicted_n:512,predicted_ms:2000,secret:'provider detail'}})});
 assert.equal(r.status,'INCOMPLETE');
 for(const arm of r.arms){assert.equal(arm.status,'INCOMPLETE');assert.equal(arm.output,null);assert.equal(arm.completion.finishReason,'length');assert.equal(arm.completion.outputCapped,true);assert.equal(arm.timings.predicted_n,512);assert.equal(arm.timings.predicted_ms,2000);}
 assert.ok(!JSON.stringify(r).includes('provider detail'));
});
test('unknown termination remains unknown while preserving valid counters',async()=>{
 const r=await runPair(specimen,{admit:()=>({admitted:true}),plan:async()=>plan,generate:async()=>({content:'PUBLIC',completion:{finishReason:'invented'},timings:{predicted_n:4,predicted_ms:-5}})});
 for(const arm of r.arms){assert.equal(arm.completion.finishReason,'unknown');assert.equal(arm.completion.outputCapped,null);assert.equal(arm.timings.predicted_n,4);assert.equal(arm.timings.predicted_ms,null);assert.equal(arm.status,'INCOMPLETE');}
});
