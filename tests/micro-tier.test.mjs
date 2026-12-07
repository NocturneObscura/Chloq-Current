import test from 'node:test';
import assert from 'node:assert/strict';
import { preferredTierForTask, getModelStatus, modelMemoryAdmission } from '../backend/modelRegistry.js';
import { tierForModel } from '../backend/localRuntime.js';
test('micro specialist is restricted and never substitutes swap for RAM', () => {
  const task = { complexity: 20, reasoning_type: 'simple_qa', description: 'Define a noun' };
  assert.equal(preferredTierForTask(task), '1B');
  assert.notEqual(preferredTierForTask({ ...task, reasoning_type: 'text_cleanup', description: 'Correct spelling: recieve' }), '1B');
  assert.ok(!getModelStatus().tiers['1B'].roles.includes('text_cleanup'));
  for (const override of [{ needs_web: true }, { depends_on: [1] }, { description: 'x'.repeat(1001) }, { reasoning_type: 'coding' }]) {
    assert.notEqual(preferredTierForTask({ ...task, ...override }), '1B');
  }
  assert.equal(tierForModel('llama-3.2-1b-instruct'), '1B');
  const model = getModelStatus().tiers['1B'];
  assert.equal(model.qualityStatus, 'experimental_unbenchmarked');
  assert.equal(modelMemoryAdmission('1B', model, { ram_available_mb: 1500, swap_free_mb: 9000 }).admitted, false);
  assert.equal(modelMemoryAdmission('1B', model, { ram_available_mb: 2500 }).admitted, true);
});
