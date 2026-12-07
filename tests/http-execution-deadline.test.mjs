import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';

// Real HTTP handlers, synthetic hanging provider. No external network/model job.
test('whole HTTP deadline and client disconnect cancel a stalled provider without fallback',async context=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-http-deadline-'));
  const child=spawn(process.execPath,['--import','./tests/fixtures/provider-mocks.mjs','backend/server.js'],{
    cwd:fileURLToPath(new URL('..',import.meta.url)),env:{...process.env,
      CHLOQ_PORT:'0',CHLOQ_HOST:'127.0.0.1',CHLOQ_KEYSTORE_DIR:directory,
      CHLOQ_REQUEST_BUDGET_MS:'350',CHLOQ_STALL_FIXTURE:'1',
      GEMINI_API_KEY:'synthetic-test-only',GOOGLE_API_KEY:'',NVIDIA_API_KEY:''},stdio:['ignore','pipe','pipe']});
  let logs='';const collect=chunk=>{logs=(logs+chunk).slice(-65536);};child.stderr.on('data',collect);
  const audit=()=>fs.existsSync(path.join(directory,'request-audit.jsonl'))?
    fs.readFileSync(path.join(directory,'request-audit.jsonl'),'utf8').trim().split('\n').filter(Boolean).map(JSON.parse):[];
  try{
    const port=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('startup timeout')),10000);
      child.stdout.on('data',chunk=>{collect(chunk);const match=logs.match(/localhost:(\d+)/);
        if(match){clearTimeout(timer);resolve(Number(match[1]));}});
      child.once('exit',()=>{clearTimeout(timer);reject(Error('candidate exited'));});
    });
    const base=`http://127.0.0.1:${port}`;
    const payload={taskId:1,hub:'cloud',description:'STALL_PUBLIC_FIXTURE compute the sum of two and three',complexity:20};
    const started=performance.now();
    const response=await fetch(`${base}/api/execute-task`,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify(payload),signal:AbortSignal.timeout(5000)});
    const latencyMs=Math.round(performance.now()-started);
    assert.equal(response.status,504);
    assert.deepEqual(await response.json(),{error:'REQUEST_DEADLINE_EXCEEDED',execution_status:'unavailable',model_used:'none',output:null});
    await delay(80);
    assert.equal(audit().filter(row=>row.url==='MOCK_PROVIDER_ABORTED').length,1);
    assert.equal(audit().filter(row=>row.url.includes('generativelanguage')).length,1);
    assert.equal(audit().filter(row=>row.url.includes('127.0.0.1:8080')).length,0);
    context.diagnostic(JSON.stringify({fixture:'whole-deadline',deadlineMs:350,latencyMs,http:504,executor:'mock-provider',scope:'cancellation, not reasoning or production 180s duration'}));

    // Wait for mock transport admission, then disconnect the actual HTTP client.
    await new Promise((resolve,reject)=>{
      const request=http.request(`${base}/api/execute-task`,{method:'POST',headers:{'Content-Type':'application/json'}});
      request.on('error',()=>{});request.once('close',resolve);request.end(JSON.stringify(payload));
      const timer=setTimeout(()=>{request.destroy();reject(Error('provider not started'));},2000);
      const interval=setInterval(()=>{
        if(audit().filter(row=>row.url.includes('generativelanguage')).length===2){clearTimeout(timer);clearInterval(interval);request.destroy();}
      },10);
      request.once('close',()=>{clearTimeout(timer);clearInterval(interval);});
    });
    await delay(100);
    assert.equal(audit().filter(row=>row.url==='MOCK_PROVIDER_ABORTED').length,2);
    const healthy=await fetch(`${base}/`);assert.equal(healthy.status,200);await healthy.arrayBuffer();
    assert.ok(!logs.includes('ERR_HTTP_HEADERS_SENT'));
    assert.ok(!logs.includes('STALL_PUBLIC_FIXTURE'));
    assert.ok(!logs.includes('Falling back to LOCAL'));
    assert.equal(child.exitCode,null);
    context.diagnostic(JSON.stringify({fixture:'client-disconnect',providerAborts:2,healthyHttp:200,executor:'mock-provider'}));
    const bodyStarted=performance.now();
    const stalledBody=await fetch(`${base}/api/execute-task`,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({...payload,description:'STALL_BODY_PUBLIC_FIXTURE compute two plus three'}),signal:AbortSignal.timeout(5000)});
    assert.equal(stalledBody.status,504);assert.equal((await stalledBody.json()).output,null);
    await delay(80);
    assert.equal(audit().filter(row=>row.url==='MOCK_BODY_ABORTED').length,1);
    assert.equal(audit().filter(row=>row.url.includes('generativelanguage')).length,3);
    assert.equal(audit().filter(row=>row.url.includes('127.0.0.1:8080')).length,0);
    assert.ok(!logs.includes('STALL_BODY_PUBLIC_FIXTURE'));
    context.diagnostic(JSON.stringify({fixture:'stalled-response-body',deadlineMs:350,
      latencyMs:Math.round(performance.now()-bodyStarted),http:504,readerCancelled:true,executor:'mock-provider'}));
  }finally{
    if(child.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('owned candidate cleanup timeout')),10000);
      child.once('exit',()=>{clearTimeout(timer);resolve();});});}
    fs.rmSync(directory,{recursive:true,force:true});
  }
});
