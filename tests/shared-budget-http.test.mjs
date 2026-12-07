import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
async function fixture(fn,{clock=false,tools=false}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-shared-controls-'));
 const child=spawn(process.execPath,['--import',clock?'./tests/fixtures/shared-budget-clock-controls.mjs':'./tests/fixtures/shared-budget-mocks.mjs','backend/server.js'],{
  cwd:fileURLToPath(new URL('..',import.meta.url)),env:{...process.env,CHLOQ_PORT:'0',CHLOQ_HOST:'127.0.0.1',CHLOQ_KEYSTORE_DIR:dir,
   CHLOQ_ARCHITECTURE_V2:tools?'1':'0',CHLOQ_REQUEST_BUDGET_MS:clock?'600':'2000',CHLOQ_BUDGET_ARM:'positive',
   CHLOQ_BUDGET_FIXTURE_CLOUD:clock?'0':'1',GEMINI_API_KEY:'synthetic-only',GOOGLE_API_KEY:'',NVIDIA_API_KEY:''},stdio:['ignore','pipe','pipe']});
 let logs='';const collect=c=>{logs=(logs+c).slice(-131072);};child.stderr.on('data',collect);
 try{
  const base=await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('startup timeout '+logs)),10000);
   child.stdout.on('data',c=>{collect(c);const m=logs.match(/localhost:(\d+)/);if(m){clearTimeout(t);resolve('http://127.0.0.1:'+m[1]);}});
   child.once('exit',()=>{clearTimeout(t);reject(Error('server exit '+logs));});});
  const events=()=>{const p=path.join(dir,'budget-events.jsonl');return fs.existsSync(p)?fs.readFileSync(p,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse):[];};
  const post=async(route,payload,signal)=>{
   const response=await fetch(base+'/api/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:signal??AbortSignal.timeout(10000)});
   return {status:response.status,data:await response.json()};
  };
  const issuedTasks=new Map();
  const plan=async(extra={})=>{
   const p=await post('orchestrate',{prompt:'PUBLIC_BUDGET_PLAN',...extra});
   assert.equal(p.status,200);assert.ok(p.data.metadata.interaction);issuedTasks.set(p.data.metadata.interaction.handle,p.data);return p.data.metadata;
  };
  const task=(identity,id=1,extra={})=>{const plan=issuedTasks.get(identity?.handle),t=plan?.decomposition.tasks.find(t=>t.id===id);
    return {taskId:id,hub:t?.hub??'cloud',description:t?.description??'PUBLIC_BUDGET_TASK_1',complexity:t?(Number.isFinite(t.original_complexity)?t.original_complexity:null):20,
      reasoning_type:t?(t.reasoning_type??'unknown'):'extraction',needs_web:t?t.needs_web:false,hub_hint:t?.hub_hint,selected_model:t?.selected_model||undefined,allow9B:t?.allow9B===true,interaction:identity,
      ...(plan?.metadata.final_answer_task_id?{conversationHistory:[{role:'user',content:plan.metadata.original_prompt}]}:{}),...extra};};
  const wait=async pred=>{const end=performance.now()+5000;while(!pred()){if(performance.now()>end)throw Error('fixture event timeout');await new Promise(r=>setTimeout(r,2));}};
  await fn({post,plan,task,events,wait,logs:()=>logs,dir});
 }finally{
  if(child.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('fixture cleanup timeout')),10000);child.once('exit',()=>{clearTimeout(t);resolve();});});}
  fs.rmSync(dir,{recursive:true,force:true});
 }
}
test('HTTP scope/private/replay controls refuse before model work and retain distinct tasks',()=>fixture(async({post,plan,task,events,wait})=>{
 const a=await plan(),b=await plan(),privateA=await plan({privateMode:true}),privateB=await plan({privateMode:true});
 for(const identity of [null,{}, {handle:a.interaction.handle},{...a.interaction,scope:[a.interaction.scope]},
   {...a.interaction,scope:b.interaction.scope}]){
  const before=events().filter(e=>e.type==='DISPATCH').length;
  assert.equal((await post('execute-task',task(identity))).status,403);
  assert.equal(events().filter(e=>e.type==='DISPATCH').length,before);
 }
 assert.equal((await post('execute-task',task(privateA.interaction,1,{privateMode:false}))).status,403);
 assert.equal((await post('execute-task',task(privateA.interaction,1,{privateMode:true,privacyToken:privateB.privacy_token}))).status,403);
 assert.equal((await post('orchestrate',{prompt:'PUBLIC_BUDGET_PLAN',interaction:a.interaction})).status,409);
 const beforeWave=events().filter(e=>e.type==='DISPATCH'&&e.phase==='wave').length;
 const pending=post('execute-task',task(a.interaction));
 await wait(()=>events().filter(e=>e.type==='DISPATCH'&&e.phase==='wave').length>beforeWave);
 assert.equal((await post('execute-task',task(a.interaction,1,{remainingMs:180000,apiKey:'rotated-synthetic'}))).status,409);
 assert.equal((await pending).data.execution_status,'completed');
 assert.equal((await post('execute-task',task(a.interaction))).status,409);
 assert.equal((await post('execute-task',task(a.interaction,2,{partialInput:'PUBLIC_OUTPUT'}))).data.execution_status,'completed');
 const priv=await post('execute-task',task(privateA.interaction,1,{privateMode:true,privacyToken:privateA.privacy_token}));
 assert.equal(priv.data.execution_status,'completed');assert.equal(priv.data.executed_hub,'local');
 for(const value of [a.interaction.handle,a.interaction.scope,privateA.privacy_token])assert.ok(!JSON.stringify(events()).includes(value));
}));
test('explicit cancellation cancels siblings and leaves unrelated interactions and standalone requests alive',()=>fixture(async({post,plan,task,events,wait})=>{
 const a=await plan(),b=await plan();const before=events().filter(e=>e.type==='DISPATCH'&&e.phase==='wave').length;
 const pending=post('execute-task',task(a.interaction));
 await wait(()=>events().filter(e=>e.type==='DISPATCH'&&e.phase==='wave').length>before);
 const cancel=await post('cancel-interaction',{interaction:a.interaction});assert.equal(cancel.status,200);assert.equal(cancel.data.native_quiescence,'unconfirmed');
 assert.equal((await pending).status,409);assert.equal((await post('execute-task',task(a.interaction,2))).status,409);
 assert.equal((await post('execute-task',task(b.interaction))).data.execution_status,'completed');
 const single=task(undefined);delete single.interaction;assert.equal((await post('execute-task',single)).data.execution_status,'completed');
}));
test('participating HTTP disconnect cancels the interaction without reviving a task',()=>fixture(async({post,plan,task,events,wait})=>{
 const a=await plan(),controller=new AbortController();const before=events().filter(e=>e.type==='DISPATCH'&&e.phase==='wave').length;
 const pending=post('execute-task',task(a.interaction),controller.signal).then(()=>null,e=>e);
 await wait(()=>events().filter(e=>e.type==='DISPATCH'&&e.phase==='wave').length>before);
 controller.abort();assert.ok(await pending);await wait(()=>events().some(e=>e.type==='HTTP_DISCONNECT'));
 const count=events().filter(e=>e.type==='DISPATCH').length;assert.equal((await post('execute-task',task(a.interaction,2))).status,409);
 assert.equal(events().filter(e=>e.type==='DISPATCH').length,count);
}));
test('restart loses old authority and supplied expired-looking metadata never becomes standalone',async()=>{
 let identity;await fixture(async({plan})=>{identity=(await plan()).interaction;});
 await fixture(async({post,task,events})=>{const result=await post('execute-task',task(identity));assert.equal(result.status,403);assert.equal(events().filter(e=>e.type==='DISPATCH').length,0);});
});
test('expiry cannot be extended by client fields; later unrelated interaction still completes',()=>fixture(async({post,plan,task,events})=>{
 const a=await plan();await new Promise(r=>setTimeout(r,1950));const b=await plan();
 const before=events().filter(e=>e.type==='DISPATCH').length;
 const expired=await post('execute-task',task(a.interaction,1,{remainingMs:180000,deadlineMs:Date.now()+180000,idempotencyKey:'rotated-public-key',apiKey:'rotated-synthetic'}));
 assert.ok([403,504].includes(expired.status));assert.equal(events().filter(e=>e.type==='DISPATCH').length,before);
 assert.equal((await post('execute-task',task(b.interaction))).data.execution_status,'completed');
}));
test('suspend between context probe and dispatch expires shared clock before fresh request clock',()=>fixture(async({post,plan,task,events,dir})=>{
 const a=await plan(),local=task(a.interaction);assert.equal(local.hub,'local');
 const before=events().filter(e=>e.type==='DISPATCH').length;fs.writeFileSync(path.join(dir,'budget-clock'),'400');
 const result=await post('execute-task',local);
 assert.equal(result.status,504);assert.equal(events().filter(e=>e.type==='DISPATCH').length,before);
},{clock:true}));
test('shared expiry between context probes prevents later tokenize and props work',()=>fixture(async({post,plan,task,dir})=>{
 const a=await plan(),local=task(a.interaction);assert.equal(local.hub,'local');
 const file=path.join(dir,'request-audit.jsonl');const count=fs.readFileSync(file,'utf8').trim().split('\n').length;
 fs.writeFileSync(path.join(dir,'budget-clock'),'400-template');
 const result=await post('execute-task',local);assert.equal(result.status,504);
 const after=fs.readFileSync(file,'utf8').trim().split('\n').slice(count).map(JSON.parse);
 assert.ok(after.some(e=>e.url.endsWith('/apply-template')));
 assert.ok(!after.some(e=>e.url.endsWith('/tokenize')||e.url.endsWith('/props')));
},{clock:true}));
test('shared graph continuation keeps duplicate/cancelled/expired HTTP statuses',()=>fixture(async({post,plan})=>{
 const {planStructuredTool}=await import('../backend/structuredToolPlanner.js');
 const graph=planStructuredTool('Convert 250 cm to m');const a=await plan({prompt:'Convert 250 cm to m'});
 const payload={graph,taskId:1,interaction:a.interaction};
 assert.equal((await post('execute-graph',payload)).data.executionStatus,'completed');
 assert.equal((await post('execute-graph',payload)).status,409);
 const b=await plan({prompt:'Convert 250 cm to m'});await post('cancel-interaction',{interaction:b.interaction});
 assert.equal((await post('execute-graph',{...payload,interaction:b.interaction})).status,409);
 const c=await plan({prompt:'Convert 250 cm to m'});await new Promise(r=>setTimeout(r,2050));
 assert.ok([403,504].includes((await post('execute-graph',{...payload,interaction:c.interaction})).status));
},{tools:true}));

