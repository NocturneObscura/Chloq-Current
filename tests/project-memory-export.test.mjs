import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createProjectMemoryStore} from '../backend/projectMemoryStore.js';
import {withPrivateBoundary} from '../backend/privacyBoundary.js';

const note=text=>({text,approved:true,source:{label:'Public export fixture',excerpt:text,reference:'public-fixture'}});
const code=value=>error=>error.code===value&&error.message===value;
function fixture(t){
  const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-project-export-'));
  t.after(()=>fs.rmSync(temporary,{recursive:true,force:true}));
  const root=path.join(temporary,'records');return {temporary,root,store:createProjectMemoryStore({rootDir:root})};
}
const inventory=root=>Object.fromEntries(fs.readdirSync(root).sort().map(name=>[name,{bytes:fs.readFileSync(path.join(root,name)).toString('hex'),mode:fs.statSync(path.join(root,name)).mode}]));

test('captured export preserves one exact project beside a live lease without acquiring authority',async t=>{
  const f=fixture(t),saved=await f.store.put('harbor-demo',note('Public exact 🧠 e\u0301 <source>.'),null);
  await f.store.put('other-demo',note('PUBLIC_UNSELECTED_PROJECT'),null);
  const lease=await f.store.acquireRecallLease();
  const before=inventory(f.root),reader=createProjectMemoryStore({rootDir:f.root});
  await assert.rejects(reader.list('harbor-demo'),code('MEMORY_STORE_BUSY'));
  const captured=await reader.captureProjectExport('harbor-demo');
  assert.equal(captured.kind,'chloq-project-preservation');assert.equal(captured.schemaVersion,1);
  assert.deepEqual(captured.project,saved);assert.equal(captured.sourceHadRecallOwner,true);
  assert.deepEqual(Object.keys(captured.origin).sort(),['nextSequence','schemaVersion','storeId']);
  assert.ok(!JSON.stringify(captured).includes('PUBLIC_UNSELECTED_PROJECT'));assert.ok(!JSON.stringify(captured).includes('other-demo'));
  assert.ok(!JSON.stringify(captured).includes('nonce'));assert.ok(!JSON.stringify(captured).includes(f.root));
  assert.equal(Object.isFrozen(captured.project.notes[0].source),true);
  assert.deepEqual(inventory(f.root),before);lease.assertCurrent();
  await assert.rejects(reader.list('harbor-demo'),code('MEMORY_STORE_BUSY'));
  await lease.release();
});

test('explicit preservation writes an inert private export and refuses reuse as a store',async t=>{
  const {preserveProject}=await import('../backend/projectMemoryExport.js');
  const f=fixture(t),saved=await f.store.put('harbor-demo',note('Public preserved exact.'),null),destinationDir=path.join(f.temporary,'preserved');
  const before=inventory(f.root),receipt=await preserveProject({sourceDir:f.root,projectId:'harbor-demo',destinationDir});
  assert.equal(receipt.status,'PRESERVED');assert.equal(receipt.activated,false);assert.equal(receipt.restored,false);assert.equal(receipt.persistentCopy,true);
  assert.deepEqual(fs.readdirSync(destinationDir),['preserved-project.json']);assert.equal(fs.statSync(destinationDir).mode&0o777,0o700);
  const file=path.join(destinationDir,'preserved-project.json');assert.equal(fs.statSync(file).mode&0o777,0o600);
  assert.deepEqual(JSON.parse(fs.readFileSync(file)).project,saved);assert.deepEqual(inventory(f.root),before);
  await assert.rejects(createProjectMemoryStore({rootDir:destinationDir}).list('harbor-demo'),code('MEMORY_STORAGE_UNSAFE'));
  await assert.rejects(preserveProject({sourceDir:f.root,projectId:'harbor-demo',destinationDir}),code('MEMORY_EXPORT_DESTINATION_UNSAFE'));
  assert.deepEqual(JSON.parse(fs.readFileSync(file)).project,saved);
});

