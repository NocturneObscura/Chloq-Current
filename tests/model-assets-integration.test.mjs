import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {copyAssetFixture} from './fixtures/model-assets-fixture.mjs';
import {collectReadiness} from '../backend/readinessReport.js';
import {processIdentity} from '../backend/processIdentity.js';
const source=fileURLToPath(new URL('..',import.meta.url));
const body='GGUFpublic-asset',sha=createHash('sha256').update(body).digest('hex');
function fixture(t) {
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-assets-')),projectRoot=path.join(directory,'checkout');
  t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));copyAssetFixture(projectRoot);
  for(const name of ['scripts/verify_models.mjs','scripts/download_models.sh','scripts/start_model_server.sh'])fs.copyFileSync(path.join(source,name),path.join(projectRoot,name));
  const registry=JSON.parse(fs.readFileSync(path.join(projectRoot,'backend/models.json')));
  for(const model of Object.values(registry.tiers)){model.sha256=sha;if(model.companionSha256)for(const name of Object.keys(model.companionSha256))model.companionSha256[name]=sha;}
  fs.writeFileSync(path.join(projectRoot,'backend/models.json'),JSON.stringify(registry));
  const modelDir=path.join(directory,'assets space $literal`name'),env={...process.env,CHLOQ_MODEL_DIR:modelDir,CHLOQ_LLAMA_BIN:'/usr/bin/false'};
  const command=(script,args=[],extra={})=>spawnSync(script.endsWith('.sh')?'bash':process.execPath,[path.join(projectRoot,script),...args],{env:{...env,...extra},cwd:'/tmp',encoding:'utf8',timeout:10000});
  return {directory,projectRoot,registry,modelDir,env,command,file:relative=>path.join(modelDir,relative.slice(7))};
}
function install(f) {for(const model of Object.values(f.registry.tiers))for(const relative of [model.path,...(model.companionPaths??[])]){const file=f.file(relative);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,body);}}

test('registry, doctor, shared shell tuple and verifier use the same alternate tree including both shards',t=>{
  const f=fixture(t);install(f);
  const resolved=f.command('scripts/resolve_assets.mjs',['--json']);assert.equal(resolved.status,0,resolved.stderr);
  const assets=JSON.parse(resolved.stdout);assert.equal(assets.modelDir,f.modelDir);assert.equal(assets.runtimePath,'/usr/bin/false');
  const report=collectReadiness({registry:f.registry,projectRoot:f.projectRoot,env:f.env,tier:'7B'});assert.equal(report.model.state,'present_unverified');assert.equal(report.model.integrity,'not_checked');
  const status=spawnSync(process.execPath,['--input-type=module','-e',"import {getModelStatus} from './backend/modelRegistry.js';const s=getModelStatus();console.log(JSON.stringify({path:s.tiers['3B'].path,state:s.tiers['3B'].state,runtime:s.runtime.executable}));"],{cwd:source,env:f.env,encoding:'utf8'});
  assert.equal(status.status,0,status.stderr);assert.deepEqual(JSON.parse(status.stdout),{path:f.file(f.registry.tiers['3B'].path),state:'ready',runtime:'/usr/bin/false'});
  const doctor=spawnSync(process.execPath,[path.join(source,'scripts/doctor.mjs'),'--json','--tier','7B'],{cwd:'/tmp',env:f.env,encoding:'utf8'});
  assert.equal(doctor.status,2);assert.equal(JSON.parse(doctor.stdout).model.state,'present_unverified');assert.equal(doctor.stdout.includes(f.modelDir),false);
  const shell=f.command('scripts/resolve_assets.mjs',['--shell']);assert.equal(shell.status,0);assert.ok(shell.stdout.includes('\t'+f.file(f.registry.tiers['7B'].companionPaths[0])+'\t'));
  assert.equal(f.command('scripts/verify_models.mjs').status,0);
  fs.unlinkSync(f.file(f.registry.tiers['7B'].companionPaths[0]));
  assert.equal(collectReadiness({registry:f.registry,projectRoot:f.projectRoot,env:f.env,tier:'7B'}).model.state,'incomplete');
  assert.equal(f.command('scripts/verify_models.mjs').status,1);
  const launch=f.command('scripts/start_model_server.sh',['7B']);assert.equal(launch.status,1);assert.match(launch.stderr,/companion is not ready/);assert.equal(fs.existsSync(path.join(f.projectRoot,'logs')),false);
});