test('a bound graph cannot substitute a different valid operation or consume the correct retry',()=>fixture(async({post,plan})=>{
 const {planStructuredTool}=await import('../backend/structuredToolPlanner.js');
 const a=await plan({prompt:'Convert 250 cm to m'}),identity=a.interaction;
 const bad=await post('execute-graph',{graph:planStructuredTool('Convert 500 cm to m'),taskId:1,interaction:identity});
 assert.equal(bad.status,403);assert.equal(bad.data.error,'GRAPH_REQUEST_REJECTED');
 const correct=await post('execute-graph',{graph:planStructuredTool('Convert 250 cm to m'),taskId:1,interaction:identity});
 assert.equal(correct.status,200);assert.equal(correct.data.executionStatus,'completed');
},{tools:true}));

test('the normal worker route cannot bypass issued structured operation identity or switch its family',()=>fixture(async({post,plan,task})=>{
 const a=await plan({prompt:'Convert 250 cm to m'}),payload=task(a.interaction,1,{description:'Convert 250 cm to m',hub:'local',selected_model:'local:structured-tool'});
 for(const extra of [{description:'Convert 500 cm to m'},{selected_model:'smollm3-3b'},{selected_model:undefined},{partialInput:'PUBLIC_ADDED_CONTEXT'},{imageData:'PUBLIC_ADDED_IMAGE'},{needs_web:true}]){
  const r=await post('execute-task',{...payload,...extra});assert.ok([400,403].includes(r.status),JSON.stringify(r));
 }
 const correct=await post('execute-task',payload);assert.equal(correct.status,200);assert.equal(correct.data.execution_status,'completed');assert.equal(correct.data.model_used,'local:structured-tool');
},{tools:true}));

