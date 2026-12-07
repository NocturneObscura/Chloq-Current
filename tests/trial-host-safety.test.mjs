import test from 'node:test';
import assert from 'node:assert/strict';
import {trialHostRisk} from '../scripts/lib/trial_host_safety.mjs';
const safe={availableMiB:2200,temperatureC:50,profile:'quiet'};
test('host risk distinguishes physical margin, temperature, profile and deadline',()=>{
  assert.equal(trialHostRisk(safe),null);
  assert.equal(trialHostRisk({...safe,availableMiB:1156}),null);
  assert.equal(trialHostRisk({...safe,availableMiB:1136.84765625}),'physical headroom margin');
  assert.equal(trialHostRisk({...safe,temperatureC:85}),'thermal limit');
  assert.equal(trialHostRisk({...safe,profile:'performance'}),'quiet profile required');
  assert.equal(trialHostRisk(safe,{elapsedMs:178000}),'whole-request deadline');
  assert.equal(trialHostRisk(safe,{elapsedMs:177999}),null);
});
test('unknown or malformed telemetry fails closed without retaining raw error data',()=>{
  for(const observation of [null,{}, {...safe,availableMiB:NaN}, {...safe,temperatureC:undefined}])
    assert.equal(trialHostRisk(observation),'host observation unavailable');
  assert.equal(trialHostRisk(safe,{elapsedMs:NaN}),'whole-request deadline');
  assert.equal(trialHostRisk(safe,{elapsedMs:-1}),'whole-request deadline');
  for(const marginMiB of [NaN,-1,0,255])
    assert.equal(trialHostRisk(safe,{marginMiB}),'host safety configuration invalid');
});
