import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
for(const confirmed of [true,false])test(`shared expiry retains native capacity until ${confirmed?'confirmed fixture exit':'operator recovery for unconfirmed exit'}`,()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-shared-native-'));
 const script=`import assert from 'node:assert/strict';import fs from 'node:fs';import {EventEmitter} from 'node:events';
  import {InteractionBudgets} from './backend/interactionBudget.js';import {elapsedBudget} from './backend/elapsedBudget.js';
  import {requestCancellation,bindRequestBudget,assertRequestBudget} from './backend/requestCancellation.js';
  import {invokeModel} from './backend/modelInvocation.js';import {capacityLedger} from './backend/capacityLedger.js';
  import {localRuntimeBusy} from './backend/localRuntime.js';
  const events=[],at=()=>performance.now();let now=0;
  const childProcess=await import('node:child_process'),{syncBuiltinESMExports}=await import('node:module');
  const execute=childProcess.default.execFile;
  childProcess.default.execFile=(file,args,options,callback)=>{
    if(file==='/usr/bin/python3'&&args.some(arg=>String(arg).endsWith('/stop_owned_runtime.py'))){
      if(!${confirmed}){queueMicrotask(()=>callback(Error('PUBLIC unconfirmed exit'),'','RUNTIME_TERMINATION_UNCONFIRMED'));return;}
      return execute(file,args,options,(error,stdout,stderr)=>{
        if(!error&&stdout.trim()==='{"confirmed":true}')events.push({type:'confirmed_fixture_exit',at:at(),reserved:capacityLedger.reservedRamMb});
        callback(error,stdout,stderr);
      });
    }
    return execute(file,args,options,callback);
  };syncBuiltinESMExports();
  const release=capacityLedger.release;capacityLedger.release=function(...args){const value=release.apply(this,args);events.push({type:'reservation_release',at:at(),reserved:this.reservedRamMb});return value;};
  const r=new InteractionBudgets(),clock=elapsedBudget(600,{platform:'test',monotonic:()=>now});
  const p=r.create(clock,{});p.publish([1]);p.release();const req=new EventEmitter(),res=new EventEmitter();
  const signal=requestCancellation(req,res,{timeoutMs:1000,onDeadline:()=>{events.push({type:'timeout_response',at:at(),reserved:capacityLedger.reservedRamMb});res.writableEnded=true;res.emit('finish');}});
  bindRequestBudget(signal,r.claim(p.identity,{},1));
  const base=globalThis.fetch;let started;const active=new Promise(resolve=>{started=resolve;});
  globalThis.fetch=async(url,args)=>{if(!String(url).endsWith('/v1/chat/completions'))return base(url,args);
   events.push({type:'generation_start',at:at(),reserved:capacityLedger.reservedRamMb});started();
   return new Promise((resolve,reject)=>args.signal.addEventListener('abort',()=>{events.push({type:'transport_abort',at:at(),quiescence:'unknown'});reject(args.signal.reason);},{once:true}));};
  const options={provider:'local',purpose:'worker',tier:'3B',task:{description:'PUBLIC hold',complexity:20,reasoning_type:'extraction',needs_web:false},messages:[{role:'user',content:'PUBLIC hold'}]};
  const pending=invokeModel({...options,signal});await active;now=601;assert.throws(()=>assertRequestBudget(signal));await assert.rejects(pending);
  const end=at()+2000;while(localRuntimeBusy()&&at()<end)await new Promise(resolve=>setTimeout(resolve,2));
  assert.equal(localRuntimeBusy(),false);assert.equal(events.find(e=>e.type==='timeout_response').reserved,600);
  assert.equal(capacityLedger.reservedRamMb,${confirmed?0:600});
  if(${confirmed}){assert.ok(events.some(e=>e.type==='confirmed_fixture_exit'));assert.ok(events.findIndex(e=>e.type==='confirmed_fixture_exit')<events.findIndex(e=>e.type==='reservation_release'));}
  else{assert.ok(!events.some(e=>e.type==='reservation_release'));await assert.rejects(invokeModel(options),e=>e.code==='LOCAL_RUNTIME_CLEANUP_UNCONFIRMED');}
  r.close();console.log(JSON.stringify({scope:'synthetic native identity/transport, no hardware inference',owned:true,exitConfirmed:${confirmed},events,finalReserved:capacityLedger.reservedRamMb}));`;
 try{
  const result=spawnSync(process.execPath,['--import','./tests/fixtures/shared-budget-mocks.mjs','--input-type=module','-e',script],{
   cwd:fileURLToPath(new URL('..',import.meta.url)),encoding:'utf8',timeout:15000,env:{...process.env,CHLOQ_KEYSTORE_DIR:dir,CHLOQ_BUDGET_ARM:'positive'}});
  assert.equal(result.status,0,result.stderr);console.log(result.stdout.trim());
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
