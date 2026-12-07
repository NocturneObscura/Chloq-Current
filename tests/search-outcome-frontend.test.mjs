import test from 'node:test';
import assert from 'node:assert/strict';
import {frontend,planFor,task} from './fixtures/final-memory-harness.mjs';

const failed = {taskId:1,ok:false,error:'PUBLIC transport failure',web_search:{status:'acquisition_unavailable'}};
test('failed worker exposes fixed retrieval failure beside the final answer, without admitting history',async()=>{
 const f=frontend({responses:{1:failed}});await f.send();
 assert.match(f.main(),/Task 1: Web retrieval failed\. Current facts could not be verified\. Try again later\./);
 assert.equal(f.history().length,0);
});
test('unsupported evidence is distinct from failed acquisition even when local answer completes',async()=>{
 const f=frontend({responses:{1:{taskId:1,output:'PUBLIC_MODEL_ANSWER',web_search:{status:'no_supported_evidence'}}}});await f.send();
 assert.match(f.main(),/Task 1: No usable web evidence was retrieved\. Current facts could not be verified\./);
 assert.doesNotMatch(f.main(),/Web retrieval failed/);
 assert.ok(f.history().some(x=>x.content==='PUBLIC_MODEL_ANSWER'));
 assert.ok(!JSON.stringify(f.history()).includes('usable web evidence'));
});
test('mixed task failures retain the task-specific observation next to successful output',async()=>{
 const f=frontend({plan:planFor([task(1),task(2)]),responses:{1:failed,2:{taskId:2,output:'PUBLIC_OTHER_ANSWER'}}});await f.send();
 assert.match(f.main(),/Task 1: Web retrieval failed/);assert.match(f.main(),/PUBLIC_OTHER_ANSWER/);
 assert.ok(!JSON.stringify(f.history()).includes('Web retrieval failed'));
});
test('available evidence adds no failure notice',async()=>{
 const f=frontend({responses:{1:{taskId:1,output:'PUBLIC_OK',web_search:{status:'available'}}}});await f.send();
 assert.doesNotMatch(f.main(),/class="search-outcome-notice"/);
});
test('malformed, unknown, wrong-task and response-private metadata cannot create a notice',async()=>{
 for(const patch of [
  {web_search:{status:'acquisition_unavailable',detail:'<img src=x onerror=BAD()>'}},
  {web_search:{status:'<script>BAD()</script>'}}, {web_search:['acquisition_unavailable']},
  {taskId:2},{taskId:'1'},{private_mode:true},{privateMode:true},{project_memory:{}}
 ]){
  const f=frontend({responses:{1:{...failed,...patch}}});await f.send();
  assert.doesNotMatch(f.main(),/class="search-outcome-notice"/);
 }
});
test('private turns ignore forged public acquisition metadata',async()=>{
 const f=frontend({responses:{1:failed}});f.run('setConversationPrivacy(true)');await f.send();
 assert.doesNotMatch(f.main(),/class="search-outcome-notice"/);
});
test('a project input event without an accepted transition preserves the current pending notice',async()=>{
 let release,held=false;const gate=new Promise(resolve=>release=resolve);
 const f=frontend({handler:async(url)=>url==='/api/orchestrate'
  ?{ok:true,json:async()=>planFor([task()])}:(held=true,gate)});
 const pending=f.send();while(!held)await new Promise(resolve=>setImmediate(resolve));
 f.get('memory-project-input').value='chloq';f.get('memory-project-input').listeners.change?.();
 release({ok:false,status:500,json:async()=>failed});await pending;
 assert.match(f.main(),/Task 1: Web retrieval failed/);
});
test('project transition revokes pending notices even when the project returns to its original slug',async()=>{
 let release,held=false;const gate=new Promise(resolve=>release=resolve);
 const f=frontend({handler:async(url)=>url==='/api/orchestrate'
  ?{ok:true,json:async()=>planFor([task()])}
  :(held=true,gate)});
 const pending=f.send();while(!held)await new Promise(resolve=>setImmediate(resolve));
 f.get('memory-project-input').value='different-public-project';f.context.window.chloqProjectContextChanged();
 f.get('memory-project-input').value='chloq';f.context.window.chloqProjectContextChanged();
 release({ok:false,status:500,json:async()=>failed});await pending;
 assert.doesNotMatch(f.main(),/class="search-outcome-notice"/);
});
test('project transition after observation and before final render revokes accepted notices',async()=>{
 const f=frontend({responses:{1:failed}});let release,held=false;
 const gate=new Promise(resolve=>release=resolve);
 f.context.setTimeout=(callback,ms)=>{
  if(ms===150&&!held){held=true;gate.then(callback);}else queueMicrotask(callback);return 0;
 };
 const pending=f.send();while(!held)await new Promise(resolve=>setImmediate(resolve));
 f.context.window.chloqProjectContextChanged();release();await pending;
 assert.doesNotMatch(f.main(),/class="search-outcome-notice"/);
});