test('unknown recall marker is observed but never opened, copied or removed',async t=>{
  const f=fixture(t),saved=await f.store.put('harbor-demo',note('Public committed fact.'),null);
  fs.writeFileSync(path.join(f.root,'.recall-owner'),'PUBLIC_UNREAD_OWNER_BODY',{mode:0o600});const before=inventory(f.root);
  const filesystem={...fs,openSync(name,...args){assert.notEqual(String(name),path.join(f.root,'.recall-owner'));return fs.openSync(name,...args);}};
  const captured=await createProjectMemoryStore({rootDir:f.root,fs:filesystem}).captureProjectExport('harbor-demo');
  assert.deepEqual(captured.project,saved);assert.ok(!JSON.stringify(captured).includes('PUBLIC_UNREAD_OWNER_BODY'));assert.deepEqual(inventory(f.root),before);
});

for(const name of ['.stage','.mutation-lock'])test('export refuses retained '+name+' without replay or cleanup',async t=>{
  const f=fixture(t);await f.store.put('harbor-demo',note('Public committed.'),null);
  fs.writeFileSync(path.join(f.root,name),name==='.stage'?'PUBLIC_PENDING_STAGE':'1\n',{mode:0o600});const before=inventory(f.root);
  await assert.rejects(f.store.captureProjectExport('harbor-demo'),code('MEMORY_RECOVERY_REQUIRED'));assert.deepEqual(inventory(f.root),before);
});

test('capture refuses changed file content even when its semantic project revision is unchanged',async t=>{
  const f=fixture(t);await f.store.put('harbor-demo',note('Public committed.'),null);let reads=0;
  const filesystem={...fs,readdirSync(name,...args){if(String(name)===f.root&&++reads===2)fs.appendFileSync(path.join(f.root,'project-harbor-demo.json'),' ');return fs.readdirSync(name,...args);}};
  await assert.rejects(createProjectMemoryStore({rootDir:f.root,fs:filesystem}).captureProjectExport('harbor-demo'),code('MEMORY_EXPORT_CHANGED'));
});

for(const changed of ['allocator','marker','root'])test('capture refuses a changed '+changed+' while reading committed data',async t=>{
  const f=fixture(t);await f.store.put('harbor-demo',note('Public committed.'),null);
  fs.writeFileSync(path.join(f.root,'.recall-owner'),'PUBLIC_UNKNOWN_OWNER',{mode:0o600});let reads=0;
  const filesystem={...fs,readdirSync(name,...args){
    if(String(name)===f.root&&++reads===2){
      if(changed==='allocator'){const file=path.join(f.root,'store.json'),data=JSON.parse(fs.readFileSync(file));data.nextSequence++;fs.writeFileSync(file,JSON.stringify(data));}
      if(changed==='marker')fs.appendFileSync(path.join(f.root,'.recall-owner'),'PUBLIC_CHANGED');
      if(changed==='root'){const old=f.root+'-original';fs.renameSync(f.root,old);fs.mkdirSync(f.root,{mode:0o700});for(const entry of fs.readdirSync(old))fs.copyFileSync(path.join(old,entry),path.join(f.root,entry));}
    }
    return fs.readdirSync(name,...args);
  }};
  await assert.rejects(createProjectMemoryStore({rootDir:f.root,fs:filesystem}).captureProjectExport('harbor-demo'),code('MEMORY_EXPORT_CHANGED'));
});

test('private capture refuses before all source filesystem access',async()=>{
  let calls=0;const filesystem=new Proxy(fs,{get(target,name){const value=target[name];return typeof value==='function'?()=>{calls++;throw Error('unexpected filesystem access');}:value;}});
  const store=createProjectMemoryStore({rootDir:'/tmp/public-export-private-no-io',fs:filesystem});
  await assert.rejects(withPrivateBoundary(()=>store.captureProjectExport('harbor-demo')),code('MEMORY_PRIVATE_FORBIDDEN'));assert.equal(calls,0);
});

test('missing or corrupt projects cannot become partial export views',async t=>{
  const f=fixture(t);await f.store.put('harbor-demo',note('Public committed.'),null);
  await assert.rejects(f.store.captureProjectExport('missing-demo'),code('MEMORY_NOTE_NOT_FOUND'));
  const file=path.join(f.root,'project-harbor-demo.json'),record=JSON.parse(fs.readFileSync(file));record.notes[0].source.excerptSha256='0'.repeat(64);fs.writeFileSync(file,JSON.stringify(record));
  await assert.rejects(f.store.captureProjectExport('harbor-demo'),code('MEMORY_STORAGE_CORRUPT'));
});

