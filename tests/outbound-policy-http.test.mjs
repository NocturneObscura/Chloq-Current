import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {spawn} from 'node:child_process';import {fileURLToPath} from 'node:url';
const PNG='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO3ZC1sAAAAASUVORK5CYII=';
async function fixture(run,{key=true,budget=180000}={}){
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-direct-cloud-')),keys=path.join(temp,'keys'),notes=path.join(temp,'notes');fs.mkdirSync(keys);
 const child=spawn(process.execPath,['--import','./tests/fixtures/outbound-policy-mocks.mjs','backend/server.js'],{cwd:fileURLToPath(new URL('..',import.meta.url)),env:{...process.env,CHLOQ_HOST:'127.0.0.1',CHLOQ_PORT:'0',CHLOQ_KEYSTORE_DIR:keys,CHLOQ_PROJECT_MEMORY_DIR:notes,CHLOQ_ARCHITECTURE_V2:'1',CHLOQ_REQUEST_BUDGET_MS:String(budget),GEMINI_API_KEY:'',GOOGLE_API_KEY:'',NVIDIA_API_KEY:''},stdio:['ignore','pipe','pipe']});
 let logs='';const collect=c=>logs=(logs+c).slice(-32768);child.stderr.on('data',collect);
 try{
  const base=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('direct cloud startup timeout')),10000);child.stdout.on('data',c=>{collect(c);const m=logs.match(/localhost:(\d+)/);if(m){clearTimeout(timer);resolve('http://127.0.0.1:'+m[1]);}});child.once('exit',()=>{clearTimeout(timer);reject(Error('direct cloud early exit'));});});
  const post=async(route,body)=>{const response=await fetch(base+'/api/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});return{status:response.status,data:await response.json()};};
  if(key)assert.equal((await post('keys/add',{provider:'gemini',key:'fixture-direct-cloud-key'})).status,200);
  const rows=name=>{const p=path.join(keys,name);return fs.existsSync(p)?fs.readFileSync(p,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse):[];};
  const events=()=>rows('direct-cloud-events.jsonl'),audit=()=>rows('request-audit.jsonl');
  const plan=async(prompt,extra={})=>{const p=await post('orchestrate',{prompt,executionMode:'cloud',...extra});assert.equal(p.status,200,JSON.stringify(p));return p.data;};
  const work=(p,prior=[],extra={})=>{const t=p.decomposition.tasks[0];return{taskId:t.id,description:t.description,hub:t.hub,needs_web:t.needs_web,reasoning_type:t.reasoning_type??'unknown',hub_hint:t.hub_hint,complexity:t.original_complexity??null,selected_model:t.selected_model||undefined,allow9B:t.allow9B===true,interaction:p.metadata.interaction,conversationHistory:[...prior,{role:'user',content:p.metadata.original_prompt}],...extra};};
  await run({post,events,audit,plan,work,notes});
 }finally{if(child.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('direct cloud cleanup timeout')),10000);child.once('exit',()=>{clearTimeout(timer);resolve();});});}fs.rmSync(temp,{recursive:true,force:true});}
}

