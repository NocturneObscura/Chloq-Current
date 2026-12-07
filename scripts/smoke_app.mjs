import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtemp, rm} from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const scratch = await mkdtemp(path.join(os.tmpdir(), 'chloq-app-smoke-'));
let child;
let exited;
let log = '';
try {
  const reserve = net.createServer().listen(0, '127.0.0.1');
  await once(reserve, 'listening');
  const {port} = reserve.address();
  await new Promise((resolve, reject) => reserve.close(error => error ? reject(error) : resolve()));
  const nativeEnv = Object.fromEntries(['PATH', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP']
    .filter(key => process.env[key]).map(key => [key, process.env[key]]));
  child = spawn(process.execPath, [path.join(root, 'backend/server.js')], {
    cwd: root,
    env: {...nativeEnv, HOME: scratch, USERPROFILE: scratch,
      CHLOQ_HOST: '127.0.0.1', CHLOQ_PORT: String(port),
      CHLOQ_KEYSTORE_DIR: path.join(scratch, 'keys'),
      CHLOQ_PROJECT_MEMORY_DIR: path.join(scratch, 'projects')},
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  exited = new Promise(resolve => {
    child.once('error', error => resolve({error}));
    child.once('exit', (code, signal) => resolve({code, signal}));
  });
  for (const stream of [child.stdout, child.stderr]) stream.on('data', data => {
    log = (log + data.toString()).slice(-3000);
  });
  const request = (route, body) => fetch(`http://127.0.0.1:${port}${route}`, {
    signal: AbortSignal.timeout(4000),
    ...(body === undefined ? {} : {method: 'POST',
      headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)}),
  });
  let page;
  const deadline = Date.now() + 12000;
  while (Date.now() < deadline && child.exitCode === null) {
    try { page = await request('/'); break; }
    catch { await delay(125); }
  }
  assert.equal(page?.status, 200, 'application should start on loopback');
  assert.match(await page.text(), /CHLOQ/);
  for (const route of ['/api/metrics', '/api/models']) {
    const response = await request(route);
    assert.equal(response.status, 200, route);
    assert.equal(typeof await response.json(), 'object', route);
  }
  const response = await request('/api/execute-task',
    {taskId: 1, description: 'hello', hub: 'local', selected_model: 'local:greeting-rule'});
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.execution_status, 'completed');
  assert.equal(result.executed_hub, 'local');
  assert.equal(result.model_used, 'local:greeting-rule');
  assert.equal(result.llm_inference, false);
  assert.equal((await request('/api/execute-task', {})).status, 400);
} catch (error) {
  console.error(log);
  throw error;
} finally {
  try {
    if (child) {
      child.kill();
      const stopped = await Promise.race([exited, delay(3500, null, {ref: false})]);
      if (!stopped) {
        child.kill('SIGKILL');
        const forced = await Promise.race([exited, delay(3500, null, {ref: false})]);
        assert.ok(forced, 'owned Node process did not exit after forced stop');
        throw new Error('Owned Node process needed forced stop');
      }
      if (stopped.error) throw stopped.error;
    }
  } finally {
    await rm(scratch, {recursive: true, force: true});
  }
}
console.log(JSON.stringify({platform: process.platform, appSmoke: 'passed',
  nativeInference: 'not_tested', windowsExecutable: 'not_tested'}));