test('a genuinely abandoned production lease can be preserved by CLI without unblocking the source',async t=>{
  const f=fixture(t),cwd=fileURLToPath(new URL('..',import.meta.url));
  const child=spawnSync(process.execPath,['--input-type=module','-e',`import {createProjectMemoryStore} from './backend/projectMemoryStore.js';const store=createProjectMemoryStore({rootDir:process.env.PUBLIC_RECORDS});await store.put('harbor-demo',{text:'PUBLIC_CHILD_FACT',approved:true,source:{label:'Public child',excerpt:'PUBLIC_CHILD_FACT'}},null);await store.acquireRecallLease();process.exit(0);`],{cwd,env:{...process.env,PUBLIC_RECORDS:f.root},encoding:'utf8',timeout:10000});
  assert.equal(child.status,0,child.stderr);const before=inventory(f.root),saved=JSON.parse(fs.readFileSync(path.join(f.root,'project-harbor-demo.json')));
  await assert.rejects(f.store.list('harbor-demo'),code('MEMORY_STORE_BUSY'));
  const destination=path.join(f.temporary,'cli-export');
  const command=()=>spawnSync(process.execPath,['scripts/preserve_project_memory.mjs','--source-dir',f.root,'--project','harbor-demo','--destination-dir',destination],{cwd,encoding:'utf8',timeout:10000});
  const result=command();assert.equal(result.status,0,result.stderr);const receipt=JSON.parse(result.stdout);assert.equal(receipt.status,'PRESERVED');assert.equal(receipt.sourceHadRecallOwner,true);assert.equal(receipt.activated,false);
  assert.ok(!result.stdout.includes('PUBLIC_CHILD_FACT'));assert.ok(!result.stdout.includes(f.root));assert.ok(!result.stdout.includes('nonce'));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(destination,'preserved-project.json'))).project,saved);assert.deepEqual(inventory(f.root),before);
  await assert.rejects(f.store.list('harbor-demo'),code('MEMORY_STORE_BUSY'));
  const repeated=command();assert.equal(repeated.status,1);assert.equal(JSON.parse(repeated.stdout).code,'MEMORY_EXPORT_DESTINATION_UNSAFE');assert.ok(!repeated.stdout.includes(f.temporary));
});

test('private preservation refuses before source and destination I/O',async()=>{
  const {preserveProject}=await import('../backend/projectMemoryExport.js');let calls=0;
  const filesystem=new Proxy(fs,{get(target,name){const value=target[name];return typeof value==='function'?()=>{calls++;throw Error('PUBLIC_UNEXPECTED_IO');}:value;}});
  await assert.rejects(withPrivateBoundary(()=>preserveProject({sourceDir:'/tmp/public-source',projectId:'harbor-demo',destinationDir:'/tmp/public-destination',fs:filesystem})),code('MEMORY_PRIVATE_FORBIDDEN'));assert.equal(calls,0);
});

test('source validation fails before any destination creation',async t=>{
  const {preserveProject}=await import('../backend/projectMemoryExport.js'),f=fixture(t),destinationDir=path.join(f.temporary,'no-output');
  await assert.rejects(preserveProject({sourceDir:f.root,projectId:'harbor-demo',destinationDir}),code('MEMORY_NOTE_NOT_FOUND'));assert.equal(fs.existsSync(destinationDir),false);
});