test('private graph continuation preserves leading marker semantics, context and token guards',()=>fixture(async({post,plan,events})=>{
 const {planStructuredTool}=await import('../backend/structuredToolPlanner.js');
 const a=await plan({prompt:'#private Convert 250 cm to m',privateMode:true});
 const payload={graph:planStructuredTool('Convert 250 cm to m'),taskId:1,interaction:a.interaction,privateMode:true,privacyToken:a.privacy_token};
 const activity=()=>events().filter(e=>!e.type.startsWith('HTTP_')),before=activity();
 assert.equal((await post('execute-graph',{...payload,graph:planStructuredTool('Convert 500 cm to m')})).status,403);
 assert.equal((await post('execute-graph',{...payload,privacyToken:'bad-public-token'})).status,403);
 for(const extra of [{description:'Convert 500 cm to m'},{description:'hello'},{description:'#private Convert 250 cm to m',partialInput:'PUBLIC_REQUIRED_DEPENDENCY'}]){
  const r=await post('execute-task',{...payload,description:'#private Convert 250 cm to m',hub:'local',...extra});assert.ok([400,403].includes(r.status),JSON.stringify(r));
 }
 for(const extra of [{partialInput:'PUBLIC_REQUIRED_DEPENDENCY'},{imageData:'PUBLIC_REQUIRED_IMAGE'},{hasImage:true},{needs_web:true}])assert.equal((await post('execute-graph',{...payload,...extra})).status,400);
 assert.deepEqual(activity(),before);
 const good=await post('execute-graph',payload);assert.equal(good.status,200);assert.equal(good.data.executionStatus,'completed');
},{tools:true}));

