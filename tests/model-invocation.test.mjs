import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {invokeModel,localWorkerModel} from '../backend/modelInvocation.js';
import {withPrivateBoundary} from '../backend/privacyBoundary.js';
const task={description:'PUBLIC gateway fixture',complexity:60,reasoning_type:'simple_code',needs_web:false,selected_model:'qwen2.5-7b-instruct'};

test('gateway refuses wrong purpose/private/image before cloud transport while retaining public Gemini',async()=>{
 let calls=0;
 const transport=async()=>{calls++;return new Response(JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:[{text:'PUBLIC_OK'}]}}]}));};
 const cloud={provider:'gemini',purpose:'worker',task,model:'synthetic',apiKey:'synthetic-only',contents:[],fetchImpl:transport};
 for(const change of [{purpose:'planner'},{provider:'unregistered'},
   {task:{...task,privateMode:true}},{task:{...task,description:'#private PUBLIC_FIXTURE'}}])
  await assert.rejects(invokeModel({...cloud,...change}),error=>error.code==='MODEL_INVOCATION_BLOCKED');
 await assert.rejects(withPrivateBoundary(()=>invokeModel(cloud)),/private mode/);
 await assert.rejects(invokeModel({...cloud,provider:'nvidia',messages:[{role:'user',content:'PUBLIC'}],
  task:{...task,imageData:'data:image/png;base64,dGVzdA=='}}),/text-only/);
 assert.equal(calls,0);
 const result=await invokeModel({...cloud,task:{...task,imageData:'data:image/png;base64,dGVzdA=='}});
 assert.equal(result.data.candidates[0].content.parts[0].text,'PUBLIC_OK');assert.equal(calls,1);
});

test('already aborted authority forbids every provider before work',async()=>{
 const controller=new AbortController();controller.abort(Error('PUBLIC parent expired'));
 for(const provider of ['local','gemini','nvidia'])await assert.rejects(invokeModel({provider,purpose:'worker',task,
  model:task.selected_model,signal:controller.signal,fetchImpl:()=>{throw Error('transport must not run');}}),/PUBLIC parent expired/);
});

test('worker resolution retains positive preferred controls and explicit opt-in',()=>{
 const cases=[
  [{...task,selected_model:undefined},'qwen2.5-7b-instruct'],
  [{...task,complexity:45,reasoning_type:'general',selected_model:undefined},'qwen3-4b'],
  [{...task,complexity:74,reasoning_type:'general',selected_model:undefined},'ministral-3-8b-reasoning-2512'],
  [{...task,complexity:95,reasoning_type:'complex_reasoning',allow9B:true,selected_model:undefined},'gemma-2-9b-it'],
  [{...task,complexity:20,reasoning_type:'simple_qa',selected_model:'smollm3-3b'},'smollm3-3b']
 ];
 for(const [input,want] of cases)assert.equal(localWorkerModel(input),want);
 for(const override of [{selected_model:'smollm3-3b'},{imageData:'image'},
  {complexity:95,reasoning_type:'complex_reasoning',selected_model:undefined},
  {complexity:20,reasoning_type:'prediction'}, {needs_web:null}])
  assert.throws(()=>localWorkerModel({...task,...override}),error=>error.code==='MODEL_INVOCATION_BLOCKED');
});

test('gateway keeps helper roles distinct and rechecks caller budget at native dispatch',()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-gateway-budget-'));
 const script=`import assert from 'node:assert/strict';import fs from 'node:fs';
  import {EventEmitter} from 'node:events';
  import {invokeModel} from './backend/modelInvocation.js';
  import {generateLocalChat} from './backend/localRuntime.js';
  import {capacityLedger} from './backend/capacityLedger.js';
  import {requestCancellation} from './backend/requestCancellation.js';
  import {withPrivateBoundary} from './backend/privacyBoundary.js';
  const task=${JSON.stringify(task)},messages=[{role:'user',content:'PUBLIC helper'}];
  for(const purpose of ['planner','validator','web_extractor']){
    const output=await invokeModel({provider:'local',purpose,task:{...task,needs_web:true},tier:'3B',messages});
    assert.equal(output,'SYNTHETIC_PUBLIC_OUTPUT');
    await assert.rejects(invokeModel({provider:'local',purpose,task:{...task,needs_web:true},tier:'7B',messages}),/blocked/);
  }
  await assert.rejects(invokeModel({provider:'local',purpose:'private_default',tier:'3B',messages}),/private scope/);
  await assert.rejects(withPrivateBoundary(()=>invokeModel({provider:'local',purpose:'planner',tier:'3B',messages})),/private execution purpose/);
  assert.equal(await withPrivateBoundary(()=>invokeModel({provider:'local',purpose:'private_default',task:{needs_web:false},tier:'3B',messages})),'SYNTHETIC_PUBLIC_OUTPUT');
  const read=fs.readFileSync;let uptime=100;
  fs.readFileSync=function(file,...args){return String(file)==='/proc/uptime'?uptime+'.00 0.00':read.call(this,file,...args);};
  const req=new EventEmitter(),res=new EventEmitter();
  const parent=requestCancellation(req,res,{timeoutMs:1000});
  const base=globalThis.fetch;let generations=0;
  globalThis.fetch=async(url,options)=>{
    if(String(url).endsWith('/v1/chat/completions'))generations++;
    const result=await base(url,options);
    if(String(url).endsWith('/props'))uptime=102; // Suspend after probes, before native dispatch.
    return result;
  };
  await assert.rejects(invokeModel({provider:'local',purpose:'worker',task,model:task.selected_model,messages,signal:parent}),/deadline|REQUEST_DEADLINE/);
  assert.equal(generations,0);assert.equal(capacityLedger.reservedRamMb,0);
  res.emit('finish');console.log('GATEWAY_HELPERS_AND_BUDGET_OK');`;
 try{
  const result=spawnSync(process.execPath,['--import','./tests/fixtures/invocation-mocks.mjs','--input-type=module','-e',script],{
   cwd:fileURLToPath(new URL('..',import.meta.url)),encoding:'utf8',timeout:15000,env:{...process.env,CHLOQ_KEYSTORE_DIR:directory}});
  assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/GATEWAY_HELPERS_AND_BUDGET_OK/);
 }finally{fs.rmSync(directory,{recursive:true,force:true});}
});

