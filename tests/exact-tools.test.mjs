import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePowerTask, exactPowerSum, executePowerTool } from '../backend/exactTools.js';
import { orchestrate } from '../backend/executionOrchestrator.js';
test('bounded decimal exponent tool is exact and rejects unsafe grammar', () => {
  assert.equal(exactPowerSum('2', '3', 3), '35');
  assert.equal(exactPowerSum('1.2', '0.3', 2), '1.53');
  assert.equal(exactPowerSum('0', '0', 2), '0');
  assert.equal(parsePowerTask('x=2 y=3 x^999999+y^999999=z'), null);
  assert.throws(() => exactPowerSum('process.exit()', '3', 2));
  for(const prompt of ['x=2 y=3 x^2+y^2=z and explain seasons','Round upward: x=1.2 y=0.3 x^2+y^2=z',
    'x=2 y=3 x^2+y^2=z; x=5']) assert.equal(parsePowerTask(prompt),null);
});
test('market equation remains intact and missing quotes never become zero', async () => {
  const prompt = 'Search latest stock prices x=spacexai and y=nvidia in x^2025+y^2025=z, find z';
  const plan = await orchestrate(prompt, { metrics: { cpu_usage_percent: 100, cpu_temp_celsius: 95, ram_available_mb: 100, ram_total_mb: 8000 } });
  assert.equal(plan.decomposition.tasks.length, 1);
  assert.equal(plan.decomposition.tasks[0].selected_model, 'local:exact-power-tool');
  const result = await executePowerTool(prompt, 1, async () => []);
  assert.equal(result.executed_hub, 'local');
  assert.equal(result.calculation_completed, false);
  assert.match(result.output, /No value was invented/);
});