test('legacy no-browse veto dominates task inference while legitimate local completion survives',()=>fixture(async({post,events})=>{
 const before=events().length;
 const r=await post('execute-task',{taskId:1,prompt:'PUBLIC unused alias',description:'Do not browse. Explain stock market vocabulary.',hub:'local',needs_web:false,reasoning_type:'simple_qa',complexity:30,selected_model:'smollm3-3b'});
 assert.equal(r.status,200);assert.equal(r.data.execution_status,'completed');
 assert.equal(events().slice(before).filter(e=>e.stage==='search'||e.stage==='gemini').length,0);
}));
test('issued no-cloud policy survives rewritten descriptions and rejects widening before consuming correct retry',()=>fixture(async({post,work,events,audit})=>{
 const response=await post('orchestrate',{prompt:'PUBLIC original request',outboundPermissions:{web:true,cloud:false}});
 assert.equal(response.status,200);const p=response.data,body=work(p);
 const before=events().length,priorAudit=audit().length;
 const bad=await post('execute-task',{...body,outboundPermissions:{web:true,cloud:true}});
 assert.equal(bad.status,403);assert.equal(events().length,before);assert.equal(audit().length,priorAudit);
 const good=await post('execute-task',body);assert.equal(good.status,200);assert.equal(good.data.execution_status,'completed');
 assert.equal(events().slice(before).filter(e=>['search','gemini'].includes(e.stage)).length,0);
}));
test('direct cloud permits cloud independently from web and explicit no-cloud conflicts refuse before dispatch',()=>fixture(async({post,plan,work,events})=>{
 const p=await plan('PUBLIC explanation',{outboundPermissions:{web:false,cloud:true}});
 const r=await post('execute-task',work(p));assert.equal(r.status,200);assert.equal(r.data.execution_status,'completed');assert.equal(events().at(-1).stage,'gemini');
 const before=events().length;
 for(const extra of [{outboundPermissions:{cloud:false}},{prompt:'Do not use cloud. PUBLIC explanation'},{outboundPermissions:{web:'false'}}]){
  const bad=await post('orchestrate',{prompt:'PUBLIC explanation',executionMode:'cloud',...extra});assert.ok([400,403].includes(bad.status));
 }
 assert.equal(events().length,before);
}));
test('issued intact workers receive the current request once without losing identical earlier turns',()=>fixture(async({post,plan,work,events})=>{
 const original='PUBLIC correction: replace only the second digit. Return exactly four digits.';
 const prior=[{role:'user',content:original},{role:'assistant',content:'PUBLIC prior answer'}];
 const expected=[...prior,{role:'user',content:original}];
 const cloudTurns=()=>events().filter(e=>e.stage==='gemini').at(-1).contents.map(turn=>({
  role:turn.role==='model'?'assistant':'user',content:turn.parts[0].text
 }));
 const local=await post('orchestrate',{prompt:original,conversationHistory:prior,outboundPermissions:{web:false,cloud:false}});
 assert.equal(local.status,200);
 assert.equal(local.data.decomposition.tasks.length,1);
 assert.equal((await post('execute-task',work(local.data,prior))).data.execution_status,'completed');
 const localTurns=events().filter(e=>e.stage==='local-worker').at(-1).messages.filter(turn=>turn.role!=='system');
 assert.deepEqual(localTurns,expected);

 const cloud=await plan(original,{conversationHistory:prior,outboundPermissions:{web:false,cloud:true}});
 assert.equal((await post('execute-task',work(cloud,prior))).data.execution_status,'completed');
 assert.deepEqual(cloudTurns(),expected);

 const fallbackPrompt='PUBLIC_LOCAL_FAIL '+original;
 const fallback=await post('orchestrate',{prompt:fallbackPrompt,conversationHistory:prior,outboundPermissions:{web:false,cloud:true}});
 assert.equal(fallback.status,200);
 assert.equal(fallback.data.decomposition.tasks[0].hub,'local');
 const recovered=await post('execute-task',work(fallback.data,prior));
 assert.equal(recovered.data.execution_status,'completed');
 assert.equal(recovered.data.executed_hub,'cloud');
 assert.deepEqual(cloudTurns(),[...prior,{role:'user',content:fallbackPrompt}]);
}));
test('legacy explicit no-cloud blocks credential resolution and all provider dispatch',()=>fixture(async({post,events,audit})=>{
 const before=events().length,prior=audit().length;
 const r=await post('execute-task',{taskId:1,prompt:'PUBLIC unused alias',description:'Do not use cloud. PUBLIC task',hub:'cloud',needs_web:false,reasoning_type:'simple_qa'});
 assert.equal(r.status,403);assert.equal(events().length,before);assert.equal(audit().length,prior);
}));