test('destinations cannot overlap memory, source/Git, credentials, models or symlink ancestors',async t=>{
  const {preserveProject}=await import('../backend/projectMemoryExport.js'),f=fixture(t);await f.store.put('harbor-demo',note('Public fact.'),null);
  const credentials=process.env.CHLOQ_KEYSTORE_DIR||path.join(os.homedir(),'.chloq'),models=process.env.CHLOQ_MODEL_DIR||fileURLToPath(new URL('../models',import.meta.url));
  for(const destinationDir of [f.root,path.join(f.root,'nested'),f.temporary,fileURLToPath(new URL('../no-export-here',import.meta.url)),path.join(credentials,'no-export-here'),path.join(models,'no-export-here')])
    await assert.rejects(preserveProject({sourceDir:f.root,projectId:'harbor-demo',destinationDir}),code('MEMORY_EXPORT_DESTINATION_UNSAFE'));
  const alias=path.join(f.temporary,'alias');fs.symlinkSync(f.temporary,alias);
  await assert.rejects(preserveProject({sourceDir:f.root,projectId:'harbor-demo',destinationDir:path.join(alias,'no-export-here')}),code('MEMORY_EXPORT_DESTINATION_UNSAFE'));
  const gitParent=path.join(f.temporary,'git-parent');fs.mkdirSync(gitParent);fs.writeFileSync(path.join(gitParent,'.git'),'public-marker');
  await assert.rejects(preserveProject({sourceDir:f.root,projectId:'harbor-demo',destinationDir:path.join(gitParent,'no-export-here')}),code('MEMORY_EXPORT_DESTINATION_UNSAFE'));
  assert.equal(fs.existsSync(path.join(f.temporary,'no-export-here')),false);
});

test('preserving one project cannot disable a different memory store by nesting output inside it',async t=>{
  const {preserveProject}=await import('../backend/projectMemoryExport.js'),f=fixture(t);await f.store.put('harbor-demo',note('Public first project.'),null);
  const siblingRoot=path.join(f.temporary,'sibling-records'),sibling=createProjectMemoryStore({rootDir:siblingRoot}),saved=await sibling.put('other-demo',note('Public sibling project.'),null);
  const before=inventory(siblingRoot),destinationDir=path.join(siblingRoot,'copy');
  await assert.rejects(preserveProject({sourceDir:f.root,projectId:'harbor-demo',destinationDir}),code('MEMORY_EXPORT_DESTINATION_UNSAFE'));
  assert.equal(fs.existsSync(destinationDir),false);assert.deepEqual(inventory(siblingRoot),before);assert.deepEqual(await sibling.list('other-demo'),saved);
});

for(const sentinel of ['store.json','.recall-owner','.mutation-lock','.stage'])test('destination ancestry marker '+sentinel+' refuses without opening its body',async t=>{
  const {preserveProject}=await import('../backend/projectMemoryExport.js'),f=fixture(t);await f.store.put('harbor-demo',note('Public source.'),null);
  const parent=path.join(f.temporary,'interrupted'),marker=path.join(parent,sentinel),destinationDir=path.join(parent,'copy');fs.mkdirSync(parent,{mode:0o700});fs.writeFileSync(marker,'PUBLIC_UNREAD_MARKER',{mode:0o600});
  const filesystem={...fs,openSync(name,...args){assert.notEqual(String(name),marker);return fs.openSync(name,...args);}};
  await assert.rejects(preserveProject({sourceDir:f.root,projectId:'harbor-demo',destinationDir,fs:filesystem}),code('MEMORY_EXPORT_DESTINATION_UNSAFE'));
  assert.deepEqual(fs.readdirSync(parent),[sentinel]);assert.equal(fs.readFileSync(marker,'utf8'),'PUBLIC_UNREAD_MARKER');
});

test('configured empty and default memory roots are protected before any source or destination I/O',async t=>{
  const {preserveProject}=await import('../backend/projectMemoryExport.js'),f=fixture(t),previous=process.env.CHLOQ_PROJECT_MEMORY_DIR;
  const configured=path.join(f.temporary,'configured-records');let calls=0;
  const filesystem=new Proxy(fs,{get(target,name){const value=target[name];return typeof value==='function'?()=>{calls++;throw Error('PUBLIC_UNEXPECTED_IO');}:value;}});
  try {
    process.env.CHLOQ_PROJECT_MEMORY_DIR=configured;
    for(const root of [configured,path.join(os.homedir(),'.local','share','chloq','project-memory')])
      await assert.rejects(preserveProject({sourceDir:f.root,projectId:'harbor-demo',destinationDir:path.join(root,'copy'),fs:filesystem}),code('MEMORY_EXPORT_DESTINATION_UNSAFE'));
    assert.equal(calls,0);
  } finally {if(previous===undefined)delete process.env.CHLOQ_PROJECT_MEMORY_DIR;else process.env.CHLOQ_PROJECT_MEMORY_DIR=previous;}
});

