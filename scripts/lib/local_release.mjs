import {normalizeMemoryDataPath,assertMemoryDataAncestors} from '../../backend/projectMemoryPaths.js';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';

const MAX_FILE=1024*1024,MAX_TOTAL=8*1024*1024,MAX_FILES=128;
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const hex=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const exact=(value,keys)=>object(value)&&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
class PackageError extends Error {constructor(code){super(code);this.code=code;}}
const fail=code=>{throw new PackageError(code);};
const scripts=new Set(['doctor.mjs','download_models.sh','verify_models.mjs','start_model_server.sh','runtime_owner_guard.mjs',
  'stop_owned_runtime.py','resolve_assets.mjs','install_local_release.mjs','start_local_preview.mjs','build_local_release.mjs','verify_local_release.mjs','local_release_files.json','preserve_project_memory.mjs','import_project_memory.mjs']);
function sourcePath(name) {
  return typeof name==='string'&&name.length<=200&&path.posix.basename(name).length<=100&&(
    /^backend\/[A-Za-z][A-Za-z0-9]*\.(js|json)$/.test(name)
    ||['frontend/app.js','frontend/modelCapabilities.js','frontend/imageAttachment.js','frontend/projectMemory.js','frontend/projectMemoryPanel.js','frontend/searchSources.js','frontend/streamingHandler.js','frontend/index.html','frontend/style.css',
      'backend/platform/linuxRuntimeTermination.js','backend/platform/linuxRuntimeLaunch.js','package.json','docs/LOCAL_PREVIEW.md','scripts/lib/local_release.mjs','scripts/lib/trial_runtime_gate.mjs'].includes(name)
    ||(name.startsWith('scripts/')&&scripts.has(name.slice(8))));
}
const deliveredPath=name=>name==='README.md'||sourcePath(name);
const absolute=value=>{if(typeof value!=='string'||!value||!path.isAbsolute(value)||/[\x00-\x1f\x7f]/.test(value)||Buffer.byteLength(value)>4096)fail('PACKAGE_PATH_INVALID');return path.resolve(value);};
const contains=(parent,child)=>{const relative=path.relative(parent,child);return relative===''||(!relative.startsWith('..'+path.sep)&&relative!=='..'&&!path.isAbsolute(relative));};
function git(repositoryRoot,args,{allowAbsent=false}={}) {
  const env={...process.env,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_TERMINAL_PROMPT:'0',GIT_NO_LAZY_FETCH:'1',GIT_NO_REPLACE_OBJECTS:'1',GIT_PAGER:'cat'};
  for(const key of ['GIT_DIR','GIT_WORK_TREE','GIT_COMMON_DIR','GIT_INDEX_FILE','GIT_OBJECT_DIRECTORY','GIT_ALTERNATE_OBJECT_DIRECTORIES','GIT_CONFIG_COUNT','GIT_CONFIG_PARAMETERS'])delete env[key];
  try{return execFileSync('/usr/bin/git',args,{cwd:repositoryRoot,env,stdio:['ignore','pipe','pipe'],timeout:10000,maxBuffer:MAX_FILE+4096});}
  catch(error){if(allowAbsent&&error.status===1)return Buffer.alloc(0);fail('PACKAGE_SOURCE_INVALID');}
}
function blob(repositoryRoot,revision,name) {
  if(!sourcePath(name))fail('PACKAGE_SOURCE_INVALID');
  const entry=git(repositoryRoot,['ls-tree','-z',revision,'--',name]).toString('utf8');
  const match=entry.match(/^(100644|100755) blob [a-f0-9]{40}\t([^\0]+)\0$/);
  if(!match||match[2]!==name)fail('PACKAGE_SOURCE_INVALID');
  const bytes=git(repositoryRoot,['show',revision+':'+name]);if(bytes.length>MAX_FILE)fail('PACKAGE_SOURCE_INVALID');
  return {bytes,mode:match[1]==='100755'?0o755:0o644};
}
function runtimePackage(bytes) {
  let value;try{value=JSON.parse(bytes.toString('utf8'));}catch{fail('PACKAGE_SOURCE_INVALID');}
  if(!object(value)||value.type!=='module'||typeof value.version!=='string'||!/^\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.-]+)?$/.test(value.version)
    ||value.version.length>64||(value.dependencies!==undefined&&!object(value.dependencies))
    ||(value.optionalDependencies!==undefined&&!object(value.optionalDependencies))
    ||Object.keys(value.dependencies??{}).length||Object.keys(value.optionalDependencies??{}).length)fail('PACKAGE_SOURCE_INVALID');
  return Buffer.from(JSON.stringify({name:'chloq-local-preview',version:value.version,private:true,type:'module',
    engines:{node:'>=18.19'},scripts:{start:'node scripts/start_local_preview.mjs',doctor:'node scripts/doctor.mjs','models:verify':'node scripts/verify_models.mjs'}},null,2)+'\n');
}
function regular(file,limit,mode) {
  let fd;
  try {
    const named=fs.lstatSync(file);
    if(!named.isFile()||named.isSymbolicLink()||named.nlink!==1||named.size>limit||(mode!==undefined&&(named.mode&0o7777)!==mode))fail('PACKAGE_INVALID');
    fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NONBLOCK|(fs.constants.O_NOFOLLOW??0));
    const before=fs.fstatSync(fd);
    if(!before.isFile()||before.nlink!==1||before.dev!==named.dev||before.ino!==named.ino||before.size!==named.size
      ||before.mtimeMs!==named.mtimeMs||before.ctimeMs!==named.ctimeMs
      ||(mode!==undefined&&(before.mode&0o7777)!==mode))fail('PACKAGE_INVALID');
    const buffer=Buffer.alloc(before.size+1);let total=0,read;
    while(total<buffer.length&&(read=fs.readSync(fd,buffer,total,buffer.length-total,null))>0)total+=read;
    const after=fs.fstatSync(fd);
    if(total!==before.size||after.nlink!==1||after.size!==before.size||after.mtimeMs!==before.mtimeMs||after.ctimeMs!==before.ctimeMs
      ||(mode!==undefined&&(after.mode&0o7777)!==mode))fail('PACKAGE_INVALID');
    return buffer.subarray(0,total);
  }finally{if(fd!==undefined)fs.closeSync(fd);}
}
function directoryChain(directory) {
  let current=path.parse(directory).root;
  for(const part of directory.slice(current.length).split(path.sep).filter(Boolean)) {
    current=path.join(current,part);const stat=fs.lstatSync(current);if(!stat.isDirectory()||stat.isSymbolicLink())fail('PACKAGE_INVALID');
  }
}
export function verifyLocalRelease({directory,expectedManifestSha256}={},pendingInstall) {
  try {
    const root=absolute(directory);directoryChain(root);
    if(expectedManifestSha256!==undefined&&!hex(expectedManifestSha256))fail('PACKAGE_MANIFEST_MISMATCH');
    const raw=regular(path.join(root,'release-manifest.json'),65536,0o644),manifestSha256=digest(raw);
    if(expectedManifestSha256!==undefined&&manifestSha256!==expectedManifestSha256)fail('PACKAGE_MANIFEST_MISMATCH');
    let manifest;try{manifest=JSON.parse(raw.toString('utf8'));}catch{fail('PACKAGE_INVALID');}
    if(!exact(manifest,['schemaVersion','scope','sourceRevision','qualification','release','requirements','files','totalBytes'])
      ||manifest.schemaVersion!==1||manifest.scope!=='local-software-preview'||!/^[a-f0-9]{40}$/.test(manifest.sourceRevision??'')
      ||manifest.qualification!=='not_performed'||manifest.release!=='blocked'
      ||!exact(manifest.requirements,['os','node'])||manifest.requirements.os!=='linux'||manifest.requirements.node!=='>=18.19'
      ||!Array.isArray(manifest.files)||!manifest.files.length||manifest.files.length>MAX_FILES-1)fail('PACKAGE_INVALID');
    const expected=new Map(),directories=new Set(['']);let bytes=0;
    for(const file of manifest.files) {
      if(!exact(file,['path','source','sourceSha256','sha256','bytes','mode'])||!deliveredPath(file.path)||!sourcePath(file.source)
        ||(file.path==='README.md'?file.source!=='docs/LOCAL_PREVIEW.md':file.path!==file.source)
        ||(file.path!=='package.json'&&file.sourceSha256!==file.sha256)
        ||!hex(file.sourceSha256)||!hex(file.sha256)||!Number.isInteger(file.bytes)||file.bytes<0||file.bytes>MAX_FILE
        ||![0o644,0o755].includes(file.mode)||expected.has(file.path))fail('PACKAGE_INVALID');
      expected.set(file.path,file);bytes+=file.bytes;
      let parent=path.posix.dirname(file.path);while(parent!=='.'){directories.add(parent);parent=path.posix.dirname(parent);}
    }
    if(bytes+raw.length>MAX_TOTAL||bytes!==manifest.totalBytes
      ||!['backend/server.js','frontend/index.html','package.json','docs/LOCAL_PREVIEW.md','scripts/start_local_preview.mjs','scripts/local_release_files.json','README.md'].every(name=>expected.has(name)))fail('PACKAGE_INVALID');
    const seen=new Set();let entries=0;
    function walk(relative='') {
      const handle=fs.opendirSync(path.join(root,relative));
      try {let entry;while((entry=handle.readSync())) {
        if(++entries>MAX_FILES*4)fail('PACKAGE_INVALID');
        const name=relative?relative+'/'+entry.name:entry.name;
        if(entry.isSymbolicLink())fail('PACKAGE_INVALID');
        if(entry.isDirectory()) {if(!directories.has(name))fail('PACKAGE_UNEXPECTED_ENTRY');directoryChain(path.join(root,name));walk(name);}
        else if(entry.isFile()) {
          if(name==='.installing'&&pendingInstall) {
            const marker=fs.lstatSync(path.join(root,name));
            if(marker.dev!==pendingInstall.dev||marker.ino!==pendingInstall.ino||marker.size!==pendingInstall.size
              ||marker.mtimeMs!==pendingInstall.mtimeMs||marker.ctimeMs!==pendingInstall.ctimeMs
              ||regular(path.join(root,name),128,0o600).toString()!=='CHLOQ_INCOMPLETE_CODE_INSTALL\n')fail('PACKAGE_INVALID');
            continue;
          }
          if(name!=='release-manifest.json'&&!expected.has(name))fail('PACKAGE_UNEXPECTED_ENTRY');seen.add(name);
        }
        else fail('PACKAGE_INVALID');
      }}finally{handle.closeSync();}
    }
    walk();
    for(const [name,file] of expected) {
      if(!seen.has(name))fail('PACKAGE_INVALID');
      const content=regular(path.join(root,name),MAX_FILE,file.mode);
      if(content.length!==file.bytes||digest(content)!==file.sha256)fail('PACKAGE_HASH_MISMATCH');
    }
    return {valid:true,scope:expectedManifestSha256?'expected_manifest_integrity':'internal_integrity_only',authenticated:false,
      qualification:'not_performed',release:'blocked',sourceRevision:manifest.sourceRevision,manifestSha256,files:expected.size,totalBytes:bytes};
  }catch(error){if(error instanceof PackageError)throw error;fail('PACKAGE_INVALID');}
}

