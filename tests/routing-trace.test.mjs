import test from 'node:test';
import assert from 'node:assert/strict';
import { explainRouting } from '../backend/routingTrace.js';
test('trace distinguishes RAM rejection from capability and does not invent context fit', () => {
  const trace = explainRouting({ hub: 'cloud', complexity: 20, reasoning_type: 'simple_qa' },
    { ram_available_mb: 1000, ram_total_mb: 8000, cpu_temp_celsius: 45 });
  assert.equal(trace.capability_policy_pass, true);
  assert.ok(trace.candidates.every(c => !c.memory_pass));
  assert.equal(trace.context_fit, 'not_yet_measured');
  assert.equal(trace.difficulty_is_calibrated, false);
});
