import test from 'node:test';
import assert from 'node:assert/strict';
import { runtimeTimings } from '../backend/runtimeTimings.js';
test('runtime timing metadata contains only valid numeric allowlisted counters',()=>{
  const result=runtimeTimings({timings:{prompt_n:10,prompt_ms:20,predicted_n:0,
    predicted_per_second:Infinity,prompt_per_second:'SECRET',prompt:'SECRET'}});
  assert.equal(result.status,'runtime_reported');
  assert.equal(result.prompt_n,10);assert.equal(result.predicted_n,0);
  assert.equal(result.predicted_per_second,null);
  assert.ok(!JSON.stringify(result).includes('SECRET'));
  assert.equal(runtimeTimings({}).status,'unavailable');
});
