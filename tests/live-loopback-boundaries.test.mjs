import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// Real loopback app, no provider mocks and no model request. Admission failures
// remain failures to execute, never correctness passes or reasoning evidence.
test('live loopback survives abandoned bodies and keeps private rejections unpersisted',async context=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-live-boundaries-'));
  const child=spawn(process.execPath,['backend/server.js'],{
    cwd:fileURLToPath(new URL('..',import.meta.url)),env:{...process.env,
      CHLOQ_PORT:'0',CHLOQ_HOST:'127.0.0.1',CHLOQ_KEYSTORE_DIR:directory,
      CHLOQ_ARCHITECTURE_V2:'1',GEMINI_API_KEY:'',NVIDIA_API_KEY:''},
    stdio:['ignore','pipe','pipe']});
  let logs='';const collect=chunk=>{logs=(logs+chunk).slice(-65536);};
  child.stderr.on('data',collect);
  try{
    const port=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('startup timeout')),10000);
      child.stdout.on('data',chunk=>{collect(chunk);const match=logs.match(/localhost:(\d+)/);
        if(match){clearTimeout(timer);resolve(Number(match[1]));}});
      child.once('exit',()=>{clearTimeout(timer);reject(Error('candidate exited'));});
    });
    const base=`http://127.0.0.1:${port}`;
    const post=payload=>fetch(`${base}/api/execute-task`,{method:'POST',
      headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(10000)});
    const sentinel='LIVE_BOUNDARY_PRIVATE_SENTINEL';
    const started=performance.now();
    const rejected=await post({description:sentinel,hub:'invalid',privateMode:true});
    assert.equal(rejected.status,400);
    assert.deepEqual(await rejected.json(),{error:'Invalid task payload'});
    context.diagnostic(JSON.stringify({fixture:'private-invalid-payload',http:400,
      executor:'none',latencyMs:Math.round(performance.now()-started),scope:'rejection, not model reasoning'}));
    // Disconnect before end: no task may be parsed or reserved from a partial body.
    await new Promise(resolve=>{
      const request=http.request({hostname:'127.0.0.1',port,path:'/api/execute-task',method:'POST',
        headers:{'Transfer-Encoding':'chunked','Content-Type':'application/json'}});
      request.on('error',()=>{});request.once('close',resolve);
      request.write('{"description":"LIVE_BOUNDARY_ABANDONED');
      setTimeout(()=>request.destroy(),50);
    });
    const healthy=await fetch(`${base}/`,{signal:AbortSignal.timeout(5000)});
    assert.equal(healthy.status,200);await healthy.arrayBuffer();
    const models=await (await fetch(`${base}/api/models`,{signal:AbortSignal.timeout(10000)})).json();
    assert.equal(models.capacity.reservedRamMb,0);
    assert.deepEqual(models.capacity.reservations,[]);
    for(const model of Object.values(models.tiers))assert.equal(model.admission.boundedSwapMb,0);
    assert.ok(!logs.includes(sentinel));
    assert.ok(!logs.includes('LIVE_BOUNDARY_ABANDONED'));
    assert.ok(!logs.includes('ERR_HTTP_HEADERS_SENT'));
    assert.deepEqual(fs.readdirSync(directory),[]);
    assert.equal(child.exitCode,null);
    context.diagnostic(JSON.stringify({fixture:'abandoned-body-recovery',http:200,
      reservationMb:0,credentialFiles:0,scope:'unmocked HTTP boundary, no model inference'}));
  }finally{
    if(child.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');
      await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('owned candidate cleanup timeout')),10000);
        child.once('exit',()=>{clearTimeout(timer);resolve();});});}
    fs.rmSync(directory,{recursive:true,force:true});
  }
});
