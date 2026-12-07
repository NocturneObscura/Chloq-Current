import assert from 'node:assert/strict';
import { orchestrate } from './backend/executionOrchestrator.js';
import { getModelStatus } from './backend/modelRegistry.js';

const metrics = {
  cpu_usage_percent: 10,
  ram_free_mb: 9000,
  ram_available_mb: 9000,
  ram_total_mb: 10000,
  cpu_temp_celsius: 40
};

const cloudPlan = await orchestrate('Build a comprehensive distributed system and prove its correctness', {
  mockMode: true,
  allow9B: false,
  metrics
});
assert.equal(cloudPlan.laya.mode, 'shadow');
assert.ok(cloudPlan.decomposition.tasks.every(task => task.hub !== 'cloud' || task.selected_model === null));
assert.ok(cloudPlan.execution_plan.groups.every(group => group.max_parallel_local_llm === 1));

const localPlan = await orchestrate('Summarize this paragraph', { mockMode: true, metrics });
if (getModelStatus().tiers['3B'].state === 'ready') {
  assert.ok(localPlan.decomposition.tasks.some(task => task.hub === 'local' && task.selected_model));
} else {
  assert.ok(localPlan.decomposition.tasks.every(task => task.hub !== 'local' || task.selected_model));
}
console.log('Orchestrator metadata contract checks passed.');