test('an unreadable destination ancestry marker is never interpreted as absent',async t=>{
  const {preserveProject}=await import('../backend/projectMemoryExport.js'),f=fixture(t);await f.store.put('harbor-demo',note('Public source.'),null);
  for(const errorCode of ['EACCES','EIO']) {
    const parent=path.join(f.temporary,errorCode),destinationDir=path.join(parent,'copy');fs.mkdirSync(parent,{mode:0o700});
    const filesystem={...fs,lstatSync(name,...args){if(String(name)===path.join(parent,'store.json'))throw Object.assign(Error('PUBLIC_UNREAD_MARKER_PATH'),{code:errorCode});return fs.lstatSync(name,...args);}};
    await assert.rejects(preserveProject({sourceDir:f.root,projectId:'harbor-demo',destinationDir,fs:filesystem}),code('MEMORY_EXPORT_DESTINATION_UNSAFE'));
    assert.deepEqual(fs.readdirSync(parent),[]);
  }
});

test('nonregular and dangling ancestry markers are preserved and refused without following them',async t=>{
  const {preserveProject}=await import('../backend/projectMemoryExport.js'),f=fixture(t);await f.store.put('harbor-demo',note('Public source.'),null);
  for(const kind of ['directory','dangling-symlink']) {
    const parent=path.join(f.temporary,kind),marker=path.join(parent,'store.json'),destinationDir=path.join(parent,'copy');fs.mkdirSync(parent,{mode:0o700});
    if(kind==='directory')fs.mkdirSync(marker,{mode:0o700});else fs.symlinkSync('PUBLIC_NONEXISTENT_TARGET',marker);
    await assert.rejects(preserveProject({sourceDir:f.root,projectId:'harbor-demo',destinationDir}),code('MEMORY_EXPORT_DESTINATION_UNSAFE'));
    assert.deepEqual(fs.readdirSync(parent),['store.json']);assert.equal(fs.lstatSync(marker).isSymbolicLink(),kind==='dangling-symlink');
  }
});

test('a valid existing source with a control character in its path remains preservable',async t=>{
  const {preserveProject}=await import('../backend/projectMemoryExport.js'),f=fixture(t),sourceDir=path.join(f.temporary,'legacy-records\npublic');
  const store=createProjectMemoryStore({rootDir:sourceDir});await store.put('harbor-demo',note('Public supported legacy path.'),null);
  const result=await preserveProject({sourceDir,projectId:'harbor-demo',destinationDir:path.join(f.temporary,'safe-copy')});assert.equal(result.status,'PRESERVED');
});

for(const phase of ['write','file-sync','directory-sync','rename','close'])test('failed output '+phase+' retains private partial evidence and never reports preservation',async t=>{
  const {preserveProject}=await import('../backend/projectMemoryExport.js'),f=fixture(t);await f.store.put('harbor-demo',note('PUBLIC_RETAINED_COPY_TEXT'),null);
  const destinationDir=path.join(f.temporary,'partial'),before=inventory(f.root),outputs=new Set();let fired=false;
  const filesystem={...fs,
    openSync(name,...args){const fd=fs.openSync(name,...args);if(String(name).endsWith('preserved-project.partial'))outputs.add(fd);return fd;},
    writeFileSync(fd,data,...args){if(phase==='write'&&outputs.has(fd)&&!fired){fired=true;fs.writeFileSync(fd,data.subarray(0,16));throw Error('PUBLIC_RAW_OUTPUT_FAULT');}return fs.writeFileSync(fd,data,...args);},
    fsyncSync(fd){if(!fired&&((phase==='file-sync'&&outputs.has(fd))||(phase==='directory-sync'&&fs.existsSync(destinationDir)&&fs.fstatSync(fd).isDirectory()))){fired=true;throw Error('PUBLIC_RAW_OUTPUT_FAULT');}return fs.fsyncSync(fd);},
    renameSync(from,to){if(phase==='rename'&&String(from).endsWith('preserved-project.partial')&&!fired){fired=true;throw Error('PUBLIC_RAW_OUTPUT_FAULT');}return fs.renameSync(from,to);},
    closeSync(fd){if(phase==='close'&&outputs.has(fd)&&!fired){fired=true;fs.closeSync(fd);throw Error('PUBLIC_RAW_OUTPUT_FAULT');}return fs.closeSync(fd);}
  };
  await assert.rejects(preserveProject({sourceDir:f.root,projectId:'harbor-demo',destinationDir,fs:filesystem}),error=>code('MEMORY_EXPORT_INCOMPLETE')(error)&&error.outputMayContainCopy===true);
  assert.equal(fired,true);assert.deepEqual(inventory(f.root),before);assert.equal(fs.statSync(destinationDir).mode&0o777,0o700);
  for(const file of fs.readdirSync(destinationDir))assert.equal(fs.statSync(path.join(destinationDir,file)).mode&0o777,0o600);
  assert.ok(fs.readdirSync(destinationDir).length>0);
});