test('malformed reload denies actual HTTP cloud and search before credentials or transport and repaired config recovers',()=>fixture(async({post,events,audit,notes})=>{
 const file=path.join(notes,'..','keys','config-fixture.json');
 const local={taskId:1,description:'PUBLIC current stock price',hub:'local',needs_web:true,reasoning_type:'research_lookup',complexity:30,selected_model:'smollm3-3b'};
 const before=events().length,prior=audit().length;
 fs.writeFileSync(file,'{bad');
 try{
  for(const task of [local,{...local,hub:'cloud',selected_model:undefined}]){
   const r=await post('execute-task',task);assert.equal(r.status,503);assert.match(r.data.error,/OUTBOUND_CONFIG_UNAVAILABLE/);
  }
  assert.equal(events().length,before);assert.equal(audit().length,prior);
 }finally{fs.unlinkSync(file);}
 const good=await post('execute-task',local);assert.equal(good.status,200);assert.equal(good.data.execution_status,'completed');assert.ok(events().slice(before).some(e=>e.stage==='search'));
}));
test('issued tools-only graph rejects permission widening before consuming its valid retry',()=>fixture(async({post,events})=>{
 const {planStructuredTool}=await import('../backend/structuredToolPlanner.js');
 const p=await post('orchestrate',{prompt:'Convert 250 cm to m',outboundPermissions:{web:false,cloud:false}});assert.equal(p.status,200);
 const body={taskId:1,interaction:p.data.metadata.interaction,conversationHistory:[],graph:planStructuredTool('Convert 250 cm to m')},before=events().length;
 for(const permissions of [{cloud:true},{web:'false'}]){
  const bad=await post('execute-graph',{...body,outboundPermissions:permissions});assert.ok([400,403].includes(bad.status));
 }
 const good=await post('execute-graph',body);assert.equal(good.status,200);assert.equal(good.data.executionStatus,'completed');assert.equal(events().length,before);
}));
test('issued explicit arithmetic completes through the local tool without a provider call',()=>fixture(async({post,work,events,audit})=>{
 const before=events().length,prior=audit().length;
 const request='Calculate 16 / (1 + 3) - 0.1';
 const p=await post('orchestrate',{prompt:request,outboundPermissions:{web:false,cloud:false}});
 assert.equal(p.status,200);
 assert.equal(p.data.decomposition.tasks[0].selected_model,'local:structured-tool');
 const r=await post('execute-task',work(p.data,[],{conversationHistory:[]}));
 assert.equal(r.status,200);
 assert.equal(r.data.execution_status,'completed');
 assert.equal(r.data.llm_inference,false);
 assert.equal(r.data.verification.supported[0].outputs.value,'3.9');
 assert.equal(events().length,before);
 assert.equal(audit().length,prior);
}));
test('a local generation failure under no-cloud policy cannot read fallback credentials or dispatch cloud',()=>fixture(async({post,events,audit})=>{
 const before=events().length,prior=audit().length;
 const r=await post('execute-task',{taskId:1,description:'Do not use cloud. PUBLIC_LOCAL_FAIL',hub:'local',needs_web:false,reasoning_type:'simple_qa',complexity:30,selected_model:'smollm3-3b'});
 assert.equal(r.status,200);
 assert.equal(r.data.execution_status,'unavailable');
 assert.equal(r.data.executed_hub,null);
 assert.equal(r.data.model_used,'none');
 assert.equal(r.data.output,'The local model could not complete the task. Cloud fallback is disabled for this request.');
 assert.ok(events().slice(before).some(e=>e.stage==='local-worker'));
 assert.equal(events().slice(before).filter(e=>['gemini','search','forbidden-native-https'].includes(e.stage)).length,0);
 assert.equal(audit().slice(prior).filter(e=>e.url==='CREDENTIAL_RESOLUTION_ATTEMPT').length,0);
}));

test('a local generation failure with cloud permitted but unconfigured reports an unavailable worker',()=>fixture(async({post,events})=>{
 const r=await post('execute-task',{taskId:1,description:'PUBLIC_LOCAL_FAIL',hub:'local',needs_web:false,reasoning_type:'simple_qa',complexity:30,selected_model:'smollm3-3b'});
 assert.equal(r.status,200);
 assert.equal(r.data.execution_status,'unavailable');
 assert.equal(r.data.executed_hub,null);
 assert.equal(r.data.output,'The local model could not complete the task. No cloud provider is configured.');
 assert.ok(events().some(e=>e.stage==='local-worker'));
 assert.equal(events().filter(e=>['gemini','forbidden-native-https'].includes(e.stage)).length,0);
},{key:false}));

