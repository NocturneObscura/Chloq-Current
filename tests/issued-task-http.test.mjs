import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import{spawn}from'node:child_process';import{fileURLToPath}from'node:url';
async function fixture(run){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-issued-task-'));
 const child=spawn(process.execPath,['--import','./tests/fixtures/interaction-context-mocks.mjs','backend/server.js'],{cwd:fileURLToPath(new URL('..',import.meta.url)),env:{...process.env,CHLOQ_HOST:'127.0.0.1',CHLOQ_PORT:'0',CHLOQ_KEYSTORE_DIR:dir,CHLOQ_ARCHITECTURE_V2:'1',GEMINI_API_KEY:'',GOOGLE_API_KEY:'',NVIDIA_API_KEY:''},stdio:['ignore','pipe','pipe']});
 let logs='';const collect=c=>logs=(logs+c).slice(-65536);child.stderr.on('data',collect);
 try{
  const base=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('issued fixture startup timeout')),10000);child.stdout.on('data',c=>{collect(c);const m=logs.match(/localhost:(\d+)/);if(m){clearTimeout(timer);resolve('http://127.0.0.1:'+m[1]);}});child.once('exit',()=>{clearTimeout(timer);reject(Error('issued fixture early exit'));});});
  const post=async(route,body)=>{const response=await fetch(base+'/api/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});return{status:response.status,data:await response.json()};};
  const read=name=>{const file=path.join(dir,name);return fs.existsSync(file)?fs.readFileSync(file,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse):[];};
  const events=()=>read('context-events.jsonl'),audit=()=>read('request-audit.jsonl');
  const work=(plan,history=[])=>{const t=plan.decomposition.tasks[0];return{taskId:t.id,description:t.description,hub:t.hub,needs_web:t.needs_web,reasoning_type:t.reasoning_type??'unknown',hub_hint:t.hub_hint,complexity:Number.isFinite(t.original_complexity)?t.original_complexity:null,selected_model:t.selected_model||undefined,allow9B:t.allow9B===true,interaction:plan.metadata.interaction,privateMode:plan.metadata.private_mode===true,privacyToken:plan.metadata.privacy_token,conversationHistory:history};};
  await run({post,events,audit,work});
 }finally{if(child.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('issued fixture cleanup timeout')),10000);child.once('exit',()=>{clearTimeout(timer);resolve();});});}fs.rmSync(dir,{recursive:true,force:true});}
}
const prompt='PUBLIC original mass and weight request',prior=[{role:'user',content:'PUBLIC preserve this earlier constraint.'}],staged=[...prior,{role:'user',content:prompt}];
test('issued ordinary description cannot change under exact original context or consume correct retry',()=>fixture(async({post,events,audit,work})=>{
 const plan=(await post('orchestrate',{prompt,conversationHistory:prior})).data,expected=work(plan,staged),before=events().length,beforeAudit=audit().length;
 const changed=await post('execute-task',{...expected,description:'PUBLIC_UNRELATED_SUBSTITUTION explain something else'});
 assert.equal(changed.status,403,'changed task response: '+JSON.stringify(changed)+'; actual final worker='+JSON.stringify(events().at(-1)));
 assert.equal(changed.data.error,'INTERACTION_TASK_MISMATCH');assert.equal(events().length,before);assert.equal(audit().length,beforeAudit);
 const good=await post('execute-task',expected);assert.equal(good.status,200);assert.equal(good.data.execution_status,'completed');assert.ok(events().at(-1).last.content.includes(expected.description));assert.ok(!events().at(-1).last.content.includes('PUBLIC_UNRELATED_SUBSTITUTION'));
 assert.equal((await post('execute-task',expected)).status,409);
}));
test('zero-prior task cannot become an unrelated completed greeting and lose the intended attempt',()=>fixture(async({post,events,work})=>{
 const plan=(await post('orchestrate',{prompt})).data,expected=work(plan,[{role:'user',content:prompt}]),before=events().length;
 const wrong=await post('execute-task',{...expected,description:'hello',selected_model:undefined});assert.equal(wrong.status,403,'wrong-family response: '+JSON.stringify(wrong));assert.equal(events().length,before);
 const correct=await post('execute-task',expected);assert.equal(correct.status,200);assert.equal(correct.data.execution_status,'completed');assert.notEqual(correct.data.model_used,'local:greeting-rule');
}));
test('each issued routing field refuses before search/credentials/worker and preserves correct retry',()=>fixture(async({post,events,audit,work})=>{
 for(const[field,value]of [['hub','cloud'],['needs_web',true],['reasoning_type','complex_math'],['hub_hint','cloud'],['complexity',90],['selected_model','PUBLIC_OTHER_MODEL'],['selected_model',undefined],['allow9B',true]]){
  const planned=await post('orchestrate',{prompt,conversationHistory:prior});assert.equal(planned.status,200);const expected=work(planned.data,staged);assert.ok(expected.selected_model,'positive model pin');
  const before=events().length,beforeAudit=audit().length,changed=await post('execute-task',{...expected,[field]:value});assert.equal(changed.status,403,field);assert.equal(changed.data.error,'INTERACTION_TASK_MISMATCH');assert.equal(events().length,before);assert.equal(audit().length,beforeAudit);
  const good=await post('execute-task',expected);assert.equal(good.status,200,field);assert.equal(good.data.execution_status,'completed',field);
 }
}));
test('private nongraph current request is exact, including whole long text and null metadata',()=>fixture(async({post,events,audit,work})=>{
 const text='PUBLIC_PRIVATE_LONG_TEXT_'+'雪'.repeat(6000),planned=await post('orchestrate',{prompt:text,privateMode:true});assert.equal(planned.status,200);assert.equal(planned.data.decomposition.tasks[0].description,text);
 const expected=work(planned.data,[]),before=events().length,beforeAudit=audit().length;
 const wrong=await post('execute-task',{...expected,description:'PUBLIC_CHANGED_PRIVATE_CURRENT'});assert.equal(wrong.status,403);assert.equal(wrong.data.error,'INTERACTION_TASK_MISMATCH');assert.equal(events().length,before);assert.equal(audit().length,beforeAudit);
 const good=await post('execute-task',expected);assert.equal(good.status,200);assert.equal(good.data.execution_status,'completed');assert.ok(events().at(-1).last.content.includes(text));
}));
test('fresh standalone legacy requests remain distinct from issued-plan correspondence',()=>fixture(async({post})=>{
 const fresh=await post('execute-task',{taskId:1,description:'hello',hub:'local',conversationHistory:[]});assert.equal(fresh.status,200);assert.equal(fresh.data.model_used,'local:greeting-rule');
}));
