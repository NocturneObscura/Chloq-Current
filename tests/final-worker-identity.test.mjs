import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const small='smollm3-3b',coder='qwen2.5-7b-instruct',micro='llama-3.2-1b-instruct';
const cases=[
 ['selected coder with web',{},[coder],'completed'],
 ['selected general final worker',{reasoning_type:'general'},[coder],'completed'],
 ['selected light web control',{reasoning_type:'simple_qa',complexity:20,selected_model:small},[small],'completed'],
 ['selected standard coder',{needs_web:false},[coder],'completed'],
 ['selected solver failure is not lighter success',{description:'FAIL_SELECTED_WORKER_PUBLIC'},[coder],'unavailable'],
 ['declared extractor then unchanged final solver',{reasoning_type:'complex_coding'},[small,coder],'completed'],
 ['unselected web worker resolves preferred tier',{selected_model:undefined},[coder],'completed'],
 ['explicit micro standard worker',{needs_web:false,reasoning_type:'simple_qa',complexity:20,selected_model:micro},[micro],'completed'],
 ['pinned micro cloud outage refuses3B',{hub:'cloud',description:'PROVIDER_OUTAGE',needs_web:false,reasoning_type:'simple_qa',complexity:20,selected_model:micro},[],'unavailable'],
 ['unpinned micro cloud outage retains3B',{hub:'cloud',description:'PROVIDER_OUTAGE',needs_web:false,reasoning_type:'simple_qa',complexity:20,selected_model:undefined},[small],'completed']
];
test('web augmentation preserves the final worker and keeps extraction a separate stage',async context=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-final-worker-'));
  const child=spawn(process.execPath,['--import','./tests/fixtures/final-worker-mocks.mjs','backend/server.js'],{
    cwd:fileURLToPath(new URL('..',import.meta.url)),env:{...process.env,CHLOQ_PORT:'0',CHLOQ_HOST:'127.0.0.1',
      CHLOQ_KEYSTORE_DIR:directory,CHLOQ_HYBRID_FIXTURE:'1',GEMINI_API_KEY:'',GOOGLE_API_KEY:'',NVIDIA_API_KEY:''},
    stdio:['ignore','pipe','pipe']});
  let logs='';const collect=chunk=>{logs=(logs+chunk).slice(-65536);};child.stderr.on('data',collect);
  try{
    const base=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('worker fixture startup timeout')),10000);
      child.stdout.on('data',chunk=>{collect(chunk);const match=logs.match(/localhost:(\d+)/);
        if(match){clearTimeout(timer);resolve(`http://127.0.0.1:${match[1]}`);}});
      child.once('exit',()=>{clearTimeout(timer);reject(Error('worker fixture exited'));});
    });
    const generations=()=>{const file=path.join(directory,'request-audit.jsonl');return fs.existsSync(file)
      ?fs.readFileSync(file,'utf8').trim().split('\n').map(JSON.parse).filter(r=>r.url==='FINAL_WORKER_GENERATE'):[];};
    for(const [name,override,want,status] of cases)await context.test(name,async()=>{
      const before=generations().length;
      const response=await fetch(`${base}/api/execute-task`,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({taskId:1,hub:'local',description:'PUBLIC final worker fixture',reasoning_type:'simple_code',
          complexity:60,needs_web:true,selected_model:coder,...override}),signal:AbortSignal.timeout(10000)});
      const result=await response.json(),actual=generations().slice(before).map(r=>r.model);
      context.diagnostic(JSON.stringify({fixture:name,want,actual,status:result.execution_status,model:result.model_used,
        executor:result.executed_hub,scope:'HTTP/model-identity control, synthetic native transport; no inference quality'}));
      assert.equal(response.status,200);assert.deepEqual(actual,want);assert.equal(result.execution_status,status);
      if(status==='completed'){assert.equal(result.executed_hub,'local');assert.equal(result.verification_verdict,'unverified');
        assert.ok(result.model_used.includes(want.at(-1)));}
      else{assert.equal(result.executed_hub,null);assert.equal(result.model_used,'none');}
      const inventory=await(await fetch(`${base}/api/models`)).json();assert.equal(inventory.capacity.reservedRamMb,0);
    });
  }finally{
    if(child.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('owned worker fixture cleanup timeout')),10000);
      child.once('exit',()=>{clearTimeout(timer);resolve();});});}
    fs.rmSync(directory,{recursive:true,force:true});
  }
});
