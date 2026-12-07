import test from 'node:test';
import assert from 'node:assert/strict';
import {modelMemoryAdmission} from '../backend/modelRegistry.js';
test('cold admission rejects invalid resident estimates without relaxing valid thresholds',()=>{
  for(const estimatedResidentMb of [undefined,null,0,-1000,NaN,Infinity,'2800'])
    assert.equal(modelMemoryAdmission('3B',{estimatedResidentMb},{ram_available_mb:10000}).admitted,false);
  assert.equal(modelMemoryAdmission('3B',null,{ram_available_mb:10000}).admitted,false);
  assert.equal(modelMemoryAdmission('3B',{estimatedResidentMb:2800},{ram_available_mb:3999}).admitted,false);
  assert.equal(modelMemoryAdmission('3B',{estimatedResidentMb:2800},{ram_available_mb:4000}).admitted,true);
});
