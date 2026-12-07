import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

test('hybrid web fallbacks preserve dependencies, history and untrusted source evidence in both directions',async()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-hybrid-context-'));
  const child=spawn(process.execPath,['--import','./tests/fixtures/provider-mocks.mjs','backend/server.js'],{
    cwd:fileURLToPath(new URL('..',import.meta.url)),env:{...process.env,CHLOQ_PORT:'0',CHLOQ_HOST:'127.0.0.1',
      CHLOQ_KEYSTORE_DIR:directory,CHLOQ_PRIVATE_FIXTURE:'1',CHLOQ_HYBRID_FIXTURE:'1',
      GEMINI_API_KEY:'synthetic-only',GOOGLE_API_KEY:'',NVIDIA_API_KEY:''},stdio:['ignore','pipe','pipe']});
  let logs='';child.stderr.on('data',chunk=>{logs=(logs+chunk).slice(-65536);});
  try{
    const base=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('hybrid fixture startup timeout')),10000);
      child.stdout.on('data',chunk=>{logs=(logs+chunk).slice(-65536);const match=logs.match(/localhost:(\d+)/);
        if(match){clearTimeout(timer);resolve(`http://127.0.0.1:${match[1]}`);}});
      child.once('exit',()=>{clearTimeout(timer);reject(Error('hybrid fixture exited'));});
    });
    const audit=()=>fs.readFileSync(path.join(directory,'request-audit.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
    for(const [hub,marker,actual] of [['local','LOCAL_OUTAGE','cloud'],['cloud','PROVIDER_OUTAGE','local']]){
      const before=fs.existsSync(path.join(directory,'request-audit.jsonl'))?audit().length:0;
      const response=await fetch(`${base}/api/execute-task`,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({taskId:1,hub,description:`${marker} research public synthetic fixture`,needs_web:true,
          reasoning_type:'research_lookup',complexity:10,selected_model:hub==='local'?'smollm3-3b':undefined,
          partialInput:'PUBLIC_PRIOR_SENTINEL: preserve previous subtask result.',
          conversationHistory:[{role:'user',content:'PUBLIC_HISTORY_SENTINEL: retain the constraint.'}]}),
        signal:AbortSignal.timeout(10000)});
      assert.equal(response.status,200);const result=await response.json();
      assert.equal(result.execution_status,'completed');assert.equal(result.executed_hub,actual);
      assert.equal(result.verification_verdict,'unverified');assert.equal(result.web_augmented,true);
      const handed=audit().slice(before).filter(row=>row.url==='HYBRID_PROMPT_CHECK'&&row.provider===actual);
      assert.ok(handed.length>0,'actual fallback transport observed');
      for(const row of handed)for(const field of ['prior','history','evidence','untrusted','source'])
        assert.equal(row[field],true,`${hub} to ${actual} lost ${field}`);
    }
    assert.ok(!logs.includes('PUBLIC_PRIOR_SENTINEL'));assert.ok(!logs.includes('PUBLIC_HISTORY_SENTINEL'));
  }finally{
    if(child.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('owned hybrid fixture cleanup timeout')),10000);
      child.once('exit',()=>{clearTimeout(timer);resolve();});});}
    fs.rmSync(directory,{recursive:true,force:true});
  }
});
