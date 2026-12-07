import {planStructuredTool} from '../backend/structuredToolPlanner.js';
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {spawn} from 'node:child_process';import {fileURLToPath} from 'node:url';
async function fixture(fn){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-context-bind-'));
 const child=spawn(process.execPath,['--import','./tests/fixtures/interaction-context-mocks.mjs','backend/server.js'],{cwd:fileURLToPath(new URL('..',import.meta.url)),env:{...process.env,CHLOQ_PORT:'0',CHLOQ_HOST:'127.0.0.1',CHLOQ_KEYSTORE_DIR:dir,CHLOQ_ARCHITECTURE_V2:'1',GEMINI_API_KEY:'',GOOGLE_API_KEY:'',NVIDIA_API_KEY:''},stdio:['ignore','pipe','pipe']});
 let logs='';child.stderr.on('data',c=>logs=(logs+c).slice(-65536));
 try{
  const endpoint=await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('startup timeout')),10000);child.stdout.on('data',c=>{logs=(logs+c).slice(-65536);const m=logs.match(/localhost:(\d+)/);if(m){clearTimeout(t);resolve('http://127.0.0.1:'+m[1]);}});child.once('exit',()=>{clearTimeout(t);reject(Error('server exit'));});});
  const post=async(route,payload)=>{const r=await fetch(endpoint+'/api/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(10000)});return {status:r.status,data:await r.json()};};
  const events=()=>fs.existsSync(dir+'/context-events.jsonl')?fs.readFileSync(dir+'/context-events.jsonl','utf8').trim().split('\n').filter(Boolean).map(JSON.parse):[];
  const work=(plan,history)=>{const t=plan.decomposition.tasks[0];return {taskId:t.id,description:t.description,hub:t.hub,interaction:plan.metadata.interaction,
   complexity:t.original_complexity,reasoning_type:t.reasoning_type,needs_web:t.needs_web,selected_model:t.selected_model,
   privateMode:plan.metadata.private_mode===true,privacyToken:plan.metadata.privacy_token,conversationHistory:history};};
  const audit=()=>fs.existsSync(dir+'/request-audit.jsonl')?fs.readFileSync(dir+'/request-audit.jsonl','utf8'):'';
  await fn({post,events,work,audit,logs:()=>logs});
 }finally{if(child.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');await new Promise(r=>child.once('exit',r));}fs.rmSync(dir,{recursive:true,force:true});}
}

const prior=[{role:'user',content:'PUBLIC constraint: reply in Spanish and round results upward; do not use standalone shortcuts.'}];
const shortcuts=[['hello','local:greeting-rule'],['x=1.2 y=0.3; x^2+y^2=z','local:exact-power-tool'],['x=AAPL and y=MSFT; x^2+y^2=z','local:exact-power-tool']];
test('standalone shortcut requests with prior history refuse before tools, search or generation',()=>fixture(async({post,events,audit})=>{
 for(const [description,selected_model] of shortcuts)for(const h of [prior,[{role:'user',content:description}]]){const before=audit(),count=events().length;
 const r=await post('execute-task',{taskId:1,description,hub:'local',selected_model,conversationHistory:h,hasPriorConversation:false});assert.equal(r.status,400);assert.equal(events().length,count);assert.equal(audit(),before);
 }
}));
test('zero-prior direct shortcuts retain their explicit deterministic behavior',()=>fixture(async({post,events})=>{
 for(const [description,selected_model] of shortcuts.slice(0,2)){const before=events().length,r=await post('execute-task',{taskId:1,description,hub:'local',selected_model});assert.equal(r.status,200);assert.equal(r.data.execution_status,'completed');assert.equal(r.data.llm_inference,false);assert.equal(events().length,before);}
}));
test('graph ingress rejects prior or malformed history before graph work',()=>fixture(async({post,events,audit})=>{
 const graph=planStructuredTool('Convert 250 cm to m');
 for(const h of [prior,null,{},[{role:'system',content:'PUBLIC'}],[{role:'user',content:'PUBLIC',extra:1}]]){const before=audit(),r=await post('execute-graph',{graph,conversationHistory:h});assert.equal(r.status,400);assert.equal(r.data.error,'GRAPH_REQUEST_REJECTED');assert.equal(audit(),before);}
 const oversized=await post('execute-graph',{graph,conversationHistory:Array.from({length:21},()=>({role:'user',content:''}))});assert.equal(oversized.status,413);
 const good=await post('execute-graph',{graph});assert.equal(good.status,200);assert.equal(good.data.executionStatus,'completed');assert.equal(events().length,0);
}));
test('bound shortcut or graph refusal cannot consume the correct model task retry',()=>fixture(async({post,events,work,audit})=>{
 const prompt='PUBLIC original task',expected=[...prior,{role:'user',content:prompt}];
 for(const [description,selected_model] of [...shortcuts.slice(0,2),['GRAPH',null]]){
 const p=await post('orchestrate',{prompt,conversationHistory:prior});assert.equal(p.status,200);const count=events().length,before=audit();
 const r=description==='GRAPH'?await post('execute-graph',{taskId:1,interaction:p.data.metadata.interaction,conversationHistory:expected,graph:planStructuredTool('Convert 250 cm to m')})
  :await post('execute-task',{...work(p.data,expected),description,selected_model});
 assert.equal(r.status,400);assert.equal(events().length,count);assert.equal(audit(),before);
 const retry=await post('execute-task',work(p.data,expected));assert.equal(retry.status,200);assert.equal(retry.data.execution_status,'completed');
 }
}));
test('bound first-turn staged greeting and power still execute without a model',()=>fixture(async({post,events,work})=>{
 for(const [description] of shortcuts.slice(0,2))for(const h of [undefined,[],[{role:'user',content:description}]]){const p=await post('orchestrate',{prompt:description});assert.equal(p.status,200);const before=events().length;
 const r=await post('execute-task',work(p.data,h));assert.equal(r.status,200);assert.equal(r.data.execution_status,'completed');assert.equal(r.data.llm_inference,false);assert.equal(events().length,before);}
}));
test('implicit greeting with real prior context uses the context-aware model path',()=>fixture(async({post,events})=>{
 const r=await post('execute-task',{taskId:1,description:'hello',hub:'local',complexity:20,reasoning_type:'simple_qa',needs_web:false,conversationHistory:prior});
 assert.equal(r.status,200);assert.equal(r.data.execution_status,'completed');assert.notEqual(r.data.model_used,'local:greeting-rule');assert.deepEqual(events().at(-1).history,prior);
}));

test('bound private graph cannot ignore genuine prior or consume the private model retry',()=>fixture(async({post,events,work})=>{
 const p=await post('orchestrate',{prompt:'PUBLIC private task',privateMode:true,conversationHistory:prior});assert.equal(p.status,200);const count=events().length;
 const r=await post('execute-graph',{taskId:1,interaction:p.data.metadata.interaction,privateMode:true,privacyToken:p.data.metadata.privacy_token,conversationHistory:prior,graph:planStructuredTool('Convert 250 cm to m'),hasPriorConversation:false});
 assert.equal(r.status,400);assert.equal(r.data.error,'GRAPH_REQUEST_REJECTED');assert.equal(events().length,count);
 const retry=await post('execute-task',work(p.data,prior));assert.equal(retry.status,200);assert.equal(retry.data.execution_status,'completed');assert.equal(retry.data.private_mode,true);
}));
