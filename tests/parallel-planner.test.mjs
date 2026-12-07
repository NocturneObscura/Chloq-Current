import test from 'node:test';
import assert from 'node:assert/strict';
import { planExecution } from '../backend/parallelPlanner.js';

test('parallel planner separates independent lanes and orders dependency handoffs', () => {
  const tasks = [
    { id: 1, hub: 'local' }, { id: 2, hub: 'cloud' }, { id: 3, hub: 'cloud' },
    { id: 4, hub: 'local', depends_on: [1, 2, 3] },
    { id: 5, hub: 'cloud', depends_on: [4] }
  ];
  const before = JSON.stringify(tasks);
  const plan = planExecution(tasks);
  assert.deepEqual(plan.execution_groups.map(g => g.tasks.map(t => t.id)), [[1, 2, 3], [4], [5]]);
  assert.deepEqual(plan.execution_groups[0].execution_lanes, { cloud_parallel: [2, 3], local_serial: [1] });
  assert.equal(plan.execution_groups[0].max_parallel_local_llm, 1);
  assert.equal(plan.execution_groups[0].max_parallel_cloud, 2);
  assert.equal(JSON.stringify(tasks), before);
});

test('planner rejects malformed identities, unknown dependencies and cycles', () => {
  for (const tasks of [
    [{ id: 1, hub: 'local' }, { id: 1, hub: 'cloud' }],
    [{ id: 1, hub: 'other' }],
    [{ id: 1, hub: 'local', depends_on: [2] }],
    [{ id: 1, hub: 'local', depends_on: [1] }],
    [{ id: 1, hub: 'local', depends_on: [2] }, { id: 2, hub: 'cloud', depends_on: [1] }]
  ]) assert.throws(() => planExecution(tasks));
  assert.equal(planExecution([]).total_groups, 0);
});