test('gateway queue expiry does not start work and private scope stays isolated from public work',()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-gateway-queue-'));
 const script=`import assert from 'node:assert/strict';
  import {invokeModel} from './backend/modelInvocation.js';
  import {capacityLedger} from './backend/capacityLedger.js';
  import {withPrivateBoundary,isPrivateExecution} from './backend/privacyBoundary.js';
  const task={description:'PUBLIC queue',complexity:20,reasoning_type:'extraction',needs_web:false},
    options={provider:'local',purpose:'worker',task,tier:'3B',messages:[{role:'user',content:'PUBLIC queue'}]};
  const base=globalThis.fetch;let started,release,calls=0;const scopes=[];
  const active=new Promise(r=>{started=r;});
  globalThis.fetch=async(url,args)=>{
    if(!String(url).endsWith('/v1/chat/completions'))return base(url,args);
    calls++;scopes.push(isPrivateExecution());
    if(calls===1){started();return new Promise(r=>{release=()=>r(new Response(JSON.stringify({choices:[{message:{content:'PUBLIC_OK'},finish_reason:'stop'}]})));});}
    return base(url,args);
  };
  const first=invokeModel({...options,timeoutMs:5000});await active;
  assert.equal(capacityLedger.reservedRamMb,600);
  await assert.rejects(invokeModel({...options,timeoutMs:30}),/deadline|REQUEST_DEADLINE/);
  assert.equal(calls,1);assert.equal(capacityLedger.reservedRamMb,600);
  release();assert.equal(await first,'PUBLIC_OK');
  const outcomes=await Promise.all([
    withPrivateBoundary(()=>invokeModel({...options,purpose:'private_default'})),invokeModel(options)]);
  assert.deepEqual(outcomes,['SYNTHETIC_PUBLIC_OUTPUT','SYNTHETIC_PUBLIC_OUTPUT']);
  assert.deepEqual(scopes,[false,true,false]);assert.equal(capacityLedger.reservedRamMb,0);
  console.log('GATEWAY_QUEUE_AND_SCOPE_OK');`;
 try{
  const result=spawnSync(process.execPath,['--import','./tests/fixtures/invocation-mocks.mjs','--input-type=module','-e',script],{
   cwd:fileURLToPath(new URL('..',import.meta.url)),encoding:'utf8',timeout:15000,env:{...process.env,CHLOQ_KEYSTORE_DIR:directory}});
  assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/GATEWAY_QUEUE_AND_SCOPE_OK/);
 }finally{fs.rmSync(directory,{recursive:true,force:true});}
});

test('gateway refuses ownerless native work before dispatch or reservations',()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-gateway-hold-'));
 const script=`import assert from 'node:assert/strict';import fs from 'node:fs';
  import {invokeModel} from './backend/modelInvocation.js';
  import {capacityLedger} from './backend/capacityLedger.js';
  import {localRuntimeBusy} from './backend/localRuntime.js';
  const read=fs.readFileSync;
  fs.readFileSync=function(file,...args){if(String(file).endsWith('/logs/llama-server.pid'))throw Error('no synthetic owner');return read.call(this,file,...args);};
  const task={description:'PUBLIC cancellation',complexity:20,reasoning_type:'extraction',needs_web:false},
    options={provider:'local',purpose:'worker',task,tier:'3B',messages:[{role:'user',content:'PUBLIC cancellation'}]};
  const base=globalThis.fetch;let started,calls=0;const active=new Promise(r=>{started=r;});
  globalThis.fetch=async(url,args)=>{
    if(!String(url).endsWith('/v1/chat/completions'))return base(url,args);
    calls++;started();return new Promise((resolve,reject)=>args.signal.addEventListener('abort',()=>reject(args.signal.reason),{once:true}));
  };
  await assert.rejects(invokeModel(options),/owned runtime/i);
  assert.equal(localRuntimeBusy(),false);assert.equal(capacityLedger.reservedRamMb,0);
  assert.equal(calls,0);
  console.log('GATEWAY_QUARANTINE_OK');`;
 try{
  const result=spawnSync(process.execPath,['--import','./tests/fixtures/invocation-mocks.mjs','--input-type=module','-e',script],{
   cwd:fileURLToPath(new URL('..',import.meta.url)),encoding:'utf8',timeout:15000,env:{...process.env,CHLOQ_KEYSTORE_DIR:directory}});
  assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/GATEWAY_QUARANTINE_OK/);
 }finally{fs.rmSync(directory,{recursive:true,force:true});}
});
