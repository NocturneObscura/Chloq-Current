import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

function run(body){
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-initialization-budget-'));
 try{
  return spawnSync(process.execPath,['--import','./tests/fixtures/invocation-mocks.mjs','--input-type=module','-e',`
   import assert from 'node:assert/strict';
   import {invokeModel} from './backend/modelInvocation.js';
   import {localRuntimeBusy} from './backend/localRuntime.js';
   import {capacityLedger} from './backend/capacityLedger.js';
   const base=globalThis.fetch;let generations=0,healthCalls=0;
   globalThis.fetch=async(url,options)=>{
    if(String(url).endsWith('/health')&&healthCalls++===0){
     await new Promise(resolve=>setTimeout(resolve,120));options.signal.throwIfAborted();
    }
    if(String(url).endsWith('/v1/chat/completions'))generations++;
    return base(url,options);
   };
   const options={provider:'local',purpose:'planner',tier:'3B',messages:[{role:'user',content:'PUBLIC readiness budget fixture'}],timeoutMs:40};
   ${body}
  `],{cwd:fileURLToPath(new URL('..',import.meta.url)),env:{...process.env,CHLOQ_KEYSTORE_DIR:directory},encoding:'utf8',timeout:10000});
 }finally{fs.rmSync(directory,{recursive:true,force:true});}
}

test('bounded native initialization does not consume the inference allowance',()=>{
 const result=run(`assert.equal(await invokeModel({...options,initializationTimeoutMs:1000}),'SYNTHETIC_PUBLIC_OUTPUT');assert.equal(generations,1);assert.equal(capacityLedger.reservedRamMb,0);`);
 assert.equal(result.status,0,result.stderr);
});
test('initialization remains bounded and cancellation never dispatches a model',()=>{
 const result=run(`
  await assert.rejects(invokeModel({...options,initializationTimeoutMs:30}),/initialization.*deadline/i);
  assert.equal(generations,0);assert.equal(capacityLedger.reservedRamMb,0);
 `);
 assert.equal(result.status,0,result.stderr);
});
test('parent expiry still cancels initialization within the original interaction',()=>{
 const result=run(`
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(Error('PUBLIC parent expiry')),30);
  try{await assert.rejects(invokeModel({...options,initializationTimeoutMs:1000,signal:controller.signal}),/PUBLIC parent expiry/);}
  finally{clearTimeout(timer);}
  const end=performance.now()+2000;while(localRuntimeBusy()&&performance.now()<end)await new Promise(r=>setTimeout(r,5));
  assert.equal(generations,0);assert.equal(capacityLedger.reservedRamMb,0);
 `);
 assert.equal(result.status,0,result.stderr);
});
test('queue expiry is checked synchronously at handoff before an elapsed timer can fire',()=>{
 const result=run(`
  const {default:fs}=await import('node:fs');const read=fs.readFileSync;let uptime=100;
  fs.readFileSync=function(file,...args){if(String(file)==='/proc/uptime')return uptime+'.00 0.00';return read.call(this,file,...args);};
  const transport=globalThis.fetch;let started,release;const active=new Promise(r=>started=r);
  globalThis.fetch=async(url,args)=>{
   if(String(url).endsWith('/v1/chat/completions')){
    generations++;if(generations===1){started();return new Promise(r=>release=()=>r(new Response(JSON.stringify({choices:[{message:{content:'PUBLIC first'},finish_reason:'stop'}]}))));}
   }
   return transport(url,args);
  };
  const first=invokeModel({...options,timeoutMs:5000});await active;
  const queued=invokeModel(options),rejected=assert.rejects(queued,/queue.*deadline/i);
  uptime=101;release();assert.equal(await first,'PUBLIC first');await rejected;assert.equal(generations,1);assert.equal(capacityLedger.reservedRamMb,0);
 `);
 assert.equal(result.status,0,result.stderr);
});