test('stub downloader uses manifest destinations and every pinned hash without interpreting path metacharacters',t=>{
  const f=fixture(t),bin=path.join(f.directory,'bin'),log=path.join(f.directory,'curl-args');fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin,'curl'),`#!/usr/bin/env bash\nset -euo pipefail\nprintf '%s\\n' "$*" >> "$CHLOQ_TEST_CURL_LOG"\noutput=""\nwhile (($#)); do if [[ "$1" == --output ]]; then shift; output="$1"; fi; shift; done\n[[ -n "$output" ]]\nprintf '%s' '${body}' > "$output"\n`,{mode:0o700});
  const extra={PATH:bin+path.delimiter+process.env.PATH,CHLOQ_TEST_CURL_LOG:log};
  const downloaded=f.command('scripts/download_models.sh',['all'],extra);assert.equal(downloaded.status,0,downloaded.stderr);assert.equal(f.command('scripts/verify_models.mjs').status,0);
  const calls=fs.readFileSync(log,'utf8').trim().split('\n');assert.equal(calls.length,7);assert.ok(calls.every(line=>line.includes('--continue-at -')&&line.includes(f.modelDir)));
  assert.equal(f.command('scripts/download_models.sh',['all'],extra).status,0);assert.equal(fs.readFileSync(log,'utf8').trim().split('\n').length,7);
  const selected=f.file(f.registry.tiers['1B'].path);fs.unlinkSync(selected);
  fs.writeFileSync(path.join(bin,'curl'),`#!/usr/bin/env bash\nwhile (($#)); do if [[ "$1" == --output ]]; then shift; output="$1"; fi; shift; done\nprintf 'corrupt public data' > "$output"\n`,{mode:0o700});
  assert.notEqual(f.command('scripts/download_models.sh',['micro'],extra).status,0);assert.equal(fs.existsSync(selected),false);assert.equal(fs.existsSync(selected+'.part'),true);
});

test('invalid download profile/configuration refuses before creating asset directories or calling curl',t=>{
  const f=fixture(t);
  for(const [profile,override] of [['unknown',{}],['base',{CHLOQ_MODEL_DIR:''}],['base',{CHLOQ_MODEL_DIR:f.projectRoot}],['base',{CHLOQ_LLAMA_BIN:'relative'}]]) {
    const result=f.command('scripts/download_models.sh',[profile],override);assert.equal(result.status,2);assert.equal(fs.existsSync(f.modelDir),false);
  }
  assert.equal(fs.existsSync(path.join(f.projectRoot,'logs')),false);
});

test('dedicated owner guard admits custom registered primary but refuses siblings, companions, duplicate flags and wrong executable before supervision',t=>{
  const f=fixture(t),marker=path.join(f.directory,'supervision-admitted');
  for(const name of ['scripts/runtime_owner_guard.mjs','backend/processIdentity.js'])fs.copyFileSync(path.join(source,name),path.join(f.projectRoot,name));
  fs.writeFileSync(path.join(f.projectRoot,'backend/runtimeOwnerGuard.js'),"import fs from 'node:fs';export async function superviseRuntimeOwner(){fs.writeFileSync(process.env.CHLOQ_TEST_SUPERVISION,'public');return {code:0};}");
  const primary=f.file(f.registry.tiers['3B'].path),companion=f.file(f.registry.tiers['7B'].companionPaths[0]);
  const extra={CHLOQ_RUNTIME_OWNER_ID:JSON.stringify(processIdentity(process.pid)),CHLOQ_TEST_SUPERVISION:marker};
  const valid=f.command('scripts/runtime_owner_guard.mjs',[String(process.pid),'/usr/bin/false','serve','--model',primary],extra);assert.equal(valid.status,0,valid.stderr);assert.equal(fs.existsSync(marker),true);fs.unlinkSync(marker);
  for(const [executable,args] of [['/usr/bin/false',['serve','--model',primary+'.other']],['/usr/bin/false',['serve','--model',companion]],
    ['/usr/bin/false',['serve','--model',primary,'--model',primary]],['/usr/bin/true',['serve','--model',primary]]]) {
    const refused=f.command('scripts/runtime_owner_guard.mjs',[String(process.pid),executable,...args],extra);assert.notEqual(refused.status,0);assert.equal(fs.existsSync(marker),false);
  }
});

