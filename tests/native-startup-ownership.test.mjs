import test from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';import {elapsedBudget} from '../backend/elapsedBudget.js';
const api=async()=>{assert.ok(fs.existsSync(new URL('../backend/runtimeLaunch.js',import.meta.url)),'managed launch ownership contract required');return import('../backend/runtimeLaunch.js');};
async function fixture(work){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-startup-ownership-'));fs.mkdirSync(path.join(root,'scripts'));
 fs.writeFileSync(path.join(root,'scripts/start_model_server.sh'),'#!/bin/bash\ntrap "" TERM\nwhile true; do read -t 1 -r ignored || true; done\n',{mode:0o700});
 try{await work(root);}finally{fs.rmSync(root,{recursive:true,force:true});}
}
test('expired initialization cannot start even a foreground launcher',()=>fixture(async root=>{
 const {startOwnedRuntime}=await api();
 await assert.rejects(startOwnedRuntime({root,tier:'3B',initializationBudget:{status:()=>({remainingMs:0,error:'REQUEST_DEADLINE_EXCEEDED'})}}),/initialization.*deadline/i);
 assert.equal(fs.existsSync(path.join(root,'logs')),false);
}));
test('cancelled pre-registration startup confirms original launcher exit before another launch',()=>fixture(async root=>{
 const {startOwnedRuntime,recoverOwnedStartup}=await api();const controller=new AbortController();const timer=setTimeout(()=>controller.abort(Error('PUBLIC startup cancel')),100);
 let failure;
 try{await startOwnedRuntime({root,tier:'3B',signal:controller.signal,initializationBudget:elapsedBudget(3000)});}catch(error){failure=error;}finally{clearTimeout(timer);}
 assert.ok(failure);assert.equal(failure.cleanupConfirmed,true);assert.ok(failure.startupRecovery);assert.deepEqual(Object.keys(failure.startupRecovery),[]);assert.equal(Object.isFrozen(failure.startupRecovery),true);assert.equal(await recoverOwnedStartup(failure.startupRecovery),true);
 assert.equal(fs.readdirSync(path.join(root,'logs','runtime-launch')).length,0);
}));
test('native execution gate precedes the public ready callback and survives registration failure',async()=>{
 const {superviseRuntimeOwner}=await import('../backend/runtimeOwnerGuard.js');const {processIdentity}=await import('../backend/processIdentity.js');
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-startup-gate-')),marker=path.join(directory,'executed');
 try{
  await assert.rejects(superviseRuntimeOwner({owner:processIdentity(process.pid),executable:process.execPath,args:['-e',`require('fs').writeFileSync(${JSON.stringify(marker)},'executed');setInterval(()=>{},1000)`],pidFile:path.join(directory,'model.pid'),onReady(){spawnSync('/usr/bin/python3',['-c','import time; time.sleep(0.15)']);throw Error('PUBLIC registration failure');}}),/PUBLIC registration failure/);
  assert.equal(fs.existsSync(marker),false,'native program must not run before ownership publication succeeds');
 }finally{fs.rmSync(directory,{recursive:true,force:true});}
});
test('production managed launcher publishes authenticated original ownership before fixed dummy execution',{timeout:15000},async()=>{
 const {startOwnedRuntime}=await api(),{terminateOwnedRuntime}=await import('../backend/runtimeTermination.js');
 const {copyAssetFixture}=await import('./fixtures/model-assets-fixture.mjs');
 const {runtimeAuthorization}=await import('../backend/runtimeAccess.js');
 const crypto=await import('node:crypto'),root=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-managed-launch-'));
 let identity,confirmed=true;
 try{
  copyAssetFixture(root);for(const dir of ['scripts/lib','logs','models/3b'])fs.mkdirSync(path.join(root,dir),{recursive:true});
  for(const file of ['scripts/start_model_server.sh','scripts/runtime_owner_guard.mjs','backend/runtimeOwnerGuard.js','backend/elapsedBudget.js'])fs.copyFileSync(new URL('../'+file,import.meta.url),path.join(root,file));
  fs.chmodSync(path.join(root,'scripts/start_model_server.sh'),0o700);
  const bytes='GGUF public managed startup dummy';fs.writeFileSync(path.join(root,'models/3b/smollm3-3b-q4_k_m.gguf'),bytes);
  const file=path.join(root,'backend/models.json'),registry=JSON.parse(fs.readFileSync(file));registry.runtime.executable=fs.realpathSync('/usr/bin/python3');registry.tiers['3B'].sha256=crypto.createHash('sha256').update(bytes).digest('hex');fs.writeFileSync(file,JSON.stringify(registry));
  fs.writeFileSync(path.join(root,'serve'),'import time\nwhile True: time.sleep(1)\n');
  identity=await startOwnedRuntime({root,tier:'3B',initializationBudget:elapsedBudget(5000)});confirmed=false;
  assert.ok(identity.guard&&identity.owner&&identity.authFile);assert.equal(fs.readdirSync(path.join(root,'logs/runtime-launch')).length,1);
  const end=performance.now()+2000;let headers;
  while(performance.now()<end){try{headers=runtimeAuthorization(identity,{directory:path.join(root,'logs/runtime-auth')});break;}catch{await new Promise(r=>setTimeout(r,10));}}
  assert.match(headers?.Authorization??'',/^Bearer [a-f0-9]{64}$/);
 }finally{
  if(identity){confirmed=await terminateOwnedRuntime(identity);confirmed=(await terminateOwnedRuntime(identity.guard))&&confirmed;}
  if(confirmed)fs.rmSync(root,{recursive:true,force:true});
  assert.equal(confirmed,true,'cleanup must confirm both original native and guard exit');
 }
});