test('issued hybrid composer receives both worker outputs and the original request exactly once',()=>fixture(async({post,work,events})=>{
 const original='PUBLIC_MULTIPART_COMPOSITION. Translate hello and multiply 17 by 23 in volts. Output JSON only. Do not browse.';
 const r=await post('orchestrate',{prompt:original,outboundPermissions:{cloud:true,web:false}});
 assert.equal(r.status,200,JSON.stringify(r.data));
 const plan=r.data,tasks=plan.decomposition.tasks;
 assert.deepEqual(tasks.map(t=>t.hub),['local','cloud','cloud']);
 assert.deepEqual(tasks[1].depends_on,[1]);
 assert.equal(plan.metadata.final_answer_task_id,3);
 const bodyFor=(t,partialInput='')=>work(plan,[],{
  taskId:t.id,description:t.description,hub:t.hub,needs_web:t.needs_web,reasoning_type:t.reasoning_type,
  hub_hint:t.hub_hint,complexity:t.original_complexity,selected_model:t.selected_model||undefined,partialInput
 });
 const before=events().length;
 assert.equal((await post('execute-task',bodyFor(tasks[2]))).status,409);
 assert.equal(events().length,before);
 assert.equal((await post('execute-task',bodyFor(tasks[1]))).status,409);
 assert.equal(events().length,before);
 const first=await post('execute-task',bodyFor(tasks[0]));
 assert.equal(first.data.execution_status,'completed');
 assert.equal((await post('execute-task',bodyFor(tasks[1],first.data.output+' extra'))).status,403);
 const second=await post('execute-task',bodyFor(tasks[1],first.data.output));
 assert.equal(second.data.execution_status,'completed');
 assert.equal(second.data.output,'391 🌱\n\nPUBLIC_CALCULATION');
 const outputs=[first.data.output,second.data.output];
 const beforeComposition=events().length;
 assert.equal((await post('execute-task',bodyFor(tasks[2],outputs.join('\n\n')+' extra'))).status,403);
 assert.equal((await post('execute-task',{...bodyFor(tasks[2],outputs.join('\n\n')),conversationHistory:[]})).status,403);
 assert.equal(events().length,beforeComposition);
 const final=await post('execute-task',bodyFor(tasks[2],outputs.join('\n\n')));
 assert.equal(final.data.execution_status,'completed');
 const received=events().filter(e=>e.stage==='gemini').at(-1).contents.map(turn=>turn.parts[0].text);
 assert.equal(received[0],original);
 assert.equal(received.filter(text=>text.includes(original)).length,1);
 assert.match(received[1],/Follow its requirements and output format/);
 assert.ok(received[1].includes(outputs.join('\n\n')));
 assert.equal(events().filter(e=>e.stage==='search').length,0);
}));

test('an explicit evidence request cannot complete through a split that omitted retrieval',()=>fixture(async({post,events})=>{
 const prompt='Search the web for evidence about synthetic orchids. Return source URLs. PUBLIC_MULTIPART_COMPOSITION';
 const denied=await post('orchestrate',{prompt,outboundPermissions:{cloud:true,web:false}});
 assert.equal(denied.status,403);
 assert.equal(denied.data.error,'OUTBOUND_WEB_DENIED');
 assert.deepEqual(events(),[]);

 const permissions={cloud:true,web:true};
 const omitted=await post('orchestrate',{prompt,outboundPermissions:permissions});
 assert.equal(omitted.status,503);
 assert.equal(omitted.data.error,'REQUIRED_SEARCH_NOT_PLANNED');
 assert.deepEqual(events().map(row=>row.stage),['planner','validator']);
 for(const description of [`Summarize the quoted sentence: "${prompt}"`,'Write a fictional roadmap for synthetic orchids.']){
  const accepted=await post('orchestrate',{prompt:description,outboundPermissions:permissions});
  assert.equal(accepted.status,200,description);
 }
 const planned=await post('orchestrate',{prompt:prompt+' PUBLIC_WITH_RETRIEVAL',outboundPermissions:permissions});
 assert.equal(planned.status,200);
 assert.ok(planned.data.decomposition.tasks.some(task=>task.needs_web===true));
}));