export function buildLocalRelease({repositoryRoot,outputDir}={}) {
  try {
    if(process.platform!=='linux')fail('PACKAGE_PLATFORM_UNSUPPORTED');
    const repository=absolute(repositoryRoot),output=absolute(outputDir);
    if(contains(repository,output)||contains(output,repository))fail('PACKAGE_OUTPUT_INVALID');
    try{directoryChain(path.dirname(output));}catch{fail('PACKAGE_OUTPUT_INVALID');}
    try{fs.lstatSync(output);fail('PACKAGE_OUTPUT_EXISTS');}catch(error){if(error.code!=='ENOENT')throw error;}
    // Refuse partial-clone configuration rather than let Git fetch missing blobs.
    if(git(repository,['config','--get','extensions.partialClone'],{allowAbsent:true}).length
      ||git(repository,['config','--get-regexp','^remote\\..*\\.promisor$'],{allowAbsent:true}).length)fail('PACKAGE_SOURCE_INVALID');
    if(path.resolve(git(repository,['rev-parse','--show-toplevel']).toString('utf8').trim())!==repository)fail('PACKAGE_SOURCE_INVALID');
    const revision=git(repository,['rev-parse','--verify','HEAD^{commit}']).toString('utf8').trim();if(!/^[a-f0-9]{40}$/.test(revision))fail('PACKAGE_SOURCE_INVALID');
    const catalogFile=blob(repository,revision,'scripts/local_release_files.json');let catalog;
    if(catalogFile.bytes.length>65536)fail('PACKAGE_SOURCE_INVALID');
    try{catalog=JSON.parse(catalogFile.bytes.toString('utf8'));}catch{fail('PACKAGE_SOURCE_INVALID');}
    if(!exact(catalog,['schemaVersion','files'])||catalog.schemaVersion!==1||!Array.isArray(catalog.files)||!catalog.files.length||catalog.files.length>MAX_FILES-2
      ||!Array.from(catalog.files).every(sourcePath)||new Set(catalog.files).size!==catalog.files.length
      ||!['backend/server.js','frontend/index.html','package.json','docs/LOCAL_PREVIEW.md','scripts/start_local_preview.mjs','scripts/local_release_files.json'].every(name=>catalog.files.includes(name)))fail('PACKAGE_SOURCE_INVALID');
    const sources=new Map();let totalBytes=0;
    for(const name of [...catalog.files].sort()) {const source=blob(repository,revision,name);sources.set(name,source);totalBytes+=source.bytes.length;}
    if(totalBytes>MAX_TOTAL)fail('PACKAGE_SOURCE_INVALID');
    const delivered=[...sources].map(([name,file])=>({path:name,source:name,sourceSha256:digest(file.bytes),
      content:name==='package.json'?runtimePackage(file.bytes):file.bytes,mode:file.mode}));
    const readme=sources.get('docs/LOCAL_PREVIEW.md').bytes;
    delivered.push({path:'README.md',source:'docs/LOCAL_PREVIEW.md',sourceSha256:digest(readme),content:readme,mode:0o644});
    totalBytes=delivered.reduce((total,file)=>total+file.content.length,0);if(totalBytes>MAX_TOTAL)fail('PACKAGE_SOURCE_INVALID');
    const manifest={schemaVersion:1,scope:'local-software-preview',sourceRevision:revision,qualification:'not_performed',release:'blocked',
      requirements:{os:'linux',node:'>=18.19'},files:delivered.sort((a,b)=>a.path.localeCompare(b.path,'en')).map(file=>({path:file.path,source:file.source,
        sourceSha256:file.sourceSha256,sha256:digest(file.content),bytes:file.content.length,mode:file.mode})),totalBytes};
    const manifestBytes=Buffer.from(JSON.stringify(manifest,null,2)+'\n'),manifestSha256=digest(manifestBytes);
    if(manifestBytes.length>65536||totalBytes+manifestBytes.length>MAX_TOTAL)fail('PACKAGE_SOURCE_INVALID');
    fs.mkdirSync(output,{mode:0o700});const directory=path.join(output,'payload');fs.mkdirSync(directory,{mode:0o700});
    for(const file of delivered) {const target=path.join(directory,file.path);fs.mkdirSync(path.dirname(target),{recursive:true,mode:0o700});fs.writeFileSync(target,file.content,{flag:'wx',mode:file.mode});fs.chmodSync(target,file.mode);}
    fs.writeFileSync(path.join(directory,'release-manifest.json'),manifestBytes,{flag:'wx',mode:0o644});fs.chmodSync(path.join(directory,'release-manifest.json'),0o644);
    verifyLocalRelease({directory,expectedManifestSha256:manifestSha256});
    const archive=path.join(output,'chloq-local-preview.tar.gz'),tar=path.join(output,'payload.tar');
    const env={...process.env};delete env.TAR_OPTIONS;delete env.GZIP;
    execFileSync('/usr/bin/tar',['--format=ustar','--sort=name','--mtime=@0','--owner=0','--group=0','--numeric-owner','--create','--file',tar,'--directory',directory,'.'],{env,stdio:['ignore','pipe','pipe'],timeout:20000,maxBuffer:MAX_FILE});
    const compressed=execFileSync('/usr/bin/gzip',['-n','-c','--',tar],{env,stdio:['ignore','pipe','pipe'],timeout:20000,maxBuffer:MAX_TOTAL*2});
    fs.writeFileSync(archive,compressed,{flag:'wx',mode:0o600});fs.unlinkSync(tar);
    const result={directory,archive,sourceRevision:revision,scope:'local-software-preview',release:'blocked',qualification:'not_performed',
      files:manifest.files.length,totalBytes,manifestSha256,archiveSha256:digest(compressed)};
    fs.writeFileSync(path.join(output,'build-receipt.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx',mode:0o600});return result;
  }catch(error){if(error instanceof PackageError)throw error;fail('PACKAGE_BUILD_FAILED');}
}

