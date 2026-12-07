import test from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {execFileSync,spawn,spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
import {buildLocalRelease,installLocalRelease,verifyLocalRelease} from '../scripts/lib/local_release.mjs';
const source=fileURLToPath(new URL('..',import.meta.url));
test('two cold installed generations retain external notes and encrypted credentials; faulty key pair refuses and fresh paired restore recovers',async t=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-cold-recovery-')),repo=path.join(temp,'source');fs.mkdirSync(repo);
 let server; t.after(async()=>{await server?.stop();fs.rmSync(temp,{recursive:true,force:true});});
 const catalog=JSON.parse(fs.readFileSync(path.join(source,'scripts/local_release_files.json')));
 for(const name of catalog.files){const target=path.join(repo,name);fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(path.join(source,name),target);}
 execFileSync('/usr/bin/git',['init','--quiet','--template='],{cwd:repo});execFileSync('/usr/bin/git',['add','--all'],{cwd:repo});execFileSync('/usr/bin/git',['-c','user.name=Public Fixture','-c','user.email=fixture@example.invalid','-c','commit.gpgSign=false','commit','--quiet','--no-verify','-m','Public fixture'],{cwd:repo});
 const release=buildLocalRelease({repositoryRoot:repo,outputDir:path.join(temp,'release')}),generations=['A','B'].map(n=>path.join(temp,n));
 for(const destinationDir of generations)installLocalRelease({directory:release.directory,expectedManifestSha256:release.manifestSha256,destinationDir});
 const notes=path.join(temp,'notes'),keys=path.join(temp,'keys');
 async function start(directory,keyDir=keys){
  const child=spawn(process.execPath,['--import',path.join(source,'tests/fixtures/preview-no-native.mjs'),path.join(directory,'scripts/start_local_preview.mjs')],{env:{...process.env,CHLOQ_HOST:'127.0.0.1',CHLOQ_PORT:'0',CHLOQ_PROJECT_MEMORY_DIR:notes,CHLOQ_KEYSTORE_DIR:keyDir},stdio:['ignore','pipe','pipe']});
  let logs='',errors='';child.stderr.on('data',c=>errors+=c);
  const waitForExit=milliseconds=>new Promise(resolve=>{
   if(child.exitCode!==null||child.signalCode!==null){resolve(true);return;}
   const finish=value=>{clearTimeout(timer);child.removeListener('exit',exited);resolve(value);};
   const exited=()=>finish(true),timer=setTimeout(()=>finish(false),milliseconds);child.once('exit',exited);
  });
  let stopped=false;
  const stop=async()=>{
   if(stopped)return;
   if(child.pid&&child.exitCode===null&&child.signalCode===null){
    child.kill('SIGTERM');
    if(!await waitForExit(1500)){child.kill('SIGKILL');assert.equal(await waitForExit(1500),true,'owned fixture failed to exit');}
   }
   stopped=true;assert.doesNotMatch(errors,/PREVIEW_OUTBOUND_FORBIDDEN|PREVIEW_NATIVE_SUBPROCESS_FORBIDDEN/);
  };
  try{
   const endpoint=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('recovery startup timeout')),10000);child.stdout.on('data',c=>{logs+=c;const m=logs.match(/localhost:(\d+)/);if(m){clearTimeout(timer);resolve('http://127.0.0.1:'+m[1]);}});child.once('error',error=>{clearTimeout(timer);reject(error);});child.once('exit',()=>{clearTimeout(timer);reject(Error('recovery startup failed'));});});
   return{endpoint,stop};
  }catch(error){await stop();throw error;}

 }
 const post=async(route,body)=>{const r=await fetch(server.endpoint+'/api/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});return{status:r.status,data:await r.json()};};
 const listKeys=async()=>{const r=await fetch(server.endpoint+'/api/keys/list',{signal:AbortSignal.timeout(10000)});return{status:r.status,data:await r.json()};};
 server=await start(generations[0]);
 const base={projectId:'public-recovery',enabled:true,privateMode:false};
 const saved=await post('project-memory/save',{...base,expectedRevision:null,note:{text:'PUBLIC fixture port4317.',approved:true,source:{label:'Public fixture',excerpt:'PUBLIC fixture port4317.'}}});assert.equal(saved.status,200);
 assert.equal((await post('keys/add',{provider:'gemini',key:'fixture-only-alpha-recovery-key'})).status,200);const masked=await listKeys();assert.equal(masked.status,200);
 await server.stop();server=null;
 const cipher=fs.readFileSync(path.join(keys,'keys.enc')),master=fs.readFileSync(path.join(keys,'master.key'));
 server=await start(generations[1]);assert.deepEqual((await post('project-memory/list',base)).data.project,saved.data.project);assert.deepEqual(await listKeys(),masked);
 await server.stop();server=null;assert.deepEqual(fs.readFileSync(path.join(keys,'keys.enc')),cipher);assert.deepEqual(fs.readFileSync(path.join(keys,'master.key')),master);
 const failed=path.join(temp,'bad-update');assert.throws(()=>installLocalRelease({directory:release.directory,expectedManifestSha256:'0'.repeat(64),destinationDir:failed}));assert.equal(fs.existsSync(failed),false);
 fs.unlinkSync(path.join(keys,'master.key')); // Owned public test fixture only.
 server=await start(generations[1]);const broken=await listKeys();assert.equal(broken.status,500);assert.match(broken.data.error,/restore|matching|master/i);assert.equal((await post('keys/add',{provider:'gemini',key:'fixture-only-cannot-reset'})).status,500);
 assert.deepEqual(fs.readFileSync(path.join(keys,'keys.enc')),cipher);assert.equal(fs.existsSync(path.join(keys,'master.key')),false);await server.stop();server=null;
 const restored=path.join(temp,'restored-key-pair');fs.mkdirSync(restored,{mode:0o700});fs.writeFileSync(path.join(restored,'keys.enc'),cipher,{mode:0o600,flag:'wx'});fs.writeFileSync(path.join(restored,'master.key'),master,{mode:0o600,flag:'wx'});
 server=await start(generations[0],restored);assert.deepEqual(await listKeys(),masked);assert.deepEqual((await post('project-memory/list',base)).data.project,saved.data.project);await server.stop();server=null;
 for(const directory of generations){assert.equal(verifyLocalRelease({directory,expectedManifestSha256:release.manifestSha256}).valid,true);assert.equal(fs.existsSync(path.join(directory,'keys.enc')),false);assert.equal(fs.existsSync(path.join(directory,'project-memory')),false);}
 assert.equal(fs.existsSync(path.join(keys,'master.key')),false);
 fs.writeFileSync(path.join(generations[1],'.installing'),'PUBLIC interrupted install fixture',{mode:0o600});
 const blocked=spawnSync(process.execPath,[path.join(generations[1],'scripts/start_local_preview.mjs')],{encoding:'utf8',timeout:10000});assert.equal(blocked.status,1);assert.equal(blocked.stderr,'PREVIEW_PREREQUISITES_UNAVAILABLE\n');
 fs.unlinkSync(path.join(generations[1],'.installing'));fs.symlinkSync('missing-public-marker',path.join(generations[1],'.installing'));
 const dangling=spawnSync(process.execPath,[path.join(generations[1],'scripts/start_local_preview.mjs')],{encoding:'utf8',timeout:10000});assert.equal(dangling.status,1);assert.equal(dangling.stderr,'PREVIEW_PREREQUISITES_UNAVAILABLE\n');
 t.diagnostic('Actual two-generation code install/restart and paired-key restore with public temporary records; all native/model/outbound calls forbidden. Same-version recovery only.');
});
