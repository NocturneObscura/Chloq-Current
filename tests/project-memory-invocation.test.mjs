import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

function run(script) {
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-memory-invocation-'));
  try{return spawnSync(process.execPath,['--import','./tests/fixtures/invocation-mocks.mjs','--input-type=module','-e',script],{
    cwd:fileURLToPath(new URL('..',import.meta.url)),encoding:'utf8',timeout:15000,env:{...process.env,CHLOQ_KEYSTORE_DIR:directory}});}
  finally{fs.rmSync(directory,{recursive:true,force:true});}
}
const prelude=`
import assert from 'node:assert/strict';
import {invokeModel} from './backend/modelInvocation.js';
import {generateLocalChat} from './backend/localRuntime.js';
import {issueProjectMemoryContext,withProjectMemoryContext,revokeProjectMemoryContext} from './backend/projectMemoryContext.js';
import {capacityLedger} from './backend/capacityLedger.js';
const reference='UNTRUSTED APPROVED PROJECT REFERENCE: Public Harbor port4317, source fixture:brief, revision1.';
const capability=issueProjectMemoryContext({snapshotId:'a'.repeat(64),reference,assertCurrent:()=>{}});
const task={description:'Public memory worker.',complexity:20,reasoning_type:'extraction',needs_web:false,selected_model:'smollm3-3b'};
const base=globalThis.fetch,observed=[];
globalThis.fetch=async(url,options={})=>{
 if(String(url).endsWith('/apply-template')||String(url).endsWith('/v1/chat/completions'))observed.push({route:String(url).split('/').at(-1),body:JSON.parse(options.body)});
 return base(url,options);
};
`;

test('every admitted local invocation stage carries the same complete reference into probe and generation',()=>{
  const result=run(prelude+`
  const messages=[{role:'system',content:'Public system instruction.'},{role:'user',content:'Public current request.'}],before=structuredClone(messages);
  for(const purpose of ['planner','validator','worker','cloud_fallback']) {
   const offset=observed.length;
   const output=await withProjectMemoryContext(capability,()=>invokeModel({provider:'local',purpose,task,tier:'3B',messages,timeoutMs:3000}));
   assert.equal(output,'SYNTHETIC_PUBLIC_OUTPUT');
   const calls=observed.slice(offset),probe=calls.find(c=>c.route==='apply-template'),generation=calls.find(c=>c.route==='completions');
   assert.ok(probe);assert.ok(generation);assert.deepEqual(generation.body.messages,probe.body.messages);
   assert.equal(generation.body.messages.length,2);assert.equal(generation.body.messages[0].content,'Public system instruction.');
   assert.ok(generation.body.messages[1].content.includes(reference));assert.ok(generation.body.messages[1].content.endsWith('Public current request.'));
   assert.deepEqual(messages,before);
  }
  const offset=observed.length;
  await withProjectMemoryContext(capability,()=>invokeModel({provider:'local',purpose:'worker',task:{...task,reasoning_type:'formatting'},tier:'3B',
   system:'Public synthesis instructions.',prompt:'Compile completed public task outputs.',timeoutMs:3000}));
  const synthesis=observed.slice(offset).find(c=>c.route==='completions');assert.ok(synthesis.body.messages.at(-1).content.includes(reference));
  assert.equal(capacityLedger.reservedRamMb,0);console.log('MEMORY_ALL_STAGES_CAPTURED');`);
  assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/MEMORY_ALL_STAGES_CAPTURED/);
});

test('raw local transport cannot silently ignore a selected memory context',()=>{
  const result=run(prelude+`
  await assert.rejects(withProjectMemoryContext(capability,()=>generateLocalChat({tier:'3B',messages:[{role:'user',content:'Public raw request.'}]})),
   error=>error.code==='MEMORY_CONTEXT_UNSUPPORTED');
  assert.equal(observed.length,0);assert.equal(capacityLedger.reservedRamMb,0);console.log('MEMORY_RAW_CONTEXT_REFUSED');`);
  assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/MEMORY_RAW_CONTEXT_REFUSED/);
});

test('revocation after context probing prevents actual generation and preserves cleanup accounting',()=>{
  const result=run(prelude+`
  const wrapped=globalThis.fetch;
  globalThis.fetch=async(url,options)=>{const response=await wrapped(url,options);if(String(url).endsWith('/props'))revokeProjectMemoryContext(capability);return response;};
  await assert.rejects(withProjectMemoryContext(capability,()=>invokeModel({provider:'local',purpose:'worker',task,tier:'3B',
   messages:[{role:'user',content:'Public current request.'}],timeoutMs:3000})),error=>error.code==='MEMORY_SNAPSHOT_STALE');
  assert.equal(observed.filter(c=>c.route==='completions').length,0);assert.equal(capacityLedger.reservedRamMb,0);console.log('MEMORY_PRE_DISPATCH_REVOKED');`);
  assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/MEMORY_PRE_DISPATCH_REVOKED/);
});

test('revocation while queued cannot start selected work or taint concurrent ordinary work',()=>{
  const result=run(prelude+`
  let entered,release;const started=new Promise(resolve=>entered=resolve),gate=new Promise(resolve=>release=resolve);
  const wrapped=globalThis.fetch;
  globalThis.fetch=async(url,options)=>{if(String(url).endsWith('/v1/chat/completions')){entered();await gate;}return wrapped(url,options);};
  const ordinary=invokeModel({provider:'local',purpose:'worker',task,tier:'3B',prompt:'Public ordinary request.',timeoutMs:5000});
  await started;
  const selected=withProjectMemoryContext(capability,()=>invokeModel({provider:'local',purpose:'worker',task,tier:'3B',prompt:'Public queued request.',timeoutMs:5000}));
  const rejected=assert.rejects(selected,error=>error.code==='MEMORY_SNAPSHOT_STALE');
  await new Promise(resolve=>setImmediate(resolve));revokeProjectMemoryContext(capability);release();
  assert.equal(await ordinary,'SYNTHETIC_PUBLIC_OUTPUT');await rejected;
  const dispatched=observed.filter(call=>call.route==='completions');assert.equal(dispatched.length,1);
  assert.equal(JSON.stringify(dispatched[0]).includes(reference),false);assert.equal(capacityLedger.reservedRamMb,0);
  console.log('MEMORY_QUEUE_AND_ORDINARY_ISOLATED');`);
  assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/MEMORY_QUEUE_AND_ORDINARY_ISOLATED/);
});

test('selected memory refuses missing ownership and prompt logging before generation',()=>{
  for(const failure of ['missing-owner','logging-enabled']) {
    const result=run(prelude+`
    const fs=await import('node:fs'),read=fs.default.readFileSync;
    fs.default.readFileSync=function(file,...args){
      if(${JSON.stringify(failure)}==='missing-owner'&&String(file).endsWith('/logs/llama-server.pid.identity'))throw Error('Public missing owner fixture');
      const value=read.call(this,file,...args);
      if(${JSON.stringify(failure)}==='logging-enabled'&&String(file)==='/proc/99999999/cmdline')return value.replace('--log-disable','--log-enable');
      return value;
    };
    await assert.rejects(withProjectMemoryContext(capability,()=>invokeModel({provider:'local',purpose:'worker',task,tier:'3B',prompt:'Public request.',timeoutMs:3000})));
    assert.equal(observed.filter(call=>call.route==='completions').length,0);assert.equal(capacityLedger.reservedRamMb,0);
    console.log('MEMORY_UNSAFE_RUNTIME_REFUSED');`);
    assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/MEMORY_UNSAFE_RUNTIME_REFUSED/);
  }
});
