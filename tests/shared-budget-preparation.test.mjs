import test from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
for(const stage of ['health','startup','generation'])test(`shared clock rechecked after ${stage} preparation before dispatch`,()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'budget-preparation-'));
 const script=`import assert from 'node:assert/strict';import fs from 'node:fs';import childProcess from 'node:child_process';import {syncBuiltinESMExports} from 'node:module';import {EventEmitter} from 'node:events';
  import {InteractionBudgets} from './backend/interactionBudget.js';import {elapsedBudget} from './backend/elapsedBudget.js';
  import {requestCancellation,bindRequestBudget} from './backend/requestCancellation.js';import {invokeModel} from './backend/modelInvocation.js';
  let now=0,armed=false,health=0,generation=0,launch=0;const stage=${JSON.stringify(stage)},read=fs.readFileSync;
  fs.readFileSync=function(file,...args){
   const p=String(file),value=read.call(this,file,...args),stack=new Error().stack;
   if(stage==='health'&&p.endsWith('/backend/models.json')&&stack.includes('at healthy'))now=601;
   if(stage==='startup'&&p===\`/proc/\${process.pid}/stat\`&&stack.includes('runStartScript'))now=601;
   if(stage==='generation'&&armed&&p.endsWith('/logs/llama-server.pid')&&stack.includes('ownedRuntimeIdentity'))now=601;
   return value;
  };
  const exec=childProcess.execFile;childProcess.execFile=(file,...args)=>{
   if(String(file).endsWith('/start_model_server.sh')){launch++;queueMicrotask(()=>args.at(-1)(Error('PUBLIC no real launcher'),'',''));return;}
   return exec(file,...args);
  };syncBuiltinESMExports();
  const base=globalThis.fetch;globalThis.fetch=async(url,options)=>{
   if(String(url).endsWith('/health')){health++;if(stage==='startup')return {ok:false};}
   if(String(url).endsWith('/v1/chat/completions'))generation++;
   const value=await base(url,options);if(String(url).endsWith('/props'))armed=true;return value;
  };
  const r=new InteractionBudgets(),p=r.create(elapsedBudget(600,{platform:'test',monotonic:()=>now}),{});p.publish([1]);p.release();
  const req=new EventEmitter(),res=new EventEmitter(),signal=requestCancellation(req,res,{timeoutMs:1000});bindRequestBudget(signal,r.claim(p.identity,{},1));
  await assert.rejects(invokeModel({provider:'local',purpose:'worker',tier:'3B',signal,
   task:{description:'PUBLIC preparation',complexity:20,reasoning_type:'extraction',needs_web:false},messages:[{role:'user',content:'PUBLIC preparation'}]}));
  if(stage==='health')assert.equal(health,0,'health must not start after preparation expires shared budget');
  if(stage==='startup')assert.equal(launch,0,'launcher must not start after owner identity preparation');
  if(stage==='generation')assert.equal(generation,0,'generation must not start after owned identity capture');
  res.writableEnded=true;res.emit('finish');r.close();console.log(JSON.stringify({stage,health,generation,launch,scope:'synthetic preparation clock steps; no native launch'}));`;
 try{const p=spawnSync(process.execPath,['--import','./tests/fixtures/shared-budget-mocks.mjs','--input-type=module','-e',script],{
  cwd:fileURLToPath(new URL('..',import.meta.url)),encoding:'utf8',timeout:15000,env:{...process.env,CHLOQ_KEYSTORE_DIR:dir,CHLOQ_BUDGET_ARM:'positive'}});
  assert.equal(p.status,0,p.stderr);console.log(p.stdout.trim());
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
