import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {spawn} from 'node:child_process';import {fileURLToPath} from 'node:url';
const PNG='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO3ZC1sAAAAASUVORK5CYII=';
async function fixture(run,{key=true,budget=180000}={}){
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-direct-cloud-')),keys=path.join(temp,'keys'),notes=path.join(temp,'notes');fs.mkdirSync(keys);
 const child=spawn(process.execPath,['--import','./tests/fixtures/direct-cloud-policy-mocks.mjs','backend/server.js'],{cwd:fileURLToPath(new URL('..',import.meta.url)),env:{...process.env,CHLOQ_HOST:'127.0.0.1',CHLOQ_PORT:'0',CHLOQ_KEYSTORE_DIR:keys,CHLOQ_PROJECT_MEMORY_DIR:notes,CHLOQ_ARCHITECTURE_V2:'1',CHLOQ_REQUEST_BUDGET_MS:String(budget),GEMINI_API_KEY:'',GOOGLE_API_KEY:'',NVIDIA_API_KEY:''},stdio:['ignore','pipe','pipe']});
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
test('explicit direct cloud bypasses actual standard planner/validator dispatch and preserves exact history',()=>fixture(async({post,plan,work,events})=>{
 const prompt=' PUBLIC full request 🧭\n'+ '雪'.repeat(900),prior=[{role:'user',content:'PUBLIC earlier exact constraint'},{role:'assistant',content:'PUBLIC earlier answer'}];
 const ordinary=await post('orchestrate',{prompt,conversationHistory:prior});assert.equal(ordinary.status,200);assert.deepEqual(events().map(e=>e.stage),['planner','validator']);
 const before=events().length,p=await plan(prompt,{conversationHistory:prior});assert.equal(p.metadata.execution_mode,'cloud');assert.equal(p.decomposition.tasks[0].description,prompt);assert.equal(events().length,before);
 const result=await post('execute-task',work(p,prior));assert.equal(result.status,200);assert.equal(result.data.execution_status,'completed');assert.equal(result.data.model_used,'fixture-direct-cloud');assert.deepEqual(events().slice(before).map(e=>e.stage),['gemini']);
 const contents=events().at(-1).contents;assert.deepEqual(contents.slice(0,2),prior.map(t=>({role:t.role==='assistant'?'model':'user',parts:[{text:t.content}]})));assert.ok(contents.at(-1).parts[0].text.includes(prompt));
}));
test('direct cloud greetings and structured-looking requests never execute local shortcuts',()=>fixture(async({post,plan,work,events})=>{
 for(const prompt of ['hello','Convert 250 cm to m']){
  const before=events().length,p=await plan(prompt),r=await post('execute-task',work(p));assert.equal(r.status,200);assert.equal(r.data.execution_status,'completed');assert.equal(r.data.model_used,'fixture-direct-cloud');assert.deepEqual(events().slice(before).map(e=>e.stage),['gemini']);
 }
 const legacy=await post('execute-task',{taskId:1,description:'hello',hub:'cloud',conversationHistory:[]});assert.equal(legacy.data.model_used,'local:greeting-rule');
}));
test('invalid, private, sticky-token, marker, memory and simulation modes refuse before any dispatch or note I/O',()=>fixture(async({post,events,audit,notes})=>{
 const privatePlan=await post('orchestrate',{prompt:'PUBLIC private session',privateMode:true});assert.equal(privatePlan.status,200);const token=privatePlan.data.metadata.privacy_token;
 const selector={enabled:true,projectId:'chloq',revision:'12345678-1234-4234-8234-123456789abc:1',noteIds:['n:12345678-1234-4234-8234-123456789abc:1']};
 for(const[extra,status,error]of [
  ...[null,false,0,1,'Cloud','',[],{}].map(executionMode=>[{executionMode},400,'EXECUTION_MODE_INVALID']),
  [{privateMode:true},403,'EXECUTION_MODE_SCOPE_CONFLICT'],[{privateMode:false,privacyToken:token},403,'EXECUTION_MODE_SCOPE_CONFLICT'],
  [{prompt:'PUBLIC #private current'},403,'EXECUTION_MODE_SCOPE_CONFLICT'],[{conversationHistory:[{role:'assistant',content:'PUBLIC #private earlier'}]},403,'EXECUTION_MODE_SCOPE_CONFLICT'],
  [{projectMemory:selector},403,'EXECUTION_MODE_SCOPE_CONFLICT'],[{mockMode:true},400,'EXECUTION_MODE_SIMULATION_UNSUPPORTED'],
  ...[null,'false',0].map(mockMode=>[{mockMode},400,'EXECUTION_MODE_SIMULATION_UNSUPPORTED']),
  ...[null,0,'NaN',{}].map(simulatedComplexity=>[{simulatedComplexity},400,'EXECUTION_MODE_SIMULATION_UNSUPPORTED'])]){
  const before=events().length,priorAudit=audit().length,r=await post('orchestrate',{prompt:'PUBLIC normal request',executionMode:'cloud',...extra});assert.equal(r.status,status,JSON.stringify(extra));assert.equal(r.data.error,error,JSON.stringify(extra));assert.equal(events().length,before);assert.equal(audit().length,priorAudit);assert.equal(fs.existsSync(notes),false);
 }
}));
test('bound direct cloud policy rejects worker/history/image changes before claim and retains valid retry',()=>fixture(async({post,plan,work,events,audit})=>{
 for(const patch of [{hub:'local'},{hub_hint:undefined},{description:'PUBLIC substituted'},{reasoning_type:'simple_qa'},{complexity:10},{needs_web:false},{conversationHistory:[{role:'user',content:'PUBLIC substituted history'}]},{imageData:PNG}]){
  const p=await plan('PUBLIC exact issued direct request'),body=work(p),before=events().length,priorAudit=audit().length,bad=await post('execute-task',{...body,...patch});assert.equal(bad.status,403,JSON.stringify(patch));assert.equal(events().length,before);assert.equal(audit().length,priorAudit);const good=await post('execute-task',body);assert.equal(good.data.execution_status,'completed');
 }
 const p=await plan('PUBLIC image direct request',{hasImage:true}),before=events().length;assert.equal(p.decomposition.tasks[0].hub_hint,'cloud');const result=await post('execute-task',work(p,[],{imageData:PNG}));assert.equal(result.data.execution_status,'completed');assert.deepEqual(events().slice(before).map(e=>e.stage),['gemini']);assert.deepEqual(events().at(-1).contents.at(-1).parts.at(-1),{inlineData:{mimeType:'image/png',data:PNG.split(',')[1]}});
}));
test('all-cloud provider failure is unavailable without local fallback',()=>fixture(async({post,plan,work,events})=>{
 const p=await plan('PUBLIC_CLOUD_OUTAGE exact request'),before=events().length,r=await post('execute-task',work(p));assert.equal(r.status,200);assert.equal(r.data.execution_status,'unavailable');assert.equal(r.data.model_used,'none');assert.deepEqual(events().slice(before).map(e=>e.stage),['gemini']);
}));
test('direct cloud without keys honestly refuses without any model or local fallback',()=>fixture(async({post,plan,work,events})=>{
 const p=await plan('PUBLIC no keys request');const r=await post('execute-task',work(p));assert.equal(r.status,200);assert.equal(r.data.execution_status,'unavailable');assert.equal(r.data.model_used,'none');assert.deepEqual(events(),[]);
},{key:false}));
test('shared cancellation aborts direct cloud and refuses future dispatch',()=>fixture(async({post,plan,work,events})=>{
 const p=await plan('PUBLIC_CLOUD_HOLD request'),pending=post('execute-task',work(p)),deadline=Date.now()+5000;while(!events().some(e=>e.stage==='gemini')&&Date.now()<deadline)await new Promise(r=>setTimeout(r,10));assert.ok(events().some(e=>e.stage==='gemini'));
 const cancelled=await post('cancel-interaction',{interaction:p.metadata.interaction,privateMode:false});assert.equal(cancelled.status,200);const result=await pending;assert.ok([409,504].includes(result.status));assert.ok(events().some(e=>e.stage==='gemini-aborted'));const before=events().length;assert.ok([409,504].includes((await post('execute-task',work(p))).status));assert.equal(events().length,before);
}));
test('cancelling a direct-cloud plan before its worker prevents any provider dispatch',()=>fixture(async({post,plan,work,events,audit})=>{
 const p=await plan('PUBLIC cancelled before worker'),before=events().length,priorAudit=audit().length;
 assert.equal((await post('cancel-interaction',{interaction:p.metadata.interaction,privateMode:false})).status,200);
 const r=await post('execute-task',work(p));assert.equal(r.status,409);assert.equal(events().length,before);assert.equal(audit().length,priorAudit);
}));
test('direct cloud current facts use bounded search and cloud synthesis without local helpers',()=>fixture(async({post,plan,work,events})=>{
 const p=await plan('PUBLIC what is the weather in Delhi today?'),before=events().length,r=await post('execute-task',work(p));assert.equal(r.status,200);assert.equal(r.data.execution_status,'completed');assert.equal(r.data.web_augmented,true);assert.deepEqual(events().slice(before).map(e=>e.stage),['search','gemini']);assert.match(JSON.stringify(events().at(-1).contents),/PUBLIC_DIRECT_CLOUD_EVIDENCE/);
}));
