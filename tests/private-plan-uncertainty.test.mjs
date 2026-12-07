import test from 'node:test';
import assert from 'node:assert/strict';
import {privatePlan} from '../backend/privateExecution.js';
import {eligibleForMicroTier,preferredTierForTask} from '../backend/modelRegistry.js';
test('private intact plan preserves unknown difficulty rather than inventing20',()=>{
  const prompt='#private fixed synthetic request with unknown capability';
  const result=privatePlan(prompt,undefined,{}),task=result.decomposition.tasks[0];
  assert.equal(task.description,prompt);assert.equal(task.original_complexity,null);
  assert.equal(task.adjusted_complexity,null);assert.equal(task.reasoning_type,'unknown');
  assert.equal(task.capability_status,'unknown');assert.equal(result.metadata.semantic_verdict,'unverified');
  assert.equal(result.metadata.difficulty_status,'unknown');assert.equal(result.confidence,null);
  assert.equal(result.ratio.cloud,0);assert.equal(eligibleForMicroTier(task),false);
  assert.equal(preferredTierForTask(task),'3B','Conservative default tier is not a measured difficulty');
  for(const complexity of [undefined,null,'95',NaN,Infinity,-1,101])
    assert.equal(preferredTierForTask({complexity,reasoning_type:'complex_reasoning'}),'3B');
});