test('simultaneous exports cannot overwrite or consume each other\'s output',async t=>{
  const {preserveProject}=await import('../backend/projectMemoryExport.js'),f=fixture(t),saved=await f.store.put('harbor-demo',note('Public once.'),null),destinationDir=path.join(f.temporary,'once');
  const args={sourceDir:f.root,projectId:'harbor-demo',destinationDir},results=await Promise.allSettled([preserveProject(args),preserveProject(args)]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(results.filter(r=>r.status==='rejected'&&r.reason.code==='MEMORY_EXPORT_DESTINATION_UNSAFE').length,1);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(destinationDir,'preserved-project.json'))).project,saved);
});

for(const race of ['directory-mode','file-replacement','in-place-write','extra-entry'])test('publication refuses a destination '+race+' race',async t=>{
  const {preserveProject}=await import('../backend/projectMemoryExport.js'),f=fixture(t);await f.store.put('harbor-demo',note('Public fact.'),null);
  const destinationDir=path.join(f.temporary,'changed');
  const filesystem={...fs,renameSync(from,to){fs.renameSync(from,to);
    if(race==='directory-mode')fs.chmodSync(destinationDir,0o755);
    if(race==='file-replacement'){fs.renameSync(to,path.join(f.temporary,'original-public-copy'));fs.writeFileSync(to,'PUBLIC_REPLACEMENT',{mode:0o600});}
    if(race==='in-place-write')fs.writeFileSync(to,'X'.repeat(fs.statSync(to).size));
    if(race==='extra-entry')fs.writeFileSync(path.join(destinationDir,'PUBLIC_UNEXPECTED'),'public',{mode:0o600});
  }};
  await assert.rejects(preserveProject({sourceDir:f.root,projectId:'harbor-demo',destinationDir,fs:filesystem}),error=>code('MEMORY_EXPORT_INCOMPLETE')(error)&&error.outputMayContainCopy===true);
});

test('a same-inode same-size changed export cannot pass on a coarse-timestamp filesystem',async t=>{
  const {preserveProject}=await import('../backend/projectMemoryExport.js'),f=fixture(t);await f.store.put('harbor-demo',note('Public fact.'),null);
  const destinationDir=path.join(f.temporary,'coarse'),outputs=new Set(),coarse=stat=>Object.assign(Object.create(Object.getPrototypeOf(stat)),stat,{mtimeNs:1n,ctimeNs:1n});
  const filesystem={...fs,
    openSync(name,...args){const fd=fs.openSync(name,...args);if(String(name).endsWith('preserved-project.partial'))outputs.add(fd);return fd;},
    fstatSync(fd,...args){const stat=fs.fstatSync(fd,...args);return outputs.has(fd)&&typeof stat.mtimeNs==='bigint'?coarse(stat):stat;},
    lstatSync(name,...args){const stat=fs.lstatSync(name,...args);return String(name).startsWith(destinationDir+path.sep)&&typeof stat.mtimeNs==='bigint'?coarse(stat):stat;},
    renameSync(from,to){fs.renameSync(from,to);fs.writeFileSync(to,'X'.repeat(fs.statSync(to).size));}
  };
  await assert.rejects(preserveProject({sourceDir:f.root,projectId:'harbor-demo',destinationDir,fs:filesystem}),code('MEMORY_EXPORT_INCOMPLETE'));
});
