import test from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {spawn} from 'node:child_process';import {fileURLToPath} from 'node:url';
async function fixture(fn,{budget=180000,preload='./tests/fixtures/context-fidelity-mocks.mjs'}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'context-contract-'));
 const child=spawn(process.execPath,['--import',preload,'backend/server.js'],{
  cwd:fileURLToPath(new URL('..',import.meta.url)),env:{...process.env,CHLOQ_PORT:'0',CHLOQ_HOST:'127.0.0.1',CHLOQ_KEYSTORE_DIR:dir,
   CHLOQ_ARCHITECTURE_V2:'1',CHLOQ_REQUEST_BUDGET_MS:String(budget),GEMINI_API_KEY:'',GOOGLE_API_KEY:'',NVIDIA_API_KEY:''},stdio:['ignore','pipe','pipe']});
 let logs='';const collect=c=>{logs=(logs+c).slice(-65536);};child.stderr.on('data',collect);
 try{
  const base=await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('startup timeout '+logs)),10000);
   child.stdout.on('data',c=>{collect(c);const m=logs.match(/localhost:(\d+)/);if(m){clearTimeout(t);resolve('http://127.0.0.1:'+m[1]);}});child.once('exit',()=>{clearTimeout(t);reject(Error('early exit '+logs));});});
  const read=file=>{const p=dir+'/'+file;return fs.existsSync(p)?fs.readFileSync(p,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse):[];};
  const inputs=()=>read('context-inputs.jsonl');
  const post=async payload=>{const r=await fetch(base+'/api/orchestrate',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({prompt:'PUBLIC current task',mockMode:false,metrics:{cpu_usage_percent:0,cpu_temp_celsius:45,ram_available_mb:12000,ram_free_mb:12000,ram_total_mb:16000},...payload}),signal:AbortSignal.timeout(12000)});
   return {status:r.status,data:await r.json()};};
  await fn({post,inputs,logs:()=>logs,dir,read});
 }finally{if(child.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('owned cleanup timeout')),10000);child.once('exit',()=>{clearTimeout(t);resolve();});});}fs.rmSync(dir,{recursive:true,force:true});}
}
test('HTTP planner AND validator receive full ordered raw history beyond old prefixes',()=>fixture(async({post,inputs})=>{
 const history=[{role:'user',content:'<budget>7</budget> '+ 'x'.repeat(2100)+' suffix: use Celsius; 🧪é中文'},
 {role:'assistant',content:'I suggest Fahrenheit, but this is only my suggestion.'},{role:'user',content:'Correction: keep Celsius.   '},
 {role:'user',content:'Correction: keep Celsius.   '}];
 const r=await post({conversationHistory:history});assert.equal(r.status,200);assert.equal(inputs().length,2);
 for(const x of inputs()){assert.deepEqual(x.history,history);assert.equal(x.final.role,'user');assert.ok(x.final.content.includes('PUBLIC current task'));}
 assert.equal(r.data.metadata.semantic_verdict,'unverified');
}));
test('malformed/oversized histories refuse atomically before any planning',()=>fixture(async({post,inputs})=>{
 const values=[[null,400],[{},400],[['text'],400],[[{role:'system',content:'not privileged'}],400],
 [[{role:'user',content:'PUBLIC',extra:true}],400],[[{role:'user',content:4}],400],
 [Array.from({length:21},()=>({role:'user',content:''})),413],[[{role:'user',content:'x'.repeat(16385)}],413],
 [[{role:'user',content:'🧪'.repeat(4097)}],413]];
 for(const [conversationHistory,status] of values){const before=inputs().length;const r=await post({conversationHistory});assert.equal(r.status,status);assert.equal(inputs().length,before);}
}));
test('exact byte/record limits, empty content and no-history planning remain legitimate',()=>fixture(async({post,inputs})=>{
 for(const history of [[{role:'user',content:'🧪'.repeat(4096)}],Array.from({length:20},(_,i)=>({role:i%2?'assistant':'user',content:i?'':'   '})),[]]){
  const count=inputs().length;assert.equal((await post({conversationHistory:history})).status,200);
  for(const x of inputs().slice(count))assert.deepEqual(x.history,history);assert.equal(inputs().length-count,2);
 }
}));
test('history forbids context-blind shortcuts and simulations; no-history shortcuts still work',()=>fixture(async({post,inputs})=>{
 const history=[{role:'user',content:'The next request must be interpreted with this prior restriction.'}];
 for(const prompt of ['hello','Calculate z = 2^2 + 3^2','Convert 250 cm to m']){
  const n=inputs().length;assert.equal((await post({prompt,conversationHistory:history})).status,200);assert.equal(inputs().length-n,2);
 }
 for(const extra of [{mockMode:true},{simulatedComplexity:20}]){
  const n=inputs().length;assert.equal((await post({conversationHistory:history,...extra})).status,400);assert.equal(inputs().length,n);
 }
 const n=inputs().length;assert.equal((await post({prompt:'hello'})).status,200);assert.equal(inputs().length,n);
}));
test('history-only privacy and invalid interactions cannot enter normal planning',()=>fixture(async({post,inputs,logs})=>{
 const text='PUBLIC_PRIVATE_FIXTURE #private keep local';
 const p=await post({conversationHistory:[{role:'user',content:text}],privateMode:false});
 assert.equal(p.status,200);assert.equal(p.data.metadata.private_mode,true);assert.equal(inputs().length,0);assert.ok(!logs().includes(text));
 const n=inputs().length;
 for(const extra of [{interaction:null},{privacyToken:'synthetic-unknown'}])assert.equal((await post({conversationHistory:[{role:'user',content:'PUBLIC restriction'}],...extra})).status,403);
 assert.equal(inputs().length,n);
}));
test('expired shared ingress cannot dispatch planner even with admitted history',()=>fixture(async({post,inputs})=>{
 const r=await post({conversationHistory:[{role:'user',content:'PUBLIC constraint'}]});assert.equal(r.status,504);assert.equal(inputs().length,0);
},{budget:1}));

test('native context refusal leaves planner/validator NOT_REACHED rather than shortening history',()=>fixture(async({post,inputs})=>{
 const r=await post({conversationHistory:[{role:'user',content:'PUBLIC full context required'}]});
 assert.equal(r.status,200);assert.equal(inputs().length,0);
 assert.equal(r.data.metadata.validation_passed,false);assert.equal(r.data.decomposition.tasks.length,1);
 assert.equal(r.data.decomposition.tasks[0].description,'PUBLIC current task');
 assert.equal(r.data.metadata.semantic_verdict,'unverified');
},{preload:'./tests/fixtures/context-fidelity-overflow.mjs'}));
