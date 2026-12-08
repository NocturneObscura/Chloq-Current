import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2);
assert.ok(args.length === 0 || (args.length === 1 && args[0] === '--preview-launcher'),
  'smoke accepts only --preview-launcher or no arguments');
const launcher = args.length === 1;
const entry = launcher ? 'scripts/start_local_preview.mjs' : 'backend/server.js';
const scratch = await mkdtemp(path.join(os.tmpdir(), 'chloq-app-smoke-'));
let child;
let exited;
let log = '';
let stdout = '';
let didExit = false;
try {
  const nativeEnv = Object.fromEntries(['PATH', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP']
    .filter(key => process.env[key]).map(key => [key, process.env[key]]));
  child = spawn(process.execPath, [path.join(root, entry)], {
    cwd: root,
    env: {...nativeEnv, HOME: scratch, USERPROFILE: scratch,
      ...(launcher && process.platform === 'win32' ? {CHLOQ_EXPERIMENT_WINDOWS_APP_SHELL:'1'} : {}),
      CHLOQ_HOST: '127.0.0.1', CHLOQ_PORT: '0',
      CHLOQ_KEYSTORE_DIR: path.join(scratch, 'keys'),
      CHLOQ_PROJECT_MEMORY_DIR: path.join(scratch, 'projects')},
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  exited = new Promise(resolve => {
    child.once('error', error => { didExit = true; resolve({error}); });
    child.once('exit', (code, signal) => { didExit = true; resolve({code, signal}); });
  });
  for (const stream of [child.stdout, child.stderr]) stream.on('data', data => {
    log = (log + data.toString()).slice(-3000);
  });
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', chunk => { stdout = (stdout + chunk).slice(-3000); });
  // Let the child's server bind port 0 itself. Never contact a released port.
  const deadline = Date.now() + 12000;
  let port;
  while (Date.now() < deadline && !didExit) {
    const match = /^CHLOQ 3\.0 Web Application running at http:\/\/localhost:(\d{1,5})\r?\n/m.exec(stdout);
    if (match) { port = Number(match[1]); break; }
    await delay(125);
  }
  assert.ok(port > 0 && port <= 65535 && !didExit, 'owned app must report its bound port');
  if (launcher) assert.match(stdout, /^CHLOQ local software preview: local inference remains unqualified; no model\/runtime is bundled\.\s*$/m);
  const request = (route, body) => fetch(`http://127.0.0.1:${port}${route}`, {
    signal: AbortSignal.timeout(4000), redirect: 'error',
    ...(body === undefined ? {} : {method: 'POST',
      headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)}),
  });
  const page = await request('/');
  assert.equal(page.status, 200, 'application should start on loopback');
  assert.match(await page.text(), /CHLOQ/);
  for (const route of ['/app.js', '/modelCapabilities.js']) {
    const asset = await request(route);
    assert.equal(asset.status, 200, route);
    assert.match(asset.headers.get('content-type') ?? '', /^text\/javascript\b/, route);
    assert.ok((await asset.text()).trim(), `${route} must not be empty`);
  }
  const denied = await request('/api/orchestrate', {prompt: 'Test prompt', executionMode: 'cloud',
    outboundPermissions: {cloud: false, web: false}});
  assert.equal(denied.status, 403, 'denied cloud request must not proceed');
  assert.equal((await denied.json()).error, 'OUTBOUND_CLOUD_DENIED');
  for (const route of ['/api/metrics', '/api/models']) {
    const response = await request(route);
    assert.equal(response.status, 200, route);
    assert.equal(typeof await response.json(), 'object', route);
  }
  const response = await request('/api/execute-task',
    {taskId: 1, description: 'hello', hub: 'local', selected_model: 'local:greeting-rule',
      outboundPermissions: {cloud: false, web: false}});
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
      if (process.platform !== 'win32') assert.equal(stopped.code, 0, 'owned app must shut down cleanly');
    }
  } finally {
    await rm(scratch, {recursive: true, force: true});
  }
}
console.log(JSON.stringify({platform: process.platform, appSmoke: 'passed',
  entrypoint: launcher ? 'preview_launcher' : 'source_server',
  browserAssets: 'served', cloudDenial: 'passed',
  nodeShutdown: process.platform === 'win32' ? 'process_exit_only' : 'graceful_exit',
  nativeInference: 'not_tested', windowsExecutable: 'not_tested'}));
