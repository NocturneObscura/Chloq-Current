import test from 'node:test';
import assert from 'node:assert/strict';
import {modelAvailability} from '../backend/modelAvailability.js';

const model={state:'ready',estimatedResidentMb:2800,estimatedTaskMb:600};
const metrics=available=>({ram_available_mb:available,cpu_temp_celsius:50,swap_free_mb:10000});
const view=(available,options={},entry=model)=>modelAvailability('3B',entry,metrics(available),options);

test('cold availability includes the same owner allowance as native startup',()=>{
  assert.equal(view(4000).runnableNow,false);
  assert.equal(view(4063).runnableNow,false);
  assert.equal(view(4064).runnableNow,true);
  assert.equal(view(4064).requiredAvailableMb,4064);
});

test('cold availability charges current reservations alongside the new owner',()=>{
  assert.equal(view(4263,{reservedRamMb:200}).runnableNow,false);
  assert.equal(view(4264,{reservedRamMb:200}).runnableNow,true);
  assert.equal(view(4264,{reservedRamMb:200}).requiredAvailableMb,4264);
});

test('resident reuse adds no second cold owner allowance',()=>{
  const resident={residentTier:'3B',reservedRamMb:64};
  assert.equal(view(1563,resident).runnableNow,false);
  assert.equal(view(1564,resident).runnableNow,true);
  assert.equal(view(1564,resident).requiredAvailableMb,1564);
});

test('an unavailable cold estimate cannot turn into an owner-only requirement',()=>{
  const result=view(5000,{}, {...model,estimatedResidentMb:null});
  assert.equal(result.runnableNow,false);
  assert.equal(result.requiredAvailableMb,null);
  assert.match(result.reason,/estimate unavailable/);
});