// Cold, code-only installation. Every destination is new; data and process state
// are never copied, switched or removed. Interrupted destinations remain blocked.
export function installLocalRelease({directory,expectedManifestSha256,destinationDir}={}) {
  let destination,created;
  try {
    if(process.platform!=='linux')fail('PACKAGE_PLATFORM_UNSUPPORTED');
    if(!hex(expectedManifestSha256))fail('PACKAGE_MANIFEST_MISMATCH');
    const source=absolute(directory);destination=absolute(destinationDir);
    if(contains(source,destination)||contains(destination,source))fail('PACKAGE_OUTPUT_INVALID');
    try {
      normalizeMemoryDataPath(destination,[source]);
      assertMemoryDataAncestors(path.dirname(destination));
    } catch(error) {
      if(error.code==='MEMORY_STORAGE_UNSAFE')fail('PACKAGE_OUTPUT_INVALID');
      throw error;
    }
    directoryChain(path.dirname(destination));
    const verified=verifyLocalRelease({directory:source,expectedManifestSha256});
    const manifestBytes=regular(path.join(source,'release-manifest.json'),65536,0o644);
    if(digest(manifestBytes)!==expectedManifestSha256)fail('PACKAGE_MANIFEST_MISMATCH');
    const manifest=JSON.parse(manifestBytes);
    try{fs.mkdirSync(destination,{mode:0o700});}catch(error){if(error.code==='EEXIST')fail('PACKAGE_OUTPUT_EXISTS');throw error;}
    created=fs.lstatSync(destination);
    const marker=path.join(destination,'.installing');
    const syncDirectory=directory=>{const fd=fs.openSync(directory,fs.constants.O_RDONLY);try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}};
    const markerFd=fs.openSync(marker,fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_EXCL,0o600);
    try{fs.writeFileSync(markerFd,'CHLOQ_INCOMPLETE_CODE_INSTALL\n');fs.fsyncSync(markerFd);}finally{fs.closeSync(markerFd);}
    const markerIdentity=fs.lstatSync(marker);
    syncDirectory(destination);syncDirectory(path.dirname(destination));
    const folders=new Set([destination]);
    for(const item of [...manifest.files,{path:'release-manifest.json',bytes:65536,mode:0o644,sha256:expectedManifestSha256}]) {
      const target=path.join(destination,item.path),parent=path.dirname(target);
      fs.mkdirSync(parent,{recursive:true,mode:0o700});directoryChain(parent);
      const content=regular(path.join(source,item.path),item.bytes,item.mode);
      if(digest(content)!==item.sha256)fail('PACKAGE_HASH_MISMATCH');
      const fd=fs.openSync(target,fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_EXCL|(fs.constants.O_NOFOLLOW??0),item.mode);
      try{fs.writeFileSync(fd,content);fs.fchmodSync(fd,item.mode);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
      let folder=parent;while(contains(destination,folder)){folders.add(folder);if(folder===destination)break;folder=path.dirname(folder);}
    }
    verifyLocalRelease({directory:source,expectedManifestSha256});
    for(const folder of [...folders].sort((a,b)=>b.length-a.length))syncDirectory(folder);
    const installed=verifyLocalRelease({directory:destination,expectedManifestSha256},markerIdentity);
    const current=fs.lstatSync(marker);
    if(current.dev!==markerIdentity.dev||current.ino!==markerIdentity.ino||!current.isFile()||current.nlink!==1)fail('PACKAGE_INVALID');
    fs.unlinkSync(marker);syncDirectory(destination);syncDirectory(path.dirname(destination));
    return {status:'INSTALLED_CODE_ONLY',sourceRevision:verified.sourceRevision,manifestSha256:installed.manifestSha256,
      qualification:'not_performed',started:false,dataMigrated:false};
  }catch(error){
    if(created)try {
      const current=fs.lstatSync(destination);
      if(current.isDirectory()&&!current.isSymbolicLink()&&current.dev===created.dev&&current.ino===created.ino)
        fs.writeFileSync(path.join(destination,'.installing'),'CHLOQ_INCOMPLETE_CODE_INSTALL\n',{flag:'wx',mode:0o600});
    }catch{/* Existing marker or uncertain destination remains untouched. */}
    if(error instanceof PackageError)throw error;fail('PACKAGE_INSTALL_FAILED');
  }
}