test('intact fallback keeps requested web evidence mandatory when execution narrows consent',()=>fixture(async({post,work,events})=>{
 const prompt='Search the web for a synthetic orchid reference. PUBLIC_SEARCH_PLANNER_FAILURE';
 const plan=await post('orchestrate',{prompt,outboundPermissions:{cloud:true,web:true}});
 assert.equal(plan.status,200);
 assert.equal(plan.data.decomposition.tasks[0].needs_web,true);
 const before=events().length,body=work(plan.data);
 const narrowed=await post('execute-task',{...body,outboundPermissions:{web:false}});
 assert.equal(narrowed.status,403);
 assert.equal(narrowed.data.error,'OUTBOUND_WEB_DENIED');
 assert.equal(events().length,before);
}));

test('issued approval sum stays local and returns an exact total',()=>fixture(async({post,work,events,audit})=>{
 const before=events().length,prior=audit().length;
 const prompt='Sum approved amounts:\nA | APPROVED | +42\nB | REJECTED | +1000\nC | APPROVED | -8';
 const p=await post('orchestrate',{prompt,outboundPermissions:{web:false,cloud:false}});
 assert.equal(p.status,200);
 assert.equal(p.data.decomposition.tasks[0].selected_model,'local:structured-tool');
 const r=await post('execute-task',work(p.data,[],{conversationHistory:[]}));
 assert.equal(r.status,200);
 assert.equal(r.data.execution_status,'completed');
 assert.equal(r.data.llm_inference,false);
 assert.equal(r.data.verification.supported[0].outputs.value,'34');
 assert.match(r.data.output,/^34\nPrecision: exact_integer\./);
 assert.equal(events().length,before);
 assert.equal(audit().length,prior);
}));

test('malformed standalone approval commands refuse before model planning',()=>fixture(async({post,events,audit})=>{
 const before=events().length,prior=audit().length;
 for(const prefix of ['', '#private ']){
  for(const table of ['', '\nA | UNKNOWN | +10','\nA | APPROVED | +1\nA | REJECTED | +2']){
   const r=await post('orchestrate',{prompt:prefix+'Sum approved amounts:'+table,outboundPermissions:{web:false,cloud:false}});
   assert.equal(r.status,400);
   assert.equal(r.data.error,'APPROVAL_TABLE_INVALID');
  }
 }
 assert.equal(events().length,before);
 assert.equal(audit().length,prior);
}));

test('offline planner failure preserves one intact admitted local worker',()=>fixture(async({post,work,events})=>{
 const prompt='PUBLIC_SEARCH_PLANNER_FAILURE Which courier is both insured and under 20 kg? Return only its name.';
 const prior=[{role:'user',content:'Cedar is insured but weighs 20 kg. Iris is insured and weighs 19 kg.'}];
 const start=events().length;
 const p=await post('orchestrate',{prompt,conversationHistory:prior,outboundPermissions:{web:false,cloud:false}});
 assert.equal(p.status,200);
 assert.equal(p.data.decomposition.tasks.length,1);
 const task=p.data.decomposition.tasks[0];
 assert.equal(task.description,prompt);
 assert.equal(task.hub,'local');
 const issued=work(p.data,prior);
 const {interaction,...unissued}=issued;
 const rejected=await post('execute-task',{...unissued,outboundPermissions:{web:false,cloud:false}});
 assert.equal(rejected.data.execution_status,'unavailable');
 assert.equal(rejected.data.policy_reason,'MODEL_INVOCATION_BLOCKED');
 assert.deepEqual(events().slice(start).map(event=>event.stage),['planner']);
 const r=await post('execute-task',issued);
 assert.equal(r.data.execution_status,'completed');
 const dispatched=events().slice(start);
 assert.deepEqual(dispatched.map(e=>e.stage),['planner','local-worker']);
 assert.deepEqual(dispatched[1].messages.filter(turn=>turn.role!=='system'),[...prior,{role:'user',content:prompt}]);
}));