test('selected local gateway retains owned-runtime checks and native accounting with a custom asset directory',t=>{
  const f=fixture(t),keys=path.join(f.directory,'keys');fs.mkdirSync(keys);
  const script=`
    import assert from 'node:assert/strict';
    import {invokeModel} from './backend/modelInvocation.js';
    import {issueProjectMemoryContext,withProjectMemoryContext} from './backend/projectMemoryContext.js';
    import {capacityLedger} from './backend/capacityLedger.js';
    const context=issueProjectMemoryContext({snapshotId:'a'.repeat(64),reference:'Public custom asset fixture.',assertCurrent(){}});
    const task={description:'Public extraction.',complexity:20,reasoning_type:'extraction',needs_web:false,selected_model:'smollm3-3b'};
    const result=await withProjectMemoryContext(context,()=>invokeModel({provider:'local',purpose:'worker',tier:'3B',task,prompt:'Public request',timeoutMs:3000}));
    assert.equal(result,'SYNTHETIC_PUBLIC_OUTPUT');assert.equal(capacityLedger.reservedRamMb,0);console.log('CUSTOM_ASSET_GATEWAY_CAPTURED');`;
  // Keep the fixture's synthetic executable identity; no real runtime is used.
  const env={...f.env,CHLOQ_KEYSTORE_DIR:keys};delete env.CHLOQ_LLAMA_BIN;
  const result=spawnSync(process.execPath,['--import','./tests/fixtures/invocation-mocks.mjs','--input-type=module','-e',script],{cwd:source,env,encoding:'utf8',timeout:10000});
  assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/CUSTOM_ASSET_GATEWAY_CAPTURED/);
});
test('selected-tier verification requires only that tier and launch refuses a corrupted model before logs or native startup',t=>{
 const f=fixture(t),model=f.registry.tiers['3B'],target=f.file(model.path);fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,body);
 assert.equal(f.command('scripts/verify_models.mjs',['--tier','3B']).status,0);
 const tuple=f.command('scripts/resolve_assets.mjs',['--shell']).stdout.trimEnd();
 assert.equal(f.command('scripts/verify_models.mjs',['--tier','3B','--expected-assets',tuple]).status,0);
 assert.equal(f.command('scripts/verify_models.mjs',['--tier','3B','--expected-assets',tuple+' changed']).status,2);
 assert.notEqual(f.command('scripts/verify_models.mjs',['--tier','7B']).status,0);
 assert.equal(f.command('scripts/verify_models.mjs',['--tier','unknown']).status,2);
 fs.writeFileSync(target,'GGUFcorrupt-public-asset');
 const launch=f.command('scripts/start_model_server.sh',['3B']);assert.notEqual(launch.status,0);assert.match(launch.stderr,/MODEL_INTEGRITY_FAILED/);assert.equal(fs.existsSync(path.join(f.projectRoot,'logs')),false);
});

test('requested absent tier and changed verifier owner cannot silently succeed',t=>{
 const f=fixture(t);install(f);delete f.registry.tiers['7B'];fs.writeFileSync(path.join(f.projectRoot,'backend/models.json'),JSON.stringify(f.registry));
 const absent=f.command('scripts/verify_models.mjs',['--tier','7B']);assert.equal(absent.status,1);assert.match(absent.stderr,/MODEL_TIER_UNAVAILABLE/);
 const owner=f.command('scripts/verify_models.mjs',['--tier','3B'],{CHLOQ_VERIFY_PARENT_PID:'1'});assert.equal(owner.status,2);assert.match(owner.stderr,/MODEL_VERIFY_OWNER_CHANGED/);
});
