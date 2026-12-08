import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {boundedRuntimeIdentity,trialRuntimeGate,runtimeBundleFingerprint} from '../scripts/lib/trial_runtime_gate.mjs';
test('runtime identity uses bounded reads and rejects missing, empty, directory and oversized files',()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-runtime-gate-test-'));
  const file=path.join(directory,'fixture');
  try{
    assert.equal(boundedRuntimeIdentity(directory),null);
    assert.equal(boundedRuntimeIdentity(file),null);
    fs.writeFileSync(file,'');assert.equal(boundedRuntimeIdentity(file),null);
    const content=Buffer.alloc(600000,42);fs.writeFileSync(file,content);
    assert.equal(boundedRuntimeIdentity(file),crypto.createHash('sha256').update(content).digest('hex'));
    fs.truncateSync(file,32*1024*1024+1);assert.equal(boundedRuntimeIdentity(file),null);
  }finally{fs.rmSync(directory,{recursive:true,force:true});}
});
test('crashed runtime identity cannot be admitted for another model experiment',()=>{
  assert.deepEqual(trialRuntimeGate('0b0c55d6ee4e6a7511b90f75deee67e9838f7bc05c0d4e814325dcfabccc3779'),
    {admitted:false,reason:'NATIVE_LOAD_CRASH_UNRESOLVED'});
});
test('replacement and unknown binaries do not silently clear the safety hold',()=>{
  assert.equal(trialRuntimeGate('a'.repeat(64)).reason,'RUNTIME_NOT_REVIEWED');
  for(const identity of [null,undefined,'','bad',123]){
    assert.deepEqual(trialRuntimeGate(identity),{admitted:false,reason:'RUNTIME_IDENTITY_UNAVAILABLE'});
  }
});
test('official diagnostic requires both executable and complete bundle identity',()=>{
  const sha='03ca7cf8c26a7c1ea28f2430c12a8d55f10ca228751513eb7a217db663be4c43';
  const fingerprint='bccd0c33ff8091e329063791386bb464ba3b1eae0678e49163a9428adb4dfcfc';
  assert.equal(trialRuntimeGate(sha).admitted,false);
  assert.equal(trialRuntimeGate(sha,{officialDiagnostic:true}).admitted,false);
  assert.equal(trialRuntimeGate(sha,{officialDiagnostic:true,bundleFingerprint:'a'.repeat(64)}).admitted,false);
  assert.equal(trialRuntimeGate(sha,{officialDiagnostic:true,bundleFingerprint:fingerprint}).admitted,true);
});
test('bundle fingerprint changes for a library mutation or extra file and rejects escaping links',()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-runtime-bundle-test-'));
  try{
    fs.writeFileSync(path.join(directory,'library'),'public fixture');
    fs.symlinkSync('library',path.join(directory,'library-link'));
    const original=runtimeBundleFingerprint(directory);assert.match(original,/^[a-f0-9]{64}$/);
    fs.writeFileSync(path.join(directory,'library'),'changed');
    assert.notEqual(runtimeBundleFingerprint(directory),original);
    fs.symlinkSync('../elsewhere',path.join(directory,'escape'));
    assert.equal(runtimeBundleFingerprint(directory),null);
  }finally{fs.rmSync(directory,{recursive:true,force:true});}
});
test('runtime gate executes before ledger reservation, model hashing or native launch',()=>{
  const source=fs.readFileSync(new URL('../scripts/isolated_9b_trial.mjs',import.meta.url),'utf8');
  const gate=source.indexOf('const runtimeGate=');
  assert.ok(gate>0);
  assert.ok(source.indexOf('runtimeGate.admitted',gate)<source.indexOf('capacityLedger.reserve'));
  assert.ok(source.indexOf("if(!admitted)process.exit(2)")<source.indexOf('fs.createReadStream(model.path'));
  assert.match(source,/runtimeSha256,runtimeGate/);
});

test('shipped runtime gate has no workstation-specific diagnostic path', async()=>{
  const source=fs.readFileSync(new URL('../scripts/lib/trial_runtime_gate.mjs',import.meta.url),'utf8');
  const localHomePath=/['"`]\/(?:home|Users)\/[^/'"`\s]+\//;
  assert.equal(localHomePath.test(source),false,'shipping module must not contain an account-specific path');
  const gate=await import('../scripts/lib/trial_runtime_gate.mjs');
  assert.equal(Object.hasOwn(gate,'officialRuntimeDirectory'),false);
  assert.equal(gate.runtimeLaunchHold('0b0c55d6ee4e6a7511b90f75deee67e9838f7bc05c0d4e814325dcfabccc3779'),'NATIVE_LOAD_CRASH_UNRESOLVED');
  assert.equal(gate.runtimeLaunchHold('03ca7cf8c26a7c1ea28f2430c12a8d55f10ca228751513eb7a217db663be4c43'),'DIAGNOSTIC_RUNTIME_NOT_PRODUCTION_QUALIFIED');
});
