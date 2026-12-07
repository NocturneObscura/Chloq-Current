import {fileURLToPath} from 'node:url';
import {copyAssetFixture} from './fixtures/model-assets-fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

test('owned launcher disables unnecessary slot monitoring and core dumps', () => {
  const launcher=fs.readFileSync(new URL('../scripts/start_model_server.sh',import.meta.url),'utf8');
  assert.match(launcher,/--no-slots/);
  assert.match(launcher,/--log-disable/);
  assert.match(launcher,/ulimit -c 0/);
});
test('reasoning study rejects conflicting profiles and tiers before runtime discovery',()=>{
  const launcher=fileURLToPath(new URL('../scripts/start_model_server.sh',import.meta.url));
  for(const [tier,extra] of [['9B',{}],['3B',{CHLOQ_STUDY_CONTEXT:'4096'}],
    ['4B',{CHLOQ_LOW_MEMORY_PROFILE:'1'}],['3B',{CHLOQ_EXPERIMENTAL_LOW_CPU:'1'}],
    ['4B',{CHLOQ_EXPERIMENTAL_K_CACHE:'q8_0'}]]){
    const r=spawnSync('bash',[launcher,tier],{env:{...process.env,
      CHLOQ_REASONING_STUDY:'1',CHLOQ_STUDY_CONTEXT:'1024',CHLOQ_LOW_MEMORY_PROFILE:'0',
      CHLOQ_EXPERIMENTAL_LOW_CPU:'0',CHLOQ_EXPERIMENTAL_K_CACHE:'f16',
      CHLOQ_LLAMA_BIN:'/nonexistent/study-fixture',...extra},encoding:'utf8'});
    assert.equal(r.status,2);assert.doesNotMatch(r.stderr,/runtime not found/);
  }
});
test('experimental low-memory profile rejects unsupported tiers and invalid flags before launch',()=>{
  const launcher=fileURLToPath(new URL('../scripts/start_model_server.sh',import.meta.url));
  for(const [tier,flag] of [['3B','1'],['1B','invalid']]) {
    const result=spawnSync('bash',[launcher,tier],{env:{...process.env,CHLOQ_LOW_MEMORY_PROFILE:flag},encoding:'utf8'});
    assert.equal(result.status,2);
  }
  const source=fs.readFileSync(launcher,'utf8');
  assert.match(source,/CONTEXT_SIZE=1024/);
  assert.match(source,/BATCH_SIZE=128/);
  assert.match(source,/UBATCH_SIZE=64/);
});

test('quantized K experiment rejects invalid settings and unsupported profiles before launch', () => {
  const launcher=fileURLToPath(new URL('../scripts/start_model_server.sh',import.meta.url));
  for (const [tier, profile, cache] of [['3B','0','q8_0'], ['1B','0','q8_0'], ['1B','1','arbitrary']]) {
    const r=spawnSync('bash',[launcher,tier],{env:{...process.env,CHLOQ_LOW_MEMORY_PROFILE:profile,CHLOQ_EXPERIMENTAL_K_CACHE:cache},encoding:'utf8'});
    assert.equal(r.status,2);
  }
});

test('low CPU experiment rejects unsupported settings without reaching runtime executable',()=>{
  const launcher=fileURLToPath(new URL('../scripts/start_model_server.sh',import.meta.url));
  for(const [tier,low,cpu] of [['1B','0','1'],['3B','1','1'],['1B','1','invalid']]) {
    const r=spawnSync('bash',[launcher,tier],{env:{...process.env,
      CHLOQ_LOW_MEMORY_PROFILE:low,CHLOQ_EXPERIMENTAL_LOW_CPU:cpu,
      CHLOQ_EXPERIMENTAL_K_CACHE:'f16',CHLOQ_LLAMA_BIN:'/nonexistent/chloq-fixture-runtime'},encoding:'utf8'});
    assert.equal(r.status,2);
    assert.doesNotMatch(r.stderr,/runtime not found/);
  }
});

test('launcher refuses a stale PID belonging to an unrelated process', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'chloq-launch-test-'));
  copyAssetFixture(directory);
  fs.mkdirSync(path.join(directory, 'scripts', 'lib'), { recursive: true });
  fs.copyFileSync(new URL('../scripts/lib/trial_runtime_gate.mjs', import.meta.url), path.join(directory, 'scripts', 'lib', 'trial_runtime_gate.mjs'));
  fs.mkdirSync(path.join(directory, 'logs'));
  fs.mkdirSync(path.join(directory, 'models', '3b'), { recursive: true });
  const bytes='GGUF public ownership fixture';
  fs.writeFileSync(path.join(directory, 'models', '3b', 'smollm3-3b-q4_k_m.gguf'), bytes);
  const registryFile=path.join(directory,'backend/models.json'),registry=JSON.parse(fs.readFileSync(registryFile));
  registry.tiers['3B'].sha256=(await import('node:crypto')).createHash('sha256').update(bytes).digest('hex');
  fs.writeFileSync(registryFile,JSON.stringify(registry));
  fs.copyFileSync(new URL('../scripts/start_model_server.sh', import.meta.url), path.join(directory, 'scripts', 'start.sh'));
  const child = spawn('/usr/bin/sleep', ['30']);
  try {
    fs.writeFileSync(path.join(directory, 'logs', 'llama-server.pid'), String(child.pid));
    const result = spawnSync('bash', [path.join(directory, 'scripts', 'start.sh'), '3B'], { env: { ...process.env, CHLOQ_LLAMA_BIN: '/usr/bin/sleep' }, encoding: 'utf8' });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /not a CHLOQ-owned model|does not belong/);
    assert.doesNotThrow(() => process.kill(child.pid, 0), 'unrelated process must remain alive');
  } finally {
    child.kill('SIGTERM');
    await new Promise(resolve => { if (child.exitCode != null || child.signalCode != null) resolve(); else child.once('exit', resolve); });
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
