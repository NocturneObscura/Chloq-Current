import test from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {buildLocalRelease,installLocalRelease,verifyLocalRelease} from '../scripts/lib/local_release.mjs';
const source=fileURLToPath(new URL('..',import.meta.url));
function fixture(t){
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-code-install-')),repo=path.join(temp,'source');fs.mkdirSync(repo);
 t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
 const catalog=JSON.parse(fs.readFileSync(path.join(source,'scripts/local_release_files.json')));
 for(const name of catalog.files){const target=path.join(repo,name);fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(path.join(source,name),target);}
 execFileSync('/usr/bin/git',['init','--quiet','--template='],{cwd:repo});execFileSync('/usr/bin/git',['add','--all'],{cwd:repo});execFileSync('/usr/bin/git',['-c','user.name=Public Fixture','-c','user.email=fixture@example.invalid','-c','commit.gpgSign=false','commit','--quiet','--no-verify','-m','Public fixture'],{cwd:repo});
 const release=buildLocalRelease({repositoryRoot:repo,outputDir:path.join(temp,'release')});return{temp,release};
}
test('verified cold install into a new private directory preserves source and excludes simulation code',t=>{
 const{temp,release}=fixture(t),target=path.join(temp,'installed');
 const result=installLocalRelease({directory:release.directory,expectedManifestSha256:release.manifestSha256,destinationDir:target});
 assert.equal(result.status,'INSTALLED_CODE_ONLY');assert.equal(result.started,false);assert.equal(result.dataMigrated,false);
 assert.equal(verifyLocalRelease({directory:target,expectedManifestSha256:release.manifestSha256}).valid,true);
 assert.equal(fs.statSync(target).mode&0o777,0o700);assert.equal(fs.existsSync(path.join(target,'frontend/streamingHandler.js')),false);
 assert.equal(verifyLocalRelease({directory:release.directory,expectedManifestSha256:release.manifestSha256}).valid,true);
});
test('bad pin, changed source and existing destination refuse without overwriting a working generation',t=>{
 const{temp,release}=fixture(t),target=path.join(temp,'installed');fs.mkdirSync(target);fs.writeFileSync(path.join(target,'KEEP'),'public');
 assert.throws(()=>installLocalRelease({directory:release.directory,expectedManifestSha256:release.manifestSha256,destinationDir:target}),{code:'PACKAGE_OUTPUT_EXISTS'});
 assert.equal(fs.readFileSync(path.join(target,'KEEP'),'utf8'),'public');
 for(const pin of [undefined,'0'.repeat(64)]){
  const dest=path.join(temp,'bad-pin');assert.throws(()=>installLocalRelease({directory:release.directory,expectedManifestSha256:pin,destinationDir:dest}));assert.equal(fs.existsSync(dest),false);
 }
 fs.appendFileSync(path.join(release.directory,'backend/server.js'),'bad');
 assert.throws(()=>installLocalRelease({directory:release.directory,expectedManifestSha256:release.manifestSha256,destinationDir:path.join(temp,'bad-source')}));assert.equal(fs.existsSync(path.join(temp,'bad-source')),false);
});
test('interrupted install retains a blocked private destination and cannot start the preview',t=>{
 const{temp,release}=fixture(t),target=path.join(temp,'incomplete'),open=fs.openSync;
 fs.openSync=function(file,...args){if(String(file).startsWith(target+'/backend/'))throw Error('synthetic interrupted copy');return open.call(this,file,...args);};
 try{assert.throws(()=>installLocalRelease({directory:release.directory,expectedManifestSha256:release.manifestSha256,destinationDir:target}),{code:'PACKAGE_INSTALL_FAILED'});}finally{fs.openSync=open;}
 assert.equal(fs.readFileSync(path.join(target,'.installing'),'utf8'),'CHLOQ_INCOMPLETE_CODE_INSTALL\n');assert.equal(fs.statSync(target).mode&0o777,0o700);
 assert.throws(()=>verifyLocalRelease({directory:target,expectedManifestSha256:release.manifestSha256}));
 assert.equal(verifyLocalRelease({directory:release.directory,expectedManifestSha256:release.manifestSha256}).valid,true);
});
test('install refuses symlink parents, active data roots and ancestor store markers',t=>{
 const{temp,release}=fixture(t),parent=path.join(temp,'parent');fs.mkdirSync(parent);fs.symlinkSync(parent,path.join(temp,'link'));
 const install=destinationDir=>installLocalRelease({directory:release.directory,expectedManifestSha256:release.manifestSha256,destinationDir});
 assert.throws(()=>install(path.join(temp,'link','output')),{code:'PACKAGE_OUTPUT_INVALID'});assert.equal(fs.existsSync(path.join(parent,'output')),false);
 assert.throws(()=>install(path.join(temp,'source','output')),{code:'PACKAGE_OUTPUT_INVALID'});
 assert.equal(fs.existsSync(path.join(temp,'source','output')),false);
 fs.writeFileSync(path.join(parent,'store.json'),'PUBLIC_BAIT');assert.throws(()=>install(path.join(parent,'output')),{code:'PACKAGE_OUTPUT_INVALID'});assert.equal(fs.existsSync(path.join(parent,'output')),false);
});
test('manifest replacement after initial verification cannot introduce traversal before destination creation',t=>{
 const{temp,release}=fixture(t),target=path.join(temp,'installed'),manifestPath=path.join(release.directory,'release-manifest.json');
 const replacement=JSON.parse(fs.readFileSync(manifestPath)),stat=fs.lstatSync;let reads=0;
 replacement.files[0]={...replacement.files[0],path:'../escaped',bytes:0,sha256:'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'};
 fs.writeFileSync(path.join(path.dirname(release.directory),'escaped'),'',{mode:replacement.files[0].mode});
 fs.chmodSync(path.join(path.dirname(release.directory),'escaped'),replacement.files[0].mode);
 fs.lstatSync=function(file,...args){if(String(file)===manifestPath&&++reads===2)fs.writeFileSync(manifestPath,JSON.stringify(replacement));return stat.call(this,file,...args);};
 try{assert.throws(()=>installLocalRelease({directory:release.directory,expectedManifestSha256:release.manifestSha256,destinationDir:target}),{code:'PACKAGE_MANIFEST_MISMATCH'});}finally{fs.lstatSync=stat;}
 assert.equal(fs.existsSync(target),false);assert.equal(fs.existsSync(path.join(temp,'escaped')),false);
});
test('destination validation retains its exact marker and the marker is durable before executable copying',t=>{
 const{temp,release}=fixture(t),target=path.join(temp,'installed'),open=fs.openSync,sync=fs.fsyncSync;
 const synced=new Set();let verificationSawMarker=false;
 fs.fsyncSync=function(fd){synced.add(fs.readlinkSync('/proc/self/fd/'+fd));return sync.call(this,fd);};
 fs.openSync=function(file,...args){
  const name=String(file);
  if(name.startsWith(target+'/backend/')&&typeof args[0]==='number'&&(args[0]&fs.constants.O_WRONLY)){
   assert.ok(synced.has(path.join(target,'.installing')));assert.ok(synced.has(target));assert.ok(synced.has(path.dirname(target)));
  }
  if(name===path.join(target,'release-manifest.json')&&typeof args[0]==='number'&&!(args[0]&fs.constants.O_WRONLY)){
   verificationSawMarker=fs.existsSync(path.join(target,'.installing'));
   fs.appendFileSync(path.join(target,'backend/server.js'),'PUBLIC changed copy');
  }
  return open.call(this,file,...args);
 };
 try{assert.throws(()=>installLocalRelease({directory:release.directory,expectedManifestSha256:release.manifestSha256,destinationDir:target}));}finally{fs.openSync=open;fs.fsyncSync=sync;}
 assert.equal(verificationSawMarker,true);assert.equal(fs.existsSync(path.join(target,'.installing')),true);
});
