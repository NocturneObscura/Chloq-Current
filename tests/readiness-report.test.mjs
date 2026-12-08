import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {collectReadiness,readDiagnosticJson} from '../backend/readinessReport.js';

function fixture(t) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-readiness-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  fs.mkdirSync(path.join(root,'models'));
  const registry={runtime:{provider:'llama.cpp',executable:path.join(root,'runtime'),endpoint:'http://127.0.0.1:8080'},
    tiers:{'3B':{id:'public-test-model',path:'models/model.gguf',sha256:'a'.repeat(64),estimatedResidentMb:2800,estimatedTaskMb:600}}};
  const options={registry,projectRoot:root,env:{},config:{hardware:{maxLocalTemperatureC:85}},
    metrics:{ram_available_mb:5000,cpu_temp_celsius:50},nodeVersion:'24.19.0',platform:'linux',host:'127.0.0.1'};
  return {root,registry,options,report:extra=>collectReadiness({...options,...extra})};
}

test('missing local prerequisites are explicit and do not select another model',t=>{
  const f=fixture(t);
  fs.writeFileSync(path.join(f.root,'models','other.gguf'),'GGUFpublic');
  f.registry.tiers['1B']={id:'another-model',path:'models/other.gguf',sha256:'b'.repeat(64),estimatedResidentMb:1300};
  const result=f.report();
  assert.equal(result.selectedTier,'3B');
  assert.equal(result.runtime.state,'missing');
  assert.equal(result.model.state,'missing');
  assert.equal(result.ready,false);assert.equal(result.exitCode,2);
  assert.equal(result.reservationAcquired,false);
});

test('an installed executable and GGUF header remain unqualified and are never executed',t=>{
  const f=fixture(t),sentinel=path.join(f.root,'executed');
  fs.writeFileSync(f.registry.runtime.executable,`#!/bin/sh\ntouch '${sentinel}'\n`,{mode:0o700});
  fs.writeFileSync(path.join(f.root,'models','model.gguf'),'GGUFpublic');
  const result=f.report();
  assert.equal(result.runtime.state,'present');
  assert.equal(result.runtime.hold,null);
  assert.equal(result.runtime.qualification,'not_checked');
  assert.equal(result.model.state,'present_unverified');
  assert.equal(result.model.integrity,'not_checked');
  assert.equal(result.model.qualification,'not_checked');
  assert.equal(result.ready,false);assert.equal(result.exitCode,2);
  assert.equal(fs.existsSync(sentinel),false);
});

test('known crashed and diagnostic-only identities preserve their production holds',t=>{
  const f=fixture(t);
  fs.writeFileSync(f.registry.runtime.executable,'fixed fixture',{mode:0o700});
  for(const [hash,reason] of [
    ['0b0c55d6ee4e6a7511b90f75deee67e9838f7bc05c0d4e814325dcfabccc3779','NATIVE_LOAD_CRASH_UNRESOLVED'],
    ['03ca7cf8c26a7c1ea28f2430c12a8d55f10ca228751513eb7a217db663be4c43','DIAGNOSTIC_RUNTIME_NOT_PRODUCTION_QUALIFIED'],
    [null,'RUNTIME_IDENTITY_UNAVAILABLE']]) {
    const result=f.report({identifyRuntime:()=>hash});
    assert.equal(result.runtime.hold,reason);assert.equal(result.runtime.state,'held');
    assert.equal(result.ready,false);
  }
});

test('model directories, empty files, invalid headers and incomplete shards cannot look installed',t=>{
  const f=fixture(t),model=path.join(f.root,'models','model.gguf');
  fs.mkdirSync(model);assert.equal(f.report().model.state,'invalid');fs.rmdirSync(model);
  fs.writeFileSync(model,'');assert.equal(f.report().model.state,'invalid');
  fs.writeFileSync(model,'not-a-model');assert.equal(f.report().model.state,'invalid');
  fs.writeFileSync(model,Buffer.from([0xc7,0xc7,0xd5,0xc6]));assert.equal(f.report().model.state,'invalid');
  fs.writeFileSync(model,'GGUFpublic');f.registry.tiers['3B'].companionPaths=['models/shard2.gguf'];f.registry.tiers['3B'].companionSha256={'models/shard2.gguf':'c'.repeat(64)};
  assert.equal(f.report().model.state,'incomplete');
  fs.writeFileSync(path.join(f.root,'models','shard2.gguf'),'GGUFpublic');
  assert.equal(f.report().model.state,'present_unverified');
});

test('cold estimate includes owner guard, rejects swap credit and applies the supplied lower temperature policy',t=>{
  const f=fixture(t);
  const memory=f.report({metrics:{ram_available_mb:4020,swap_free_mb:99999,cpu_temp_celsius:50}}).hardware;
  assert.equal(memory.coldRequiredMb,4064);
  assert.equal(memory.coldEstimateFits,false);assert.equal(memory.swapCreditMb,0);
  const heat=f.report({config:{hardware:{maxLocalTemperatureC:60}},metrics:{ram_available_mb:5000,cpu_temp_celsius:65}}).hardware;
  assert.equal(heat.temperatureLimitC,60);assert.equal(heat.reason,'TEMPERATURE_LIMIT');
  assert.equal(f.report({metrics:{ram_available_mb:5000,cpu_temp_celsius:null}}).hardware.reason,'TEMPERATURE_UNAVAILABLE');
  assert.equal(f.report({config:{hardware:{maxLocalTemperatureC:100}}}).hardware.temperatureLimitC,85);
});

