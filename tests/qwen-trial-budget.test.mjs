import test from 'node:test';
import assert from 'node:assert/strict';
import {qwenThinkingBudget} from '../scripts/lib/qwen_trial_settings.mjs';
test('extended public diagnostic stays context-bounded and inside whole request ceiling',()=>{
  const budget=qwenThinkingBudget(174000,{extended:true});
  assert.equal(budget.maxTokens,512);assert.equal(budget.estimateFits,true);
  assert.ok(budget.estimatedMs<=174000);
  assert.equal(qwenThinkingBudget(130000,{extended:true}).estimateFits,false);
});
test('thinking planner uses measured derated speeds and caps inside remaining whole budget',()=>{
  const budget=qwenThinkingBudget(174000);
  assert.equal(budget.maxTokens,384);assert.equal(budget.estimateFits,true);
  assert.ok(budget.timeoutMs<174000);
  assert.equal(qwenThinkingBudget(120000).estimateFits,false);
  assert.equal(qwenThinkingBudget(0).admitted,false);
});