test('non-graph tasks cannot become bound graphs; private images refuse before issuance',()=>fixture(async({post,plan,task,events})=>{
 const {planStructuredTool}=await import('../backend/structuredToolPlanner.js'),graph=planStructuredTool('Convert 250 cm to m');
 const ordinary=await plan();assert.equal((await post('execute-graph',{graph,taskId:1,interaction:ordinary.interaction})).status,403);
 assert.equal((await post('execute-task',task(ordinary.interaction))).data.execution_status,'completed');
 const activity=()=>events().filter(e=>e.type==='DISPATCH'),beforeImage=activity();
 const image=await post('orchestrate',{prompt:'Convert 250 cm to m',privateMode:true,hasImage:true});
 assert.equal(image.status,400);assert.equal(image.data.error,'PRIVATE_IMAGE_UNSUPPORTED');
 assert.equal(image.data.metadata?.interaction,undefined);assert.deepEqual(activity(),beforeImage);
 const privateModel=await plan({prompt:'PUBLIC_BUDGET_TASK_1',privateMode:true});
 const privatePayload=task(privateModel.interaction,1,{hub:'local',privateMode:true,privacyToken:privateModel.privacy_token});
 assert.equal((await post('execute-task',{...privatePayload,description:'Convert 250 cm to m'})).status,403);
 const original=await post('execute-task',privatePayload);assert.equal(original.status,200);assert.equal(original.data.execution_status,'completed');
},{tools:true}));

test('an expired privacy token refuses an otherwise live private interaction before dispatch',()=>fixture(async({post,plan,task,events,dir})=>{
 const a=await plan({privateMode:true});const count=events().filter(e=>e.type==='DISPATCH').length;
 fs.writeFileSync(path.join(dir,'privacy-wall'),String(13*60*60*1000));
 const result=await post('execute-task',task(a.interaction,1,{privateMode:false,privacyToken:a.privacy_token}));
 assert.equal(result.status,403);assert.equal(events().filter(e=>e.type==='DISPATCH').length,count);
},{clock:true}));
