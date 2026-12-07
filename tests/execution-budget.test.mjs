import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveExecutionBudget } from '../backend/executionBudget.js';
test('deadline estimates include capped output, prompt evaluation, load and margin', () => {
  const budget = deriveExecutionBudget({promptTokens:100,maxTokens:200,promptTokensPerSecond:100,generationTokensPerSecond:20,loadMs:2000,marginMs:3000});
  assert.equal(budget.timeoutMs,16000);
  const clipped=deriveExecutionBudget({promptTokens:100,maxTokens:200,promptTokensPerSecond:100,generationTokensPerSecond:20,remainingMs:5000});
  assert.equal(clipped.timeoutMs,5000); assert.equal(clipped.estimateFits,false);
  assert.equal(deriveExecutionBudget({promptTokens:100,maxTokens:32}).timeoutMs,120000);
  for(const maxTokens of [undefined,Infinity,0,4097])assert.equal(deriveExecutionBudget({promptTokens:100,maxTokens}).admitted,false);
});
test('execution estimates reject numeric overflow and zero-length deadlines', () => {
  const base={promptTokens:100,maxTokens:32,promptTokensPerSecond:100,generationTokensPerSecond:20};
  assert.equal(deriveExecutionBudget({...base,generationTokensPerSecond:Number.MIN_VALUE}).reason,'INVALID_EXECUTION_ESTIMATE');
  assert.equal(deriveExecutionBudget({...base,loadMs:Number.MAX_VALUE}).reason,'INVALID_EXECUTION_ESTIMATE');
  assert.equal(deriveExecutionBudget({...base,promptTokens:0,generationTokensPerSecond:Number.MAX_VALUE,marginMs:0}).timeoutMs,1);
  assert.equal(deriveExecutionBudget({...base,remainingMs:0.5}).reason,'REQUEST_BUDGET_EXHAUSTED');
});
