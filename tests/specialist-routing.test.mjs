import test from 'node:test';
import assert from 'node:assert/strict';
import { routeEligibleSpecialist } from '../backend/routingAlgorithm.js';
test('eligible specialist is independent of low heuristic score, not safety or capability gates', () => {
  const task = { complexity: 20, reasoning_type: 'simple_qa' };
  const options = { model: { id: 'candidate' }, metrics: { ram_available_mb: 3000, ram_total_mb: 8000 }, capacityScore: 1 };
  assert.equal(routeEligibleSpecialist(task, options), 'local');
  for (const override of [{ model: null }, { capacityScore: 0 }, { capacityScore: NaN },
    { hasImage: true }, { minFreeRamPercent: 40 }, { metrics: { ram_available_mb: 9000, ram_total_mb: 8000 } }]) {
    assert.equal(routeEligibleSpecialist(task, { ...options, ...override }), 'cloud');
  }
  for (const override of [{ hub_hint: 'cloud' }, { complexity: 90 }, { reasoning_type: 'complex_math' }]) {
    assert.equal(routeEligibleSpecialist({ ...task, ...override }, options), 'cloud');
  }
});
