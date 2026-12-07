import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

test('private HTTP requests never use cloud, search, credentials or outcome logging', async () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'chloq-private-test-'));
  // A broken credential store must not block local execution.
  fs.writeFileSync(path.join(directory, 'keys.enc'), JSON.stringify({ version: 2, salt: '00', iv: '00', tag: '00', data: '00' }));
  const child = spawn(process.execPath, ['--import', './tests/fixtures/provider-mocks.mjs', 'backend/server.js'], {
    cwd: root, env: { ...process.env, CHLOQ_PORT: '0', CHLOQ_HOST: '127.0.0.1', CHLOQ_KEYSTORE_DIR: directory,
      GEMINI_API_KEY: 'test-cloud-available', NVIDIA_API_KEY: 'test-cloud-available', CHLOQ_PRIVATE_FIXTURE: '1', CHLOQ_ARCHITECTURE_V2: '1' }, stdio: ['ignore', 'pipe', 'pipe']
  });
  let log = '';
  child.stderr.on('data', chunk => { log += chunk; });
  try {
    const endpoint = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Private test startup timeout')), 10000);
      child.stdout.on('data', chunk => { log += chunk; const m = log.match(/http:\/\/localhost:(\d+)/); if (m) { clearTimeout(timer); resolve(`http://127.0.0.1:${m[1]}`); } });
      child.once('exit', code => { clearTimeout(timer); reject(new Error(`Server exited ${code}`)); });
    });
    const post = (route, payload) => fetch(`${endpoint}/api/${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const standalone = await (await post('execute-task', {taskId:99, description:'Convert 250 cm to m', hub:'local', privateMode:true,
      conversationHistory:[]})).json();
    assert.equal(standalone.model_used,'local:structured-tool');
    assert.equal(standalone.execution_status,'completed');
    assert.match(standalone.output,/^2\.5 m/);
    const refusedImagePlan=await post('orchestrate',{prompt:'#private PRIVATE_SENTINEL latest news',hasImage:true});
    assert.equal(refusedImagePlan.status,400);
    assert.equal((await refusedImagePlan.json()).error,'PRIVATE_IMAGE_UNSUPPORTED');
    let plan = await (await post('orchestrate', { prompt: '#private PRIVATE_SENTINEL latest news', hasImage: false })).json();
    assert.equal(plan.metadata.private_mode, true);
    assert.ok(plan.decomposition.tasks.every(t => t.hub === 'local' && !t.needs_web));
    const token = plan.metadata.privacy_token;
    assert.equal(typeof token, 'string');
    const task = { taskId: 1, description: 'PRIVATE_SENTINEL', complexity: 100, hub: 'cloud', privateMode: false, privacyToken: token };
    let result = await (await post('execute-task', task)).json();
    assert.equal(result.executed_hub, 'local');
    assert.equal(result.execution_status, 'completed');
    assert.equal(result.verification_verdict,'unverified');
    result = await (await post('execute-task', { ...task, description:'PRIVATE_SENTINEL LOCAL_CAPPED' })).json();
    assert.equal(result.execution_status,'unavailable');
    assert.equal(result.model_used,'none');
    assert.notEqual(result.output,'LOCAL_FALLBACK_OK');
    result = await (await post('execute-task', { ...task, description: 'PRIVATE_SENTINEL LOCAL_OUTAGE' })).json();
    assert.equal(result.execution_status, 'unavailable');
    assert.equal(result.model_used, 'none');
    for (const extra of [{ needs_web: true }]) {
      result = await (await post('execute-task', { ...task, ...extra })).json();
      assert.equal(result.execution_status, 'unavailable');
      assert.equal(result.web_augmented, false);
    }
    const privateImage=await post('execute-task',{...task,imageData:'data:image/png;base64,dGVzdA=='});
    assert.equal(privateImage.status,400);
    assert.equal((await privateImage.json()).error,'PRIVATE_IMAGE_UNSUPPORTED');
    result = await (await post('execute-task', { taskId: 2, description: '#private PRIVATE_SENTINEL', hub: 'cloud' })).json();
    assert.equal(result.executed_hub, 'local');
    result = await (await post('execute-task', { taskId: 3, description: 'ordinary derived task', hub: 'cloud', conversationHistory: [{ role: 'user', content: '#private PRIVATE_SENTINEL' }] })).json();
    assert.equal(result.executed_hub, 'local');
    const unknown = await post('execute-task', { ...task, privacyToken: 'unknown' });
    assert.equal(unknown.status, 403);
    const audit = fs.readFileSync(path.join(directory, 'request-audit.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
    assert.ok(audit.length > 0);
    assert.ok(audit.every(row => row.url.startsWith('http://127.0.0.1:8080/')));
    assert.ok(!log.includes('PRIVATE_SENTINEL'));
    const normalLocal = await post('execute-task', {
      taskId: 4, description: 'Reply OK', hub: 'local', complexity: 10,
      reasoning_type: 'extraction', needs_web:false, selected_model: 'smollm3-3b'
    });
    assert.equal(normalLocal.status, 200);
    const normalResult = await normalLocal.json();
    assert.equal(normalResult.execution_status, 'completed');
    assert.equal(normalResult.executed_hub, 'local');
    const brokenCloud = await post('execute-task', {
      taskId: 5, description: 'Reply OK', hub: 'cloud'
    });
    assert.equal(brokenCloud.status, 503);
    assert.match((await brokenCloud.json()).error,/Credential store is unreadable/);
    const greeting = await (await post('execute-task', { taskId: 6, description: 'wasup', hub: 'local', selected_model: 'local:greeting-rule' })).json();
    assert.equal(greeting.executed_hub, 'local');
    assert.equal(greeting.llm_inference, false);
    assert.equal(greeting.model_used, 'local:greeting-rule');
    const staleGreeting = await (await post('execute-task', { taskId: 7, description: 'wassup', hub: 'cloud' })).json();
    assert.equal(staleGreeting.executed_hub, 'local', 'stale cloud plan must not send a greeting externally');
    assert.equal(staleGreeting.llm_inference, false);
    assert.equal(fs.existsSync(path.join(directory, 'master.key')), false);
    assert.equal(JSON.parse(fs.readFileSync(path.join(directory, 'keys.enc'), 'utf8')).version, 2);
  } finally {
    child.kill('SIGTERM');
    await new Promise(resolve => child.exitCode != null ? resolve() : child.once('exit', resolve));
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
