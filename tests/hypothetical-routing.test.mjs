import test from 'node:test';
import assert from 'node:assert/strict';
import { decomposeTask } from '../backend/taskDecomposer.js';
import { taskNeedsWebSearch } from '../backend/webSearch.js';

test('fictional capability and now-second-part are not current-fact requests', async () => {
  const prompt='if i have a ball which is 60000000000000000000 kilos, what imaginary being will be able to lift it, now 2nd part, take that character and put him in lava, how much time will it take to heat his body to 1000 C';
  const result=await decomposeTask(prompt, {}, true);
  for(const task of result.tasks){
    assert.notEqual(task.reasoning_type,'prediction');
    assert.equal(task.needs_web,false);
    assert.equal(taskNeedsWebSearch(task),false);
  }
});

test('explicit current facts and forecasts still require evidence', () => {
  for(const description of ['What is the stock price right now?','What is the latest weather forecast?'])
    assert.equal(taskNeedsWebSearch({description,reasoning_type:'general'}),true);
  assert.equal(taskNeedsWebSearch({description:'A forecast',reasoning_type:'prediction'}),true);
});
