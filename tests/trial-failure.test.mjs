import test from 'node:test';
import assert from 'node:assert/strict';
import {trialFailure} from '../scripts/lib/trial_failure.mjs';
import * as trial from '../scripts/lib/trial_failure.mjs';
import {elapsedBudget} from '../backend/elapsedBudget.js';
test('preparation budget block is distinct from model runtime failure and leaks no raw error',()=>{
  const blocked=trialFailure(Error('Measured-speed planning budget does not fit remaining deadline'));
  assert.equal(blocked.phase,'blocked');assert.equal(blocked.reason,'REQUEST_BUDGET_INSUFFICIENT');
  assert.equal(blocked.completed,false);
  const failed=trialFailure(Error('synthetic-sensitive-fixture'),{started:true});
  assert.equal(failed.phase,'failed');assert.equal(failed.reason,'EXPERIMENT_RUNTIME_FAILED');
  assert.doesNotMatch(JSON.stringify(failed),/synthetic-sensitive/);
});
test('checksum blockers retain bounded read telemetry without certifying integrity or exposing input',()=>{
  const result=trialFailure(Error('Checksum preparation deadline'),{preparation:{
    bytesRead:1048576,elapsedMs:2000,path:'synthetic-sensitive-path',prompt:'synthetic-sensitive-prompt'}});
  assert.deepEqual(result.preparation,{bytesRead:1048576,elapsedMs:2000,readBytesPerSecond:524288,
    integrityVerified:false,cacheState:'unknown',elapsedClock:'monotonic_excludes_suspend'});
  assert.doesNotMatch(JSON.stringify(result),/synthetic-sensitive/);
  const invalid=trialFailure(Error('Checksum preparation deadline'),{preparation:{bytesRead:'secret',elapsedMs:NaN}});
  assert.equal(invalid.preparation.bytesRead,null);assert.equal(invalid.preparation.elapsedMs,null);
  assert.equal(invalid.preparation.readBytesPerSecond,null);
  assert.equal(trialFailure(Error('other')).preparation,undefined);
});
test('overflowing derived checksum throughput stays unknown and JSON-safe',()=>{
  const result=trialFailure(Error('Checksum preparation deadline'),{preparation:{
    bytesRead:1048576,elapsedMs:Number.MIN_VALUE}});
  assert.equal(result.preparation.readBytesPerSecond,null);
  assert.equal(JSON.stringify(result).includes('"readBytesPerSecond":null'),true);
});
test('later preparation blockers preserve already verified artifact integrity',()=>{
  const result=trialFailure(Error('Launch recheck rejected'),{preparation:{
    bytesRead:1048576,elapsedMs:2000,integrityVerified:true}});
  assert.equal(result.reason,'LAUNCH_RECHECK_REJECTED');
  assert.equal(result.preparation.integrityVerified,true);
  assert.equal(trialFailure(Error('other'),{preparation:{integrityVerified:'true'}}).preparation.integrityVerified,false);
});
test('unconfirmed scope stop retains capacity but still removes fixture and listeners',async()=>{
  const events=[];
  const result=await trial.finalizeTrial?.({
    settleDiagnostics:async()=>events.push('diagnostics'),
    stopScope:async()=>{events.push('stop');throw Error('synthetic-sensitive-stop');},
    release:()=>events.push('release'),removeFixture:()=>events.push('fixture'),
    removeListeners:()=>events.push('listeners')});
  assert.deepEqual(events,['diagnostics','stop','fixture','listeners']);
  assert.deepEqual(result,{scopeConfirmed:false,errors:['SCOPE_STOP_UNCONFIRMED']});
});
test('diagnostic and fixture failures do not skip remaining owned finalizers',async()=>{
  const events=[];
  const result=await trial.finalizeTrial?.({
    settleDiagnostics:async()=>{throw Error('synthetic diagnostic');},
    stopScope:async()=>events.push('stop'),release:()=>events.push('release'),
    removeFixture:()=>{events.push('fixture');throw Error('synthetic fixture');},
    removeListeners:()=>events.push('listeners')});
  assert.deepEqual(events,['stop','release','fixture','listeners']);
  assert.deepEqual(result,{scopeConfirmed:true,errors:['DIAGNOSTIC_FINALIZATION_FAILED','FIXTURE_CLEANUP_FAILED']});
});
test('checksum deadline includes suspend and rejects unavailable clocks',()=>{
  let mono=100,boot=10000;
  const budget=elapsedBudget(60000,{monotonic:()=>mono,boot:()=>boot,platform:'linux'});
  assert.equal(trial.checksumPreparationRisk?.(budget.status()),null);
  mono+=10;boot+=60001;
  assert.equal(trial.checksumPreparationRisk?.(budget.status()),'Checksum preparation deadline');
  assert.equal(trial.checksumPreparationRisk?.({remainingMs:0,error:'REQUEST_CLOCK_UNAVAILABLE'}),'Checksum clock unavailable');
  assert.equal(trial.checksumPreparationRisk?.({remainingMs:NaN}),'Checksum clock unavailable');
});
test('checksum timing declares its clock basis separately from suspend-inclusive enforcement',()=>{
  const result=trialFailure(Error('Checksum preparation deadline'),{preparation:{bytesRead:1048576,elapsedMs:1000}});
  assert.equal(result.preparation.elapsedClock,'monotonic_excludes_suspend');
});
