import assert from 'node:assert/strict';
import test from 'node:test';
import {estimate,models} from './capacity.mjs';
test('50K input reserves template and output space before calculating native capacity',()=>{
  const p=estimate({model:'smollm3-3b',input:50000,overhead:2048});
  assert.equal(p.requiredContext,52048);
  assert.equal(p.cacheBytes,52048*36*4*128*4);
  assert.equal(p.withinGgufContext,true);
  assert.equal(p.nativeQualified,false);
});
test('a million and Qwen pinned 50K are not represented as supported',()=>{
  assert.equal(estimate({model:'smollm3-3b',input:1000000,overhead:2048}).withinGgufContext,false);
  assert.equal(estimate({model:'qwen3-4b',input:50000,overhead:2048}).withinGgufContext,false);
  assert.equal(models['qwen3-4b'].ggufContext,40960);
});
test('unknown model and malformed token reservations are refused',()=>{
  for(const args of [{model:'unknown',input:100,overhead:1},{model:'smollm3-3b',input:50000,overhead:0},
    {model:'smollm3-3b',input:1.5,overhead:1},{model:'smollm3-3b',input:100,overhead:Infinity}])
    assert.throws(()=>estimate(args));
});
