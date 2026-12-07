import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const cases=[
 ['preferred coder works',{},['qwen2.5-7b-instruct'],'completed'],
 ['heavy task cannot select light worker',{selected_model:'smollm3-3b'},[],'unavailable'],
 ['forced cloud type cannot be direct local',{reasoning_type:'complex_math',complexity:20,selected_model:'smollm3-3b'},[],'unavailable'],
 ['cloud hint cannot be direct local',{hub_hint:'cloud'},[],'unavailable'],
 ['unknown difficulty cannot be direct local',{complexity:null,selected_model:'smollm3-3b'},[],'unavailable'],
 ['unknown web requirement cannot be direct local',{needs_web:null},[],'unavailable'],
 ['unknown type cannot be direct local',{reasoning_type:'unknown'},[],'unavailable'],
 ['malformed hint cannot be direct local',{hub_hint:'invalid'},[],'unavailable'],
 ['unselected worker uses same preferred coder',{selected_model:undefined},['qwen2.5-7b-instruct'],'completed'],
 ['explicit light independent control',{reasoning_type:'simple_qa',complexity:20,selected_model:'smollm3-3b'},['smollm3-3b'],'completed'],
 ['explicit offline light worker',{reasoning_type:'simple_qa',complexity:20,selected_model:'smollm3-3b',
   outboundPermissions:{web:false,cloud:false}},['smollm3-3b'],'completed'],
 ['extractor is distinct from final solver',{reasoning_type:'complex_coding',needs_web:true},['smollm3-3b','qwen2.5-7b-instruct'],'completed'],
 ['inferred web retains extractor',{reasoning_type:'complex_coding',needs_web:false,description:'latest public API coding example'},['smollm3-3b','qwen2.5-7b-instruct'],'completed'],
 ['failed extractor truthfully reports raw evidence',{reasoning_type:'complex_coding',needs_web:true,description:'FAIL_EXTRACTOR_PUBLIC latest coding example'},['smollm3-3b','qwen2.5-7b-instruct'],'completed','qwen2.5-7b-instruct + web (raw evidence; extraction unavailable)']
];
for(const mode of ['native','unsafe-provider','low-ram','hot'])test(`application invocation boundary: ${mode}`,async t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-gateway-http-'));
 const child=spawn(process.execPath,['--import','./tests/fixtures/invocation-mocks.mjs','backend/server.js'],{
  cwd:fileURLToPath(new URL('..',import.meta.url)),env:{...process.env,CHLOQ_PORT:'0',CHLOQ_HOST:'127.0.0.1',
   CHLOQ_KEYSTORE_DIR:directory,CHLOQ_HYBRID_FIXTURE:'1',CHLOQ_UNSAFE_PROVIDER:mode==='unsafe-provider'?'1':'0',
   CHLOQ_GATEWAY_LOW_RAM:mode==='low-ram'?'1':'0',CHLOQ_GATEWAY_HOT:mode==='hot'?'1':'0',
   GEMINI_API_KEY:mode==='unsafe-provider'?'synthetic-only':'',GOOGLE_API_KEY:'',NVIDIA_API_KEY:''},stdio:['ignore','pipe','pipe']});
 let logs='';const collect=c=>{logs=(logs+c).slice(-65536);};child.stderr.on('data',collect);
 try{
  const base=await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('gateway fixture startup timeout: '+logs)),10000);
   child.stdout.on('data',c=>{collect(c);const m=logs.match(/localhost:(\d+)/);if(m){clearTimeout(timer);resolve(`http://127.0.0.1:${m[1]}`);}});
   child.once('exit',()=>{clearTimeout(timer);reject(Error('fixture exited: '+logs));});
  });
  const records=()=>{const p=path.join(directory,'request-audit.jsonl');return fs.existsSync(p)?fs.readFileSync(p,'utf8').trim().split('\n').map(JSON.parse):[];};
  for(const [name,override,want,status,wantModel] of mode==='native'?cases:mode==='unsafe-provider'?[cases[0],['web provider policy refusal',{needs_web:true},[],'unavailable']]:[cases[0]])await t.test(name,async()=>{
   const before=records().length;
   const response=await fetch(`${base}/api/execute-task`,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({taskId:1,hub:'local',description:'PUBLIC invocation fixture',reasoning_type:'simple_code',
     complexity:60,needs_web:false,selected_model:'qwen2.5-7b-instruct',...override}),signal:AbortSignal.timeout(10000)});
   const result=await response.json(),after=records().slice(before),actual=after.filter(r=>r.url==='FINAL_WORKER_GENERATE').map(r=>r.model);
   const expected=mode==='native'?want:[],execution=mode==='native'?status:'unavailable';
   t.diagnostic(JSON.stringify({mode,name,expected,actual,execution:result.execution_status,model:result.model_used,scope:'synthetic control-flow only'}));
   assert.equal(response.status,200);assert.deepEqual(actual,expected);assert.equal(result.execution_status,execution);
   if(mode==='native')assert.deepEqual(after.filter(row=>row.url==='FINAL_WORKER_GENERATE')
     .map(row=>row.checksRequirements),expected.map(()=>override.outboundPermissions?.cloud===false));
   if(execution==='unavailable')assert.equal(result.executed_hub,null);
   if(wantModel)assert.equal(result.model_used,wantModel);
   if(mode==='unsafe-provider'){
     assert.equal(result.policy_reason,'MODEL_INVOCATION_BLOCKED');
     assert.equal(after.length,0,'provider policy refusal must precede search, credentials and cloud');
   }
   if(mode==='native'&&status==='unavailable')assert.equal(after.length,0,'policy refusal must precede search/provider access');
   assert.equal((await(await fetch(`${base}/api/models`)).json()).capacity.reservedRamMb,0);
  });
 }finally{
  if(child.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('fixture cleanup timeout')),10000);child.once('exit',()=>{clearTimeout(timer);resolve();});});}
  fs.rmSync(directory,{recursive:true,force:true});
 }
});
