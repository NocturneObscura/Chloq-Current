import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

test('HTTP execution preserves image capability, fallback status and input guards', async () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'chloq-http-test-'));
  const child = spawn(process.execPath, ['--import', './tests/fixtures/provider-mocks.mjs', 'backend/server.js'], {
    cwd: root, env: { ...process.env, CHLOQ_PORT: '0', CHLOQ_HOST: '127.0.0.1', CHLOQ_KEYSTORE_DIR: temporary, GEMINI_API_KEY: 'test-only', GOOGLE_API_KEY: '', NVIDIA_API_KEY: '' }, stdio: ['ignore', 'pipe', 'pipe']
  });
  let log = '';
  child.stderr.on('data', chunk => { log += chunk; });
  try {
    const endpoint = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Server startup timed out: ${log}`)), 10000);
      child.stdout.on('data', chunk => {
        log += chunk;
        const match = log.match(/http:\/\/localhost:(\d+)/);
        if (match) { clearTimeout(timer); resolve(`http://127.0.0.1:${match[1]}`); }
      });
      child.once('exit', code => { clearTimeout(timer); reject(new Error(`Server exited ${code}: ${log}`)); });
    });
    const post = payload => fetch(`${endpoint}/api/execute-task`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const task = { taskId: 1, description: 'hello', hub: 'cloud', complexity: 20, reasoning_type: 'simple_qa', needs_web: false };
    const keyRequest = (route, payload) => fetch(`${endpoint}/api/keys/${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    assert.equal((await keyRequest('add', { provider: 'gemini', key: 'nvapi-TEST_ONLY' })).status, 400);
    assert.equal((await keyRequest('add', { provider: 'unsupported', key: 'TEST_ONLY' })).status, 400);
    assert.equal((await keyRequest('add', { provider: 'nvidia', key: 'nvapi-TEST_ONLY' })).status, 200);
    const saved = await (await fetch(`${endpoint}/api/keys/list`)).json();
    assert.equal(saved.nvidia.length, 1);
    assert.ok(!JSON.stringify(saved).includes('nvapi-TEST_ONLY'));
    assert.equal((await keyRequest('remove', { provider: 'nvidia', index: 0, expectedRevision:saved.revision })).status, 200);
    assert.equal((await post(null)).status, 400);
    assert.equal((await post({ ...task, description: null })).status, 400);
    assert.equal((await post({ ...task, hub: 'local', selected_model: 'invented-model' })).status, 400);
    assert.equal((await post({ ...task, hub: 'local', selected_model: 'gemma-2-9b-it' })).status, 400);
    assert.equal((await post({ ...task, hub: 'local', selected_model: 'gemma-2-9b-it', allow9B: true, complexity: 80, reasoning_type: 'complex_math' })).status, 400);
    assert.equal((await post({ ...task, hub: 'local', selected_model: 'gemma-2-9b-it', allow9B: true, complexity: 99, reasoning_type: 'extraction' })).status, 400);
    const image = 'data:image/png;base64,dGVzdA==';
    assert.equal((await post({ ...task, hub: 'local', imageData: image })).status, 400);
    let result = await (await post({ ...task, imageData: image })).json();
    assert.equal(result.execution_status, 'completed');
    assert.equal(result.output, 'IMAGE_OK');
    assert.equal(result.verification_verdict,'unverified');
    assert.equal(result.executed_hub, 'cloud');
    const rateLimited=await (await post({...task,description:'PROVIDER_LOG_SENTINEL',imageData:image})).json();
    assert.equal(rateLimited.execution_status,'unavailable');
    assert.ok(!log.includes('PROVIDER_ERROR_SECRET_SENTINEL'),'provider error bodies must not enter server logs');
    for(const description of ['CAPPED_CLOUD','UNKNOWN_CLOUD']){
      const incomplete=await (await post({...task,description,imageData:image})).json();
      assert.equal(incomplete.execution_status,'unavailable');
      assert.equal(incomplete.model_used,'none');assert.equal(incomplete.executed_hub,null);
      assert.ok(!incomplete.output.includes('IMAGE_OK'));
    }
    result = await (await post({ ...task, description: 'PROVIDER_OUTAGE', imageData: image })).json();
    assert.equal(result.execution_status, 'unavailable');
    assert.equal(result.model_used, 'none');
    result = await (await post({ ...task, description: 'PROVIDER_OUTAGE' })).json();
    assert.equal(result.execution_status, 'completed');
    assert.equal(result.output, 'LOCAL_FALLBACK_OK');
    assert.equal(result.verification_verdict,'unverified');
    assert.equal(result.executed_hub, 'local');
    result = await (await post({ ...task, description:'PROVIDER_OUTAGE LOCAL_CAPPED' })).json();
    assert.notEqual(result.execution_status,'completed');
    assert.notEqual(result.output,'LOCAL_FALLBACK_OK');
    result = await (await post({ ...task, description: 'EMPTY_PROVIDER' })).json();
    assert.equal(result.execution_status, 'completed');
    assert.equal(result.output, 'LOCAL_FALLBACK_OK');
    const foreign = await fetch(`${endpoint}/api/models`, { headers: { Origin: 'https://untrusted.example' } });
    assert.equal(foreign.status, 403);
    for (const headers of [
      { Host: 'evil.example' },
      { Host: 'localhost:1' },
      { Origin: 'null' },
      { 'Sec-Fetch-Site': 'cross-site' }
    ]) {
      const status = await new Promise((resolve, reject) => {
        // fetch can replace Host; use the raw HTTP client for spoofed authorities.
        const request = http.get(`${endpoint}/api/models`, { headers }, response => {
          response.resume();
          resolve(response.statusCode);
        });
        request.on('error', reject);
      });
      assert.equal(status, 403, JSON.stringify(headers));
    }
    const allowed = await fetch(`${endpoint}/api/models`, { headers: { Origin: endpoint } });
    assert.equal(allowed.status, 200);
    const inventory = await allowed.json();
    assert.deepEqual(inventory.capabilities.rows.map(row => row.tier), ['1B','3B','4B','7B','8B','9B']);
    assert.ok(inventory.capabilities.rows.every(row => row.measuredSkills === null));
    assert.equal(inventory.capabilities.reservedMb, inventory.capacity.reservedRamMb);
    assert.equal(inventory.capabilities.scope, 'advisory_snapshot');
  } finally {
    child.kill('SIGTERM');
    await new Promise(resolve => { if (child.exitCode != null) resolve(); else child.once('exit', resolve); });
    fs.rmSync(temporary, { recursive: true, force: true });
  }
});