test('unsupported endpoints and malformed input refuse without exposing configured strings',t=>{
  const f=fixture(t),secret='SYNTHETIC_SECRET_SENTINEL';
  f.registry.runtime.endpoint=`https://user:${secret}@untrusted.invalid/runtime`;
  f.registry.runtime.executable=path.join(f.root,secret);
  const result=f.report();
  assert.equal(result.exitCode,1);assert.equal(result.configuration.reason,'UNSUPPORTED_RUNTIME_ENDPOINT');
  assert.equal(JSON.stringify(result).includes(secret),false);
  assert.equal(f.report({registry:null}).exitCode,1);
  assert.equal(f.report({tier:'invented'}).exitCode,1);
});

test('application profile has a separate prerequisite-only scope and does not require optional local assets',t=>{
  const f=fixture(t),result=f.report({profile:'app'});
  assert.equal(result.ready,true);assert.equal(result.exitCode,0);
  assert.equal(result.scope,'application_prerequisites_only');
  assert.equal(result.localInferenceReady,false);
  assert.equal(f.report({profile:'app',nodeVersion:'16.20.0'}).ready,false);
  assert.equal(f.report({profile:'app',host:'0.0.0.0'}).exitCode,1);
});

test('sparse companion input refuses as invalid configuration instead of throwing or probing',t=>{
  const f=fixture(t);
  f.registry.tiers['3B'].companionPaths=new Array(1);
  assert.equal(f.report().exitCode,1);
});

test('invalid caller-selected labels are not reflected into diagnostic output',t=>{
  const f=fixture(t),secret='SYNTHETIC_LABEL_SECRET';
  for(const input of [{profile:secret},{tier:secret},{profile:{secret}},{observedAt:secret}]) {
    const result=f.report(input);
    assert.equal(result.exitCode,1);
    assert.equal(JSON.stringify(result).includes(secret),false);
  }
});

test('replacing a selected model with a symlink during inspection refuses it',t=>{
  const f=fixture(t),model=path.join(f.root,'models','model.gguf'),target=path.join(f.root,'target.gguf');
  fs.writeFileSync(model,'GGUFpublic');fs.writeFileSync(target,'GGUFother');
  const original=fs.openSync;
  fs.openSync=function(file,...args) {
    if(file===model) {fs.unlinkSync(model);fs.symlinkSync(target,model);}
    return original.call(fs,file,...args);
  };
  try {assert.notEqual(f.report().model.state,'present_unverified');}
  finally {fs.openSync=original;}
});

test('diagnostic JSON reads enforce regular-file, size and parse limits with fixed errors',t=>{
  const f=fixture(t),file=path.join(f.root,'input.json');
  fs.writeFileSync(file,'{"public":true}');
  assert.deepEqual(readDiagnosticJson(file),{public:true});
  assert.throws(()=>readDiagnosticJson(file,{maxBytes:5}),/^Error: DIAGNOSTIC_INPUT_UNAVAILABLE$/);
  fs.writeFileSync(file,'not-json SYNTHETIC_SECRET');
  assert.throws(()=>readDiagnosticJson(file),/^Error: DIAGNOSTIC_INPUT_UNAVAILABLE$/);
  assert.throws(()=>readDiagnosticJson(f.root),/^Error: DIAGNOSTIC_INPUT_UNAVAILABLE$/);
});

test('oversized and non-executable runtime files never reach identity reading',t=>{
  const f=fixture(t),file=f.registry.runtime.executable;
  fs.writeFileSync(file,'public fixture',{mode:0o600});
  let reads=0;
  assert.equal(f.report({identifyRuntime:()=>{reads++;return 'a'.repeat(64);}}).runtime.state,'unavailable');
  fs.chmodSync(file,0o700);fs.truncateSync(file,32*1024*1024+1);
  assert.equal(f.report({identifyRuntime:()=>{reads++;return 'a'.repeat(64);}}).runtime.state,'unavailable');
  assert.equal(reads,0);
});

test('opt-in Windows shell prerequisites never imply native inference readiness',t=>{
  const f=fixture(t), app={platform:'win32',profile:'app',metrics:{}};
  const env={CHLOQ_EXPERIMENT_WINDOWS_APP_SHELL:'1'};
  assert.equal(f.report(app).ready,false);
  assert.equal(f.report({...app,env:{CHLOQ_EXPERIMENT_WINDOWS_APP_SHELL:'true'}}).ready,false);
  const result=f.report({...app,env});
  assert.equal(result.ready,true);
  assert.equal(result.exitCode,0);
  assert.equal(result.scope,'application_prerequisites_only');
  assert.equal(result.localInferenceReady,false);
  assert.equal(result.reservationAcquired,false);
  assert.equal(result.runtime.qualification,'not_checked');
  assert.equal(result.model.integrity,'not_checked');
  assert.equal(result.hardware.reason,'TEMPERATURE_UNAVAILABLE');
  const local=f.report({...app,profile:'local',env});
  assert.equal(local.ready,false);
  assert.equal(local.localInferenceReady,false);
  assert.equal(local.checks.find(c=>c.id==='native_process_control').reason,'NATIVE_PROCESS_CONTROL_UNAVAILABLE');
  assert.equal(f.report({...app,env,platform:'darwin'}).ready,false);
  assert.equal(f.report({...app,env,nodeVersion:'18.18.0'}).ready,false);
  assert.equal(f.report({...app,env,host:'0.0.0.0'}).configuration.reason,'UNSUPPORTED_LISTENER');
});
