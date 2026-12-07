import test from 'node:test';
import assert from 'node:assert/strict';
import { isGreetingOnly } from '../backend/localUtilities.js';
import { orchestrate } from '../backend/executionOrchestrator.js';
test('greeting utility is narrow and honest about not using an LLM', async () => {
  assert.ok(isGreetingOnly('wasup'));
  assert.ok(isGreetingOnly('wassup'));
  for (const text of ['wassup bro', 'Wassup bro.', 'hey, buddy!', 'hello mate']) assert.ok(isGreetingOnly(text));
  assert.ok(isGreetingOnly(' WASSUP?! '));
  assert.ok(isGreetingOnly('hello!'));
  for (const text of ['hello explain quantum physics', 'wassup bro explain my code', 'what is up with my code', 'summarize this', '']) assert.equal(isGreetingOnly(text), false);
  const plan = await orchestrate('wassup bro', { metrics: { cpu_usage_percent: 100, cpu_temp_celsius: 95, ram_available_mb: 100, ram_total_mb: 8000 }, mockMode: false });
  assert.equal(plan.decomposition.tasks[0].hub, 'local');
  assert.equal(plan.decomposition.tasks[0].selected_model, 'local:greeting-rule');
  assert.match(plan.decomposition.tasks[0].routing_note, /no LLM/);
  const image = await orchestrate('wasup', { mockMode: true, hasImage: true, metrics: { cpu_usage_percent: 20, cpu_temp_celsius: 50, ram_available_mb: 6000, ram_total_mb: 8000 } });
  assert.ok(image.decomposition.tasks.every(t => t.hub === 'cloud'));
});
