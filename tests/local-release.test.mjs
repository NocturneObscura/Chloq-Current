import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {buildLocalRelease,verifyLocalRelease} from '../scripts/lib/local_release.mjs';
function fixture(t,{symlink=false,badPath=false,oversizedCatalog=false}={}) {
  const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-release-')),repositoryRoot=path.join(temporary,'repository');fs.mkdirSync(repositoryRoot);
  t.after(()=>fs.rmSync(temporary,{recursive:true,force:true}));
  const files={'backend/server.js':'// Public committed fixture\n','frontend/index.html':'<p>Public fixture</p>\n',
    'package.json':JSON.stringify({name:'chloq',version:'3.0.1',type:'module',dependencies:{},scripts:{test:'never shipped',publish:'never shipped'}}),
    'docs/LOCAL_PREVIEW.md':'# Public local preview\nUnqualified.\n','scripts/start_local_preview.mjs':'// Public launcher fixture\n',
    'backend/projectMemoryExport.js':'// Public preservation module fixture\n','scripts/preserve_project_memory.mjs':'// Public preservation CLI fixture\n',
    'backend/projectMemorySchema.js':'// Public shared schema fixture\n','backend/projectMemoryPaths.js':'// Public shared path fixture\n',
    'backend/projectMemoryImport.js':'// Public historical import fixture\n','scripts/import_project_memory.mjs':'// Public historical CLI fixture\n'};
  const catalog={schemaVersion:1,files:[...Object.keys(files),'scripts/local_release_files.json',...(badPath?['keys.enc']:[])].sort()};files['scripts/local_release_files.json']=JSON.stringify(catalog)+(oversizedCatalog?' '.repeat(70000):'');
  for(const [name,body] of Object.entries(files)){const target=path.join(repositoryRoot,name);fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,body);}
  for(const name of ['keys.enc','master.key','.env','models/3b/private.gguf','logs/private.jsonl','CHLOQ 3.0/chloq/old.txt','notes/private.json']){const target=path.join(repositoryRoot,name);fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,'PUBLIC_BAIT_NOT_PACKAGE');}
  if(symlink){fs.unlinkSync(path.join(repositoryRoot,'backend/server.js'));fs.symlinkSync('../keys.enc',path.join(repositoryRoot,'backend/server.js'));}
  execFileSync('git',['init','--quiet','--template='],{cwd:repositoryRoot});execFileSync('git',['add','--all'],{cwd:repositoryRoot});
  execFileSync('git',['-c','user.name=Public Fixture','-c','user.email=fixture@example.invalid','-c','commit.gpgSign=false','commit','--quiet','--no-verify','-m','Public fixture'],{cwd:repositoryRoot});
  return {temporary,repositoryRoot,files};
}
const code=expected=>error=>error.code===expected&&!error.message.includes('PUBLIC_BAIT');

test('release contains only committed allowlisted sources; repeated builds are reproducible and exclude bait/uncommitted data',t=>{
  const f=fixture(t);fs.writeFileSync(path.join(f.repositoryRoot,'backend/server.js'),'PUBLIC_UNCOMMITTED_NOT_PACKAGE');
  const first=buildLocalRelease({...f,outputDir:path.join(f.temporary,'first')}),second=buildLocalRelease({...f,outputDir:path.join(f.temporary,'second')});
  assert.equal(first.archiveSha256,second.archiveSha256);assert.equal(first.manifestSha256,second.manifestSha256);
  const bytes=gunzipSync(fs.readFileSync(first.archive));assert.equal(bytes.includes(Buffer.from('PUBLIC_BAIT_NOT_PACKAGE')),false);assert.equal(bytes.includes(Buffer.from('PUBLIC_UNCOMMITTED_NOT_PACKAGE')),false);
  assert.equal(fs.readFileSync(path.join(first.directory,'backend/server.js'),'utf8'),f.files['backend/server.js']);
  assert.equal(fs.readFileSync(path.join(first.directory,'scripts/preserve_project_memory.mjs'),'utf8'),f.files['scripts/preserve_project_memory.mjs']);
  assert.equal(fs.readFileSync(path.join(first.directory,'scripts/import_project_memory.mjs'),'utf8'),f.files['scripts/import_project_memory.mjs']);
  const pkg=JSON.parse(fs.readFileSync(path.join(first.directory,'package.json'),'utf8'));assert.equal(pkg.private,true);assert.equal(pkg.scripts.test,undefined);assert.equal(pkg.scripts.publish,undefined);
  const verified=verifyLocalRelease({directory:first.directory,expectedManifestSha256:first.manifestSha256});assert.equal(verified.valid,true);assert.equal(verified.authenticated,false);assert.equal(verified.qualification,'not_performed');
  const manifest=JSON.parse(fs.readFileSync(path.join(first.directory,'release-manifest.json'),'utf8'));assert.equal(manifest.scope,'local-software-preview');assert.equal(manifest.release,'blocked');assert.equal(JSON.stringify(manifest).includes(f.temporary),false);
});

