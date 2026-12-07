import test from 'node:test';
import assert from 'node:assert/strict';
import { runLocalSmoke } from '../scripts/local_smoke.mjs';
test('local smoke refuses remote endpoints and does not force unsafe admission', async () => {
  await assert.rejects(runLocalSmoke({ endpoint: 'https://example.com' }), /127.0.0.1/);
  let calls = 0;
  const rows = await runLocalSmoke({ execute: true, fetchImpl: async url => {
    assert.equal(new URL(url).pathname, '/api/models'); calls++;
    return { ok: true, json: async () => ({ tiers: { '3B': { id: 'test', admission: { runnableNow: false } } } }) };
  } });
  assert.equal(calls, 1);
  assert.equal(rows.length, 1);
});
test('local smoke uses fixed prompts, private boundary and explicit measured metadata', async () => {
  let executions = 0;
  const rows = await runLocalSmoke({ execute: true, fetchImpl: async (url, options) => {
    const route = new URL(url).pathname;
    assert.equal(new URL(url).hostname, '127.0.0.1');
    assert.equal(options.redirect, 'error');
    let result = {};
    if (route === '/api/models') result = { tiers: { '3B': { id: 'test', admission: { runnableNow: true } } } };
    if (route === '/api/execute-task') {
      const payload = JSON.parse(options.body);
      assert.equal(payload.privateMode, true);
      assert.equal(payload.hub, 'local');
      assert.equal(payload.apiKey, undefined);
      executions++;
      result = { executed_hub: 'local', execution_status: 'completed', model_used: 'test', output: '29' };
    }
    return { ok: true, json: async () => result };
  } });
  assert.equal(executions, 6);
  assert.equal(rows.length, 7);
  assert.ok(rows[1].measurement_scope.includes('not peak RAM'));
});
