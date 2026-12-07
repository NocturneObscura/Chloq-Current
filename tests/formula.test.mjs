import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateVector, calculateHardwareCapacity } from '../backend/hardwareVector.js';
import { applyHeadroomReserve } from '../backend/headroomReserve.js';
import { routeTask } from '../backend/routingAlgorithm.js';
import { orchestrate } from '../backend/executionOrchestrator.js';
const metrics = { cpu_usage_percent: 20, cpu_temp_celsius: 45, ram_available_mb: 6000, ram_total_mb: 8000 };
test('hardware capacity is independent of task complexity and power policy', () => {
  const simple = calculateVector(metrics, 5), hard = calculateVector(metrics, 99);
  assert.deepEqual(simple.hardware_capacity, hard.hardware_capacity);
  assert.deepEqual(simple.ratio, hard.ratio);
  assert.notEqual(simple.vector.c3, hard.vector.c3);
  assert.equal(simple.hardware_capacity.is_calibrated, false);
  assert.equal(routeTask({ complexity: 5 }, simple.ratio.local), 'local');
  assert.equal(routeTask({ complexity: 99 }, hard.ratio.local), 'cloud');
});
test('capacity is bounded, monotone and bottleneck-sensitive', () => {
  const initial = calculateHardwareCapacity(metrics).score;
  for (const degraded of [{ cpu_usage_percent: 80 }, { cpu_temp_celsius: 85 }, { ram_available_mb: 1000 }]) {
    assert.ok(calculateHardwareCapacity({ ...metrics, ...degraded }).score < initial);
  }
  for (const depleted of [{ cpu_usage_percent: 100 }, { cpu_temp_celsius: 90 }, { ram_available_mb: 0 }]) {
    assert.equal(calculateHardwareCapacity({ ...metrics, ...depleted }).score, 0);
  }
  for (const invalid of [{ cpu_usage_percent: NaN }, { cpu_temp_celsius: null }, { ram_total_mb: 0 }, { ram_available_mb: Infinity }, { ram_available_mb: 9000 }]) {
    assert.equal(calculateHardwareCapacity({ ...metrics, ...invalid }).score, 0);
  }
  assert.equal(calculateHardwareCapacity({ cpu_usage_percent: 0, cpu_temp_celsius: 40, ram_available_mb: 8000, ram_total_mb: 8000 }).score, 1000);
});
test('reserve caps use available RAM and reject contradictory readings', () => {
  assert.equal(applyHeadroomReserve(.8, { ...metrics, ram_free_mb: 0 }).safe_ratio, .7);
  assert.equal(applyHeadroomReserve(.8, { ...metrics, ram_available_mb: 9000 }).safe_ratio, 0);
  assert.equal(applyHeadroomReserve(NaN, metrics).safe_ratio, 0);
});
test('synthesis cannot bypass zero hardware capacity', async () => {
  const plan = await orchestrate('Extract data, analyze it and format a report', { mockMode: true, metrics: { ...metrics, cpu_usage_percent: 100 } });
  assert.equal(plan.hardware_capacity.score, 0);
  assert.ok(plan.decomposition.tasks.every(task => task.hub === 'cloud'));
});
