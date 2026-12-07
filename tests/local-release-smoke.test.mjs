import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {execFileSync,spawn,spawnSync} from 'node:child_process';
import {buildLocalRelease,verifyLocalRelease} from '../scripts/lib/local_release.mjs';
const source=fileURLToPath(new URL('..',import.meta.url));

test('actual allowlisted preview cleanly unpacks, verifies, starts loopback and retains external notes across restart without native/model calls',async t=>{
  const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-preview-smoke-')),repositoryRoot=path.join(temporary,'source');fs.mkdirSync(repositoryRoot);
  t.after(()=>fs.rmSync(temporary,{recursive:true,force:true}));
  const catalog=JSON.parse(fs.readFileSync(path.join(source,'scripts/local_release_files.json'),'utf8'));
  for(const file of catalog.files) {const target=path.join(repositoryRoot,file);fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(path.join(source,file),target);}
  execFileSync('/usr/bin/git',['init','--quiet','--template='],{cwd:repositoryRoot});execFileSync('/usr/bin/git',['add','--all'],{cwd:repositoryRoot});
  execFileSync('/usr/bin/git',['-c','user.name=Public Fixture','-c','user.email=fixture@example.invalid','-c','commit.gpgSign=false','commit','--quiet','--no-verify','-m','Public source preview fixture'],{cwd:repositoryRoot});
  const release=buildLocalRelease({repositoryRoot,outputDir:path.join(temporary,'release')}),unpacked=path.join(temporary,'unpacked');fs.mkdirSync(unpacked);
  const archiveEnv={...process.env};delete archiveEnv.TAR_OPTIONS;
  execFileSync('/usr/bin/tar',['--extract','--gzip','--no-same-owner','--same-permissions','--file',release.archive,'--directory',unpacked],{env:archiveEnv});
  assert.equal(verifyLocalRelease({directory:unpacked,expectedManifestSha256:release.manifestSha256}).valid,true);
  const checked=execFileSync(process.execPath,[path.join(unpacked,'scripts/verify_local_release.mjs'),'--directory',unpacked,'--expected-manifest-sha256',release.manifestSha256],{encoding:'utf8'});assert.equal(JSON.parse(checked).qualification,'not_performed');
  const notes=path.join(temporary,'notes'),keys=path.join(temporary,'keys');let server;
  const remote=spawnSync(process.execPath,['--import',path.join(source,'tests/fixtures/preview-no-native.mjs'),path.join(unpacked,'scripts/start_local_preview.mjs')],{
    env:{...process.env,CHLOQ_HOST:'0.0.0.0',CHLOQ_PORT:'0',CHLOQ_PROJECT_MEMORY_DIR:notes,CHLOQ_KEYSTORE_DIR:keys},encoding:'utf8',timeout:10000});
  assert.equal(remote.status,1);assert.equal(remote.stderr,'PREVIEW_PREREQUISITES_UNAVAILABLE\n');assert.equal(remote.stdout,'');assert.equal(fs.existsSync(notes),false);
  async function start() {
    const child=spawn(process.execPath,['--import',path.join(source,'tests/fixtures/preview-no-native.mjs'),path.join(unpacked,'scripts/start_local_preview.mjs')],{
      env:{...process.env,CHLOQ_HOST:'127.0.0.1',CHLOQ_PORT:'0',CHLOQ_ARCHITECTURE_V2:'0',CHLOQ_PROJECT_MEMORY_DIR:notes,CHLOQ_KEYSTORE_DIR:keys,
        CHLOQ_MODEL_DIR:path.join(temporary,'uninstalled-assets'),CHLOQ_LLAMA_BIN:path.join(temporary,'uninstalled-runtime')},stdio:['ignore','pipe','pipe']});
    let error='';child.stderr.on('data',chunk=>{error+=chunk;});
    const endpoint=await new Promise((resolve,reject)=>{let text='';const timer=setTimeout(()=>reject(Error('PREVIEW_START_TIMEOUT '+error)),10000);
      child.stdout.on('data',chunk=>{text+=chunk;const match=text.match(/localhost:(\d+)/);if(match){clearTimeout(timer);assert.ok(text.includes('remains unqualified'));resolve('http://127.0.0.1:'+match[1]);}});
      child.once('exit',()=>{clearTimeout(timer);reject(Error('PREVIEW_EXIT '+error));});});
    let stopped=false;return {endpoint,async stop(){if(stopped)return;stopped=true;child.kill('SIGTERM');await new Promise(resolve=>{if(child.exitCode!==null||child.signalCode!==null)resolve();else child.once('exit',resolve);});assert.equal(error,'');}};
  }
  t.after(()=>server?.stop());
  const post=async(route,payload)=>{const response=await fetch(server.endpoint+'/api/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(10000)});return {status:response.status,body:await response.json()};};
  server=await start();assert.equal(fs.existsSync(notes),false);
  const html=await fetch(server.endpoint);assert.equal(html.status,200);assert.ok((await html.text()).includes('memory-selection-badge'));
  const plan=await post('orchestrate',{prompt:'hello',privateMode:false});assert.equal(plan.status,200);assert.equal(plan.body.decomposition.tasks[0].selected_model,'local:greeting-rule');
  const task=plan.body.decomposition.tasks[0],answer=await post('execute-task',{...task,taskId:task.id,complexity:Number.isFinite(task.original_complexity)?task.original_complexity:null,reasoning_type:task.reasoning_type??'unknown',selected_model:task.selected_model||undefined,allow9B:task.allow9B===true,interaction:plan.body.metadata.interaction});assert.equal(answer.status,200);assert.equal(answer.body.execution_status,'completed');assert.equal(answer.body.llm_inference,false);
  const base={projectId:'public-preview',enabled:true,privateMode:false};
  const saved=await post('project-memory/save',{...base,expectedRevision:null,note:{text:'Public fictional port4317.',approved:true,source:{label:'Public fixture',excerpt:'Public fictional port4317.'}}});assert.equal(saved.status,200);
  assert.equal(fs.existsSync(path.join(unpacked,'project-memory')),false);assert.equal(fs.existsSync(path.join(unpacked,'keys.enc')),false);
  await server.stop();server=await start();
  const restored=await post('project-memory/list',base);assert.equal(restored.status,200);assert.deepEqual(restored.body.project,saved.body.project);
  const refused=await post('project-memory/list',{...base,privateMode:true});assert.equal(refused.status,403);assert.equal(refused.body.error,'MEMORY_PRIVATE_FORBIDDEN');
  await server.stop();
  t.diagnostic(JSON.stringify({scope:'actual clean archive/server/HTTP/store, no-native/outbound preload; deterministic greeting is not model inference',files:release.files,archiveSha256:release.archiveSha256,manifestSha256:release.manifestSha256,modelQualification:'not_performed'}));
});
