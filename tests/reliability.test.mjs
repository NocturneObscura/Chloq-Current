import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { LocalScheduler } from '../backend/localScheduler.js';
import { hardwareAdmission } from '../backend/admission.js';
import { routeTask } from '../backend/routingAlgorithm.js';
import { modelMemoryAdmission, getModelStatus, selectAvailableModel } from '../backend/modelRegistry.js';
import { validateDecomposition } from '../backend/decompositionValidator.js';
import { searchWeb, formatSearchContext } from '../backend/webSearch.js';
import { orchestrate } from '../backend/executionOrchestrator.js';

test('queue serializes callers, recovers after errors and never idles during active work', async () => {
  let active = 0, peak = 0, idle = 0;
  const queue = new LocalScheduler({ idleMs: 10, onIdle: async () => { assert.equal(active, 0); idle++; } });
  const work = fail => queue.run(async () => {
    peak = Math.max(peak, ++active);
    await delay(25);
    assert.equal(idle, 0);
    active--;
    if (fail) throw new Error('inference failed');
    return 'ok';
  });
  const results = await Promise.allSettled([work(false), work(true), work(false)]);
  assert.equal(peak, 1);
  assert.deepEqual(results.map(result => result.status), ['fulfilled', 'rejected', 'fulfilled']);
  await delay(20);
  assert.equal(idle, 1);
  await delay(20);
  assert.equal(idle, 1, 'cleanup must not reschedule itself indefinitely');
});

test('new work cancels pending idle cleanup', async () => {
  let idle = 0;
  const queue = new LocalScheduler({ idleMs: 15, onIdle: async () => { idle++; } });
  await queue.run(async () => {});
  await delay(5);
  await queue.run(async () => { await delay(30); assert.equal(idle, 0); });
  await delay(25);
  assert.equal(idle, 1);
});

test('queue rejects excess work instead of growing without a bound', async () => {
  const queue = new LocalScheduler({ maxPending: 1 });
  let release;
  const first = queue.run(() => new Promise(resolve => { release = resolve; }));
  await Promise.resolve();
  await assert.rejects(queue.run(async () => {}), /queue is full/);
  release();
  await first;
});

test('hard routing, thermal and RAM boundaries cannot be averaged or smoothed away', () => {
  const task = { complexity: 20, reasoning_type: 'summarization' };
  assert.equal(routeTask(task, 0.19), 'local');
  assert.equal(routeTask(task, 0.05), 'cloud');
  assert.equal(hardwareAdmission({ cpu_temp_celsius: 110, ram_available_mb: 12000 }).admitted, false);
  assert.equal(hardwareAdmission({ cpu_temp_celsius: null, ram_available_mb: 12000 }).admitted, false);
  assert.equal(modelMemoryAdmission('3B', { estimatedResidentMb: 2800 }, { ram_available_mb: 2800, swap_free_mb: 6000 }).admitted, false);
  assert.equal(routeTask({ complexity: 95, reasoning_type: 'complex_reasoning' }, 0.5, false, { allow9B: true }), 'local');
  assert.equal(routeTask({ complexity: 95, reasoning_type: 'complex_reasoning' }, 0.5), 'cloud');
});

test('validation rejects nonnumeric scores and malformed task dependencies', async () => {
  for (const complexity of [NaN, null, 'invalid', Infinity, -1, 101]) {
    assert.equal((await validateDecomposition({ tasks: [{ id: 1, description: 'x', complexity, depends_on: [] }] }, 'x', true)).valid, false);
  }
  assert.equal((await validateDecomposition({ tasks: [{ id: 1, description: 'x', complexity: 20, depends_on: 'bad' }] }, 'x', true)).valid, false);
});

test('web search retries instant answers after HTML network failure', async () => {
  const original = globalThis.fetch;
  const calls = [];
  try {
    globalThis.fetch = async (url, options) => {
      assert.equal(options.redirect, 'error');
      calls.push(url);
      if (String(url).includes('html.duckduckgo')) throw new Error('HTML unavailable');
      return new Response(JSON.stringify({ AbstractText: 'Verified test snippet', AbstractURL: 'https://example.com', Heading: 'Test' }));
    };
    assert.equal((await searchWeb('test')).length, 1);
    assert.equal(calls.length, 2);
    assert.match(formatSearchContext([], 'latest price'), /could not be verified/);
  } finally { globalThis.fetch = original; }
});

test('9B opt-in survives orchestration, while hot hardware always routes cloud', async () => {
  const metrics = { cpu_usage_percent: 0, cpu_temp_celsius: 45, ram_available_mb: 12000, ram_free_mb: 12000, ram_total_mb: 16000 };
  if (getModelStatus().tiers['9B'].state === 'ready') {
    assert.equal(selectAvailableModel({ complexity: 95, reasoning_type: 'complex_reasoning' }, metrics, { allow9B: true }).selectedTier, '9B');
  }
  const plan = await orchestrate('Solve complex reasoning', { mockMode: true, metrics, simulatedComplexity: 95, allow9B: true });
  // The simulation type is generic; validate the production routing policy separately above.
  assert.ok(plan.decomposition.tasks.every(task => task.allow9B === true));
  const hot = await orchestrate('Summarize a paragraph', { mockMode: true, metrics: { ...metrics, cpu_temp_celsius: 110 } });
  assert.ok(hot.decomposition.tasks.every(task => task.hub === 'cloud'));
  assert.deepEqual(Object.keys(getModelStatus().tiers), ['1B', '3B', '4B', '7B', '8B', '9B']);
});
