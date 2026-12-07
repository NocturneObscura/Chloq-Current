import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';

test('simulated suspend expires a local completion without starting a cloud fallback',async context=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-http-resume-'));
  const child=spawn(process.execPath,['--import','./tests/fixtures/provider-mocks.mjs','backend/server.js'],{
    cwd:fileURLToPath(new URL('..',import.meta.url)),env:{...process.env,CHLOQ_PORT:'0',CHLOQ_HOST:'127.0.0.1',
      CHLOQ_KEYSTORE_DIR:directory,CHLOQ_RESUME_FIXTURE:'1',GEMINI_API_KEY:'synthetic-test-only',
      GOOGLE_API_KEY:'',NVIDIA_API_KEY:'',CHLOQ_REQUEST_BUDGET_MS:'180000'},stdio:['ignore','pipe','pipe']});
  let logs='';child.stderr.on('data',chunk=>{logs=(logs+chunk).slice(-65536);});
  try {
    const port=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('owned resume candidate startup timeout')),10000);
      child.stdout.on('data',chunk=>{logs=(logs+chunk).slice(-65536);const match=logs.match(/localhost:(\d+)/);
        if(match){clearTimeout(timer);resolve(Number(match[1]));}});
      child.once('exit',()=>{clearTimeout(timer);reject(Error('owned resume candidate exited'));});
    });
    const started=performance.now();
    const response=await fetch(`http://127.0.0.1:${port}/api/execute-task`,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({taskId:1,hub:'local',selected_model:'smollm3-3b',description:'PUBLIC_RESUME_FIXTURE explain a triangle',complexity:20,reasoning_type:'simple_qa',needs_web:false}),
      signal:AbortSignal.timeout(10000)});
    assert.equal(response.status,504);
    assert.deepEqual(await response.json(),{error:'REQUEST_DEADLINE_EXCEEDED',execution_status:'unavailable',model_used:'none',output:null});
    const audit=fs.readFileSync(path.join(directory,'request-audit.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
    assert.equal(audit.filter(row=>row.url.endsWith('/v1/chat/completions')).length,1);
    assert.equal(audit.filter(row=>row.url.includes('generativelanguage')).length,0,'expired local work cannot initiate paid/provider fallback');
    assert.ok(!logs.includes('PUBLIC_RESUME_FIXTURE'));
    const healthy=await fetch(`http://127.0.0.1:${port}/`);assert.equal(healthy.status,200);await healthy.arrayBuffer();
    context.diagnostic(JSON.stringify({scope:'Real HTTP handler, simulated uptime jump and mock inference only',
      elapsedMs:Math.round(performance.now()-started),http:504,cloudFallbacks:0,healthHttp:200}));
  } finally {
    if(child.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('owned resume candidate cleanup timeout')),10000);
      child.once('exit',()=>{clearTimeout(timer);resolve();});});}
    fs.rmSync(directory,{recursive:true,force:true});
  }
});
