import test from 'node:test';
import assert from 'node:assert/strict';
import {trialPressureRisk,trialRuntimeSafety} from '../scripts/lib/trial_pressure.mjs';
test('anonymous pressure and OOM halt affected scoped experiments',()=>{
  const sample={swapBytes:0,memory:{anon:970*1024*1024},pressure:{full:{avg10Percent:25}},events:{oom:0,oom_kill:0}};
  assert.equal(trialPressureRisk(sample,1024),'cgroup anonymous-memory pressure');
  assert.equal(trialPressureRisk({...sample,pressure:{full:{avg10Percent:0}}},1024),null);
  assert.equal(trialPressureRisk({...sample,memory:{anon:500*1024*1024}},1024),null);
  assert.equal(trialPressureRisk({events:{oom_kill:1}},1024),'cgroup memory exhaustion');
  assert.equal(trialPressureRisk(null,1024),'cgroup safety observation unavailable');
  assert.equal(trialPressureRisk({...sample,swapBytes:null},1024),'cgroup safety observation unavailable');
  assert.equal(trialPressureRisk({...sample,swapBytes:1},1024),'cgroup swap isolation violation');
  assert.equal(trialPressureRisk({...sample,events:{oom:0}},1024),'cgroup safety observation unavailable');
  assert.equal(trialRuntimeSafety('Finished with result: oom-kill'),'cgroup memory exhaustion');
  assert.equal(trialRuntimeSafety('Finished with result: success'),null);
});
test('crashes and nonzero native exits halt the experiment rather than count as wrong answers',()=>{
  assert.equal(trialRuntimeSafety('status=139/n/a',{code:139}),'runtime crash');
  assert.equal(trialRuntimeSafety('status=134/n/a',{code:134}),'runtime crash');
  assert.equal(trialRuntimeSafety('Failed to initialize samplers',{code:1}),'runtime execution failure');
  assert.equal(trialRuntimeSafety('',{code:null}),'runtime execution failure');
  assert.equal(trialRuntimeSafety('',{code:0}),null,'wrong or capped output with native success is not a crash');
});
