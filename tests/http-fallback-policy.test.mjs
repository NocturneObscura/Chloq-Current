import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const cases=[
  ['eligible simple text',{},true],
  ['unknown difficulty',{complexity:null},false],
  ['unknown web requirement',{needs_web:null},false],
  ['missing web requirement',{needs_web:undefined},false],
  ['unknown task capability',{reasoning_type:'unknown'},false],
  ['forced mathematical reasoning',{reasoning_type:'complex_math'},false],
  ['forced prediction',{reasoning_type:'prediction'},false],
  ['high difficulty',{complexity:90},false],
  ['heavier coding tier',{complexity:60,reasoning_type:'simple_code'},false],
  ['explicit heavier model',{selected_model:'qwen2.5-7b-instruct'},false],
  ['planner cloud-only hint',{hub_hint:'cloud'},false],
  ['malformed hint',{hub_hint:'invented'},false],
  ['image requirement',{imageData:'data:image/png;base64,dGVzdA=='},false],
  ['eligible extraction',{reasoning_type:'extraction'},true]
];
test('cloud outage preserves local capability requirements instead of unconditionally attempting the light model',async context=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-fallback-policy-'));
  const child=spawn(process.execPath,['--import','./tests/fixtures/provider-mocks.mjs','backend/server.js'],{
    cwd:fileURLToPath(new URL('..',import.meta.url)),env:{...process.env,CHLOQ_PORT:'0',CHLOQ_HOST:'127.0.0.1',
      CHLOQ_KEYSTORE_DIR:directory,CHLOQ_HYBRID_FIXTURE:'1',GEMINI_API_KEY:'synthetic-only',GOOGLE_API_KEY:'',NVIDIA_API_KEY:''},
    stdio:['ignore','pipe','pipe']});
  let logs='';const collect=chunk=>{logs=(logs+chunk).slice(-65536);};child.stderr.on('data',collect);
  try{
    const base=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('fallback fixture startup timeout')),10000);
      child.stdout.on('data',chunk=>{collect(chunk);const match=logs.match(/localhost:(\d+)/);
        if(match){clearTimeout(timer);resolve(`http://127.0.0.1:${match[1]}`);}});
      child.once('exit',()=>{clearTimeout(timer);reject(Error('fallback fixture exited'));});
    });
    const localCalls=()=>{
      const file=path.join(directory,'request-audit.jsonl');
      return fs.existsSync(file)?fs.readFileSync(file,'utf8').trim().split('\n').map(JSON.parse)
        .filter(row=>/^http:\/\/(127\.0\.0\.1|localhost):8080\//.test(row.url)).length:0;
    };
    for(const [name,override,eligible] of cases)await context.test(name,async()=>{
      const before=localCalls(),started=performance.now();
      const response=await fetch(`${base}/api/execute-task`,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({taskId:1,hub:'cloud',description:'PROVIDER_OUTAGE public capability fixture',
          reasoning_type:'simple_qa',complexity:20,needs_web:false,...override}),signal:AbortSignal.timeout(10000)});
      const result=await response.json(),calls=localCalls()-before;
      context.diagnostic(JSON.stringify({fixture:name,scope:'synthetic provider control flow, no inference quality',
        expectedEligible:eligible,http:response.status,execution:result.execution_status,executor:result.executed_hub,
        model:result.model_used,output:result.output,localTransportCalls:calls,elapsedMs:Math.round(performance.now()-started)}));
      assert.equal(response.status,200);
      if(eligible){assert.equal(result.execution_status,'completed');assert.equal(result.executed_hub,'local');
        assert.equal(result.output,'LOCAL_FALLBACK_OK');assert.equal(result.verification_verdict,'unverified');assert.ok(calls>0);}
      else{assert.equal(calls,0,'ineligible fallback must not contact a local runtime');
        assert.equal(result.execution_status,'unavailable');assert.equal(result.executed_hub,null);assert.equal(result.model_used,'none');
        assert.ok(!result.output.includes('LOCAL_FALLBACK_OK'));}
    });
    const models=await (await fetch(`${base}/api/models`)).json();
    assert.equal(models.capacity.reservedRamMb,0);
  }finally{
    if(child.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('owned fallback fixture cleanup timeout')),10000);
      child.once('exit',()=>{clearTimeout(timer);resolve();});});}
    fs.rmSync(directory,{recursive:true,force:true});
  }
});