test('invalid catalog and symlink blobs refuse before creating output; existing output is preserved',t=>{
  for(const options of [{badPath:true},{symlink:true},{oversizedCatalog:true}]) {
    const f=fixture(t,options),outputDir=path.join(f.temporary,'output');assert.throws(()=>buildLocalRelease({...f,outputDir}),code('PACKAGE_SOURCE_INVALID'));assert.equal(fs.existsSync(outputDir),false);
  }
  const f=fixture(t),outputDir=path.join(f.temporary,'existing');fs.mkdirSync(outputDir);fs.writeFileSync(path.join(outputDir,'keep'),'public');
  assert.throws(()=>buildLocalRelease({...f,outputDir}),code('PACKAGE_OUTPUT_EXISTS'));assert.equal(fs.readFileSync(path.join(outputDir,'keep'),'utf8'),'public');
});

test('verifier refuses unknown entries and hardlinks before opening their bodies',t=>{
  const f=fixture(t);let counter=0;
  for(const hardlink of [false,true]) {
    const release=buildLocalRelease({...f,outputDir:path.join(f.temporary,'refusal-'+counter++)});
    const target=path.join(release.directory,hardlink?'backend/server.js':'keys.enc');
    if(hardlink){fs.unlinkSync(target);fs.linkSync(path.join(f.repositoryRoot,'backend/server.js'),target);}else fs.writeFileSync(target,'PUBLIC_BAIT_NOT_PACKAGE');
    const open=fs.openSync;let attempted=0;fs.openSync=function(file,...args){if(file===target){attempted++;throw Error('Public forbidden body read');}return open.call(this,file,...args);};
    try{assert.throws(()=>verifyLocalRelease({directory:release.directory,expectedManifestSha256:release.manifestSha256}),error=>error.code?.startsWith('PACKAGE_'));assert.equal(attempted,0);}
    finally{fs.openSync=open;}
  }
});

test('internal consistency alone cannot authenticate changed file plus manifest; external expected pin refuses',t=>{
  const f=fixture(t),release=buildLocalRelease({...f,outputDir:path.join(f.temporary,'changed-manifest')});
  const manifestFile=path.join(release.directory,'release-manifest.json'),manifest=JSON.parse(fs.readFileSync(manifestFile,'utf8'));
  const record=manifest.files.find(file=>file.path==='backend/server.js'),changed=Buffer.alloc(record.bytes,0x78);
  fs.writeFileSync(path.join(release.directory,record.path),changed);record.sha256=createHash('sha256').update(changed).digest('hex');record.sourceSha256=record.sha256;fs.writeFileSync(manifestFile,JSON.stringify(manifest));
  assert.throws(()=>verifyLocalRelease({directory:release.directory,expectedManifestSha256:release.manifestSha256}),code('PACKAGE_MANIFEST_MISMATCH'));
  assert.equal(verifyLocalRelease({directory:release.directory}).scope,'internal_integrity_only');assert.equal(verifyLocalRelease({directory:release.directory}).authenticated,false);
});

test('strict verifier refuses altered, missing, extra, symlinked and wrong-mode files without repair',t=>{
  const f=fixture(t);let count=0;
  const build=()=>buildLocalRelease({...f,outputDir:path.join(f.temporary,'case-'+count++)});
  for(const alter of [release=>fs.writeFileSync(path.join(release.directory,'backend/server.js'),'Public modified'),
    release=>fs.unlinkSync(path.join(release.directory,'backend/server.js')),
    release=>fs.writeFileSync(path.join(release.directory,'keys.enc'),'PUBLIC_BAIT_NOT_PACKAGE'),
    release=>{fs.unlinkSync(path.join(release.directory,'backend/server.js'));fs.symlinkSync('../README.md',path.join(release.directory,'backend/server.js'));},
    release=>fs.chmodSync(path.join(release.directory,'backend/server.js'),0o600)]) {
    const release=build();alter(release);assert.throws(()=>verifyLocalRelease({directory:release.directory,expectedManifestSha256:release.manifestSha256}),error=>error.code?.startsWith('PACKAGE_'));
  }
  const release=build();assert.throws(()=>verifyLocalRelease({directory:release.directory,expectedManifestSha256:'f'.repeat(64)}),code('PACKAGE_MANIFEST_MISMATCH'));
  assert.equal(verifyLocalRelease({directory:release.directory}).scope,'internal_integrity_only');
});

test('symlinked output parents refuse before creating a payload in the aliased location',t=>{
  const f=fixture(t),real=path.join(f.temporary,'real-parent'),alias=path.join(f.temporary,'alias-parent');fs.mkdirSync(real);fs.symlinkSync(real,alias,'dir');
  assert.throws(()=>buildLocalRelease({...f,outputDir:path.join(alias,'output')}),error=>error.code?.startsWith('PACKAGE_'));
  assert.equal(fs.existsSync(path.join(real,'output')),false);
});

test('mode changes between lstat and open refuse before reading that payload body',t=>{
  const f=fixture(t),release=buildLocalRelease({...f,outputDir:path.join(f.temporary,'mode-race')}),target=path.join(release.directory,'backend/server.js');
  const open=fs.openSync,read=fs.readSync;let targetFd,reads=0;
  fs.openSync=function(file,...args){if(file===target)fs.chmodSync(file,0o600);const fd=open.call(this,file,...args);if(file===target)targetFd=fd;return fd;};
  fs.readSync=function(fd,...args){if(fd===targetFd)reads++;return read.call(this,fd,...args);};
  try{assert.throws(()=>verifyLocalRelease({directory:release.directory,expectedManifestSha256:release.manifestSha256}),code('PACKAGE_INVALID'));assert.equal(reads,0);}
  finally{fs.openSync=open;fs.readSync=read;}
});
