import test from 'node:test';
import assert from 'node:assert/strict';
import { measuredBudget } from '../backend/measuredBudget.js';
const measured={promptTokens:67,maxTokens:128,contextTokens:1024,promptTokensPerSecond:76,
  generationTokensPerSecond:19,startupMs:4000,marginMs:2000};
test('bounded planning includes prompt processing, capped generation, startup and margin',()=>{
  const r=measuredBudget(measured);
  assert.equal(r.admitted,true);assert.equal(r.estimatedMs,13619);assert.equal(r.verificationVerdict,'unverified');
});
test('exact context and deadline boundaries admit only bounded estimates',()=>{
  const exact={promptTokens:1,maxTokens:1,contextTokens:2,promptTokensPerSecond:1,
    generationTokensPerSecond:1,startupMs:0,marginMs:0,requestBudgetMs:2000};
  assert.equal(measuredBudget(exact).estimatedMs,2000);
  assert.equal(measuredBudget({...exact,requestBudgetMs:1999}).reason,'request_budget_exceeded');
  assert.equal(measuredBudget({...exact,contextTokens:1}).reason,'context_capacity_exceeded');
});
test('nonfinite calibration, invalid counts and negative margins fail closed',()=>{
  for(const value of [NaN,Infinity,-1,0]) {
    assert.equal(measuredBudget({...measured,promptTokensPerSecond:value}).admitted,false);
    assert.equal(measuredBudget({...measured,generationTokensPerSecond:value}).admitted,false);
  }
  for(const value of [NaN,Infinity,-1,0,1.5,Number.MAX_SAFE_INTEGER+1])
    assert.equal(measuredBudget({...measured,maxTokens:value}).reason,'invalid_token_counts');
  for(const value of [NaN,Infinity,-1])
    assert.equal(measuredBudget({...measured,marginMs:value}).reason,'invalid_time_budget');
  assert.equal(measuredBudget({...measured,maxTokens:4097}).reason,'invalid_token_counts');
  assert.equal(measuredBudget({...measured,generationTokensPerSecond:Number.MIN_VALUE}).reason,'request_budget_exceeded');
});
test('unknown speed, context overflow and excessive deadline fail closed',()=>{
  assert.equal(measuredBudget({...measured,generationTokensPerSecond:null}).reason,'measured_speed_unavailable');
  assert.equal(measuredBudget({...measured,promptTokens:1000}).reason,'context_capacity_exceeded');
  assert.equal(measuredBudget({...measured,requestBudgetMs:180001}).reason,'invalid_time_budget');
  assert.equal(measuredBudget({...measured,generationTokensPerSecond:0.01}).reason,'request_budget_exceeded');
});
