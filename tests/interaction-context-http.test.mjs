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
  await fn({post,events,work,logs:()=>logs});
 }finally{if(child.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');await new Promise(r=>child.once('exit',r));}fs.rmSync(dir,{recursive:true,force:true});}
}
const prior=[{role:'user',content:'PUBLIC constraint <limit>7</limit> 🧭  '},{role:'assistant',content:'9'},{role:'user',content:'repeat'},{role:'user',content:'repeat'}];
const prompt='PUBLIC full original request';
test('ordinary source context is bound through task execution and alternate graph refusal does not consume it',()=>fixture(async({post,events,work})=>{
 const p=await post('orchestrate',{prompt,conversationHistory:prior});assert.equal(p.status,200);const plan=p.data;
 assert.equal(plan.decomposition.tasks[0].description,prompt);
 const expected=[...prior,{role:'user',content:prompt}],before=events().length;
 for(const h of [undefined,[],prior,[...expected].reverse(),[...prior,{role:'user',content:'PUBLIC derived task'}],expected.map((r,i)=>i?r:{...r,content:r.content.trim()})]){
  const r=await post('execute-task',work(plan,h));assert.equal(r.status,403);assert.equal(r.data.error,'INTERACTION_CONTEXT_MISMATCH');assert.equal(events().length,before);
 }
 const graph=await post('execute-graph',{interaction:plan.metadata.interaction,taskId:1,graph:{}});assert.equal(graph.status,403);assert.equal(graph.data.error,'GRAPH_REQUEST_REJECTED');assert.equal(events().length,before);
 const good=await post('execute-task',work(plan,expected));assert.equal(good.status,200);assert.equal(good.data.execution_status,'completed');
 const {history,last}=events().at(-1);assert.deepEqual([...history,last],expected);
 assert.equal((await post('execute-task',work(plan,expected))).status,409);
}));
test('private authority requires genuine prior history and cannot be downgraded by omission',()=>fixture(async({post,events,work,logs})=>{
 const p=await post('orchestrate',{prompt,conversationHistory:prior,privateMode:true});assert.equal(p.status,200);const plan=p.data,before=events().length;
 for(const h of [undefined,[],[...prior,{role:'user',content:prompt}]]){const r=await post('execute-task',work(plan,h));assert.equal(r.status,403);assert.equal(r.data.error,'INTERACTION_CONTEXT_MISMATCH');assert.equal(events().length,before);}
 const good=await post('execute-task',work(plan,prior));assert.equal(good.status,200);assert.equal(good.data.execution_status,'completed');assert.deepEqual(events().at(-1).history,prior);assert.ok(!logs().includes(prior[0].content));
}));
test('zero-prior ordinary clients retain only empty or exact staged compatibility',()=>fixture(async({post,events,work})=>{
 for(const h of [undefined,[],[{role:'user',content:prompt}]]){
  const p=await post('orchestrate',{prompt});assert.equal(p.status,200);const before=events().length;
  assert.equal((await post('execute-task',work(p.data,[{role:'user',content:'PUBLIC foreign turn'}]))).status,403);assert.equal(events().length,before);
  const good=await post('execute-task',work(p.data,h));assert.equal(good.status,200);assert.equal(good.data.execution_status,'completed');
 }
}));
test('selected structured tools require prior-only envelope even on first turn',()=>fixture(async({post,events,work})=>{
 const text='Convert 250 cm to m',p=await post('orchestrate',{prompt:text});assert.equal(p.status,200);assert.equal(p.data.decomposition.tasks[0].selected_model,'local:structured-tool');
 const before=events().length;assert.equal((await post('execute-task',work(p.data,[{role:'user',content:text}]))).status,403);assert.equal(events().length,before);
 const good=await post('execute-task',work(p.data,[]));assert.equal(good.status,200);assert.equal(good.data.execution_kind,'deterministic_tool');assert.match(good.data.output,/2.5/);
}));
