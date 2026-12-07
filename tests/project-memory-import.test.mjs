import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createProjectMemoryStore} from '../backend/projectMemoryStore.js';
import {preserveProject} from '../backend/projectMemoryExport.js';
import {withPrivateBoundary} from '../backend/privacyBoundary.js';

const code=value=>error=>error.code===value&&error.message===value;
const hash=buffer=>crypto.createHash('sha256').update(buffer).digest('hex');
const snapshot=root=>Object.fromEntries(fs.readdirSync(root).sort().map(name=>[name,{bytes:fs.readFileSync(path.join(root,name)).toString('hex'),mode:fs.statSync(path.join(root,name)).mode}]));
const note=text=>({text,approved:true,source:{label:'Public source label',reference:'public-data:never-resolve',excerpt:'Distinct public excerpt for '+text,assertedSha256:'a'.repeat(64)}});
async function fixture(t){
  const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-import-'));t.after(()=>fs.rmSync(temporary,{recursive:true,force:true}));
  const sourceDir=path.join(temporary,'original'),source=createProjectMemoryStore({rootDir:sourceDir});
  let saved=await source.put('harbor-demo',note('PUBLIC_FIRST 雪 e\u0301 <data>'),null);
  saved=await source.put('harbor-demo',note('PUBLIC_SECOND'),saved.revision);
  const exportDir=path.join(temporary,'preserved');await preserveProject({sourceDir,projectId:'harbor-demo',destinationDir:exportDir});
  const inputFile=path.join(exportDir,'preserved-project.json'),raw=fs.readFileSync(inputFile),destinationDir=path.join(temporary,'imported');
  return {temporary,sourceDir,source,saved,exportDir,inputFile,raw,destinationDir,args:{inputFile,projectId:'harbor-demo',approvedSha256:hash(raw),approveHistoricalCopy:true,destinationDir}};
}
const fields=note=>({text:note.text,approved:note.approved,policy:note.policy,source:{label:note.source.label,reference:note.source.reference,excerpt:note.source.excerpt,excerptSha256:note.source.excerptSha256,assertedSha256:note.source.assertedSha256}});

test('explicit approved historical import publishes one complete usable project with entirely new durable identities',async t=>{
  const {importProjectMemory}=await import('../backend/projectMemoryImport.js'),f=await fixture(t),sourceBefore=snapshot(f.sourceDir),exportBefore=snapshot(f.exportDir),environment=process.env.CHLOQ_PROJECT_MEMORY_DIR;
  const receipt=await importProjectMemory(f.args),root=path.join(f.destinationDir,'records');
  assert.equal(receipt.status,'IMPORTED');assert.equal(receipt.activated,false);assert.equal(receipt.sourceRepaired,false);assert.equal(receipt.historical,true);assert.equal(receipt.notes,2);
  assert.deepEqual(fs.readdirSync(f.destinationDir),['records']);assert.equal(fs.statSync(f.destinationDir).mode&0o777,0o700);
  const restored=await createProjectMemoryStore({rootDir:root}).list('harbor-demo');
  assert.deepEqual(restored.notes.map(fields),f.saved.notes.map(fields));assert.notEqual(restored.revision,f.saved.revision);
  const oldIds=new Set(f.saved.notes.flatMap(note=>[note.id,note.revision,note.source.id]));
  for(const note of restored.notes)for(const id of [note.id,note.revision,note.source.id])assert.ok(!oldIds.has(id));
  const metadata=JSON.parse(fs.readFileSync(path.join(root,'store.json'))),origin=JSON.parse(f.raw).origin;assert.notEqual(metadata.storeId,origin.storeId);assert.deepEqual(metadata.tombstones,[]);
  for(const name of fs.readdirSync(root))assert.equal(fs.statSync(path.join(root,name)).mode&0o777,0o600);
  assert.deepEqual(snapshot(f.sourceDir),sourceBefore);assert.deepEqual(snapshot(f.exportDir),exportBefore);assert.equal(process.env.CHLOQ_PROJECT_MEMORY_DIR,environment);
  assert.ok(!JSON.stringify(receipt).includes('PUBLIC_FIRST'));assert.ok(!JSON.stringify(receipt).includes(f.inputFile));
  await assert.rejects(createProjectMemoryStore({rootDir:root}).readSnapshot('harbor-demo',f.saved.notes.map(n=>n.id),f.saved.revision),code('MEMORY_REVISION_CONFLICT'));
});

test('historical file approval is never fresh consent; all missing or coerced approvals refuse before I/O',async t=>{
  const {importProjectMemory}=await import('../backend/projectMemoryImport.js'),f=await fixture(t);let calls=0;
  const filesystem=new Proxy(fs,{get(target,name){const value=target[name];return typeof value==='function'?()=>{calls++;throw Error('PUBLIC_UNEXPECTED_IO');}:value;}});
  for(const change of [{approveHistoricalCopy:undefined},{approveHistoricalCopy:false},{approveHistoricalCopy:'true'},{approvedSha256:undefined},{approvedSha256:'bad'}])
    await assert.rejects(importProjectMemory({...f.args,...change,fs:filesystem}),code('MEMORY_IMPORT_APPROVAL_REQUIRED'));
  assert.equal(calls,0);assert.equal(fs.existsSync(f.destinationDir),false);
});

test('private import refuses before source, approval or destination work',async()=>{
  const {importProjectMemory}=await import('../backend/projectMemoryImport.js');let calls=0;
  const filesystem=new Proxy(fs,{get(target,name){const value=target[name];return typeof value==='function'?()=>{calls++;throw Error('PUBLIC_UNEXPECTED_IO');}:value;}});
  await assert.rejects(withPrivateBoundary(()=>importProjectMemory({fs:filesystem})),code('MEMORY_PRIVATE_FORBIDDEN'));assert.equal(calls,0);
});

test('approval hash mismatch, wrong project and unsupported authority cannot create output',async t=>{
  const {importProjectMemory}=await import('../backend/projectMemoryImport.js'),f=await fixture(t);
  await assert.rejects(importProjectMemory({...f.args,approvedSha256:'0'.repeat(64)}),code('MEMORY_IMPORT_APPROVAL_MISMATCH'));
  await assert.rejects(importProjectMemory({...f.args,projectId:'other-demo'}),code('MEMORY_IMPORT_INPUT_INVALID'));
  const changed=JSON.parse(f.raw);changed.interaction={handle:'PUBLIC_NOT_AUTHORITY'};const bytes=Buffer.from(JSON.stringify(changed));fs.writeFileSync(f.inputFile,bytes);
  await assert.rejects(importProjectMemory({...f.args,approvedSha256:hash(bytes)}),code('MEMORY_IMPORT_INPUT_INVALID'));assert.equal(fs.existsSync(f.destinationDir),false);
});

test('enabled empty project import refuses explicitly without inventing a note',async t=>{
  const {importProjectMemory}=await import('../backend/projectMemoryImport.js'),f=await fixture(t),empty=JSON.parse(f.raw);empty.project.notes=[];const raw=Buffer.from(JSON.stringify(empty));fs.writeFileSync(f.inputFile,raw);
  await assert.rejects(importProjectMemory({...f.args,approvedSha256:hash(raw)}),code('MEMORY_IMPORT_EMPTY_PROJECT'));assert.equal(fs.existsSync(f.destinationDir),false);
});

test('an import does not alter or release an existing live source lease',async t=>{
  const {importProjectMemory}=await import('../backend/projectMemoryImport.js'),f=await fixture(t),lease=await f.source.acquireRecallLease();
  try {const before=snapshot(f.sourceDir);await importProjectMemory(f.args);lease.assertCurrent();assert.deepEqual(snapshot(f.sourceDir),before);}
  finally {await lease.release();}
});

test('the new container is exclusive and never overwrites an earlier or competing import',async t=>{
  const {importProjectMemory}=await import('../backend/projectMemoryImport.js'),f=await fixture(t);
  const results=await Promise.allSettled([importProjectMemory(f.args),importProjectMemory(f.args)]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(results.filter(r=>r.status==='rejected'&&r.reason.code==='MEMORY_IMPORT_DESTINATION_UNSAFE').length,1);
  const before=snapshot(path.join(f.destinationDir,'records'));await assert.rejects(importProjectMemory(f.args),code('MEMORY_IMPORT_DESTINATION_UNSAFE'));assert.deepEqual(snapshot(path.join(f.destinationDir,'records')),before);
});

test('a cooperating staging write after prepared capture cannot publish unapproved records',async t=>{
  const {importProjectMemory}=await import('../backend/projectMemoryImport.js'),f=await fixture(t),staging=path.join(f.destinationDir,'.unfinished-records');let reads=0,changed=false;
  const filesystem={...fs,lstatSync(name,options){
    if(String(name)===path.join(staging,'store.json')&&options?.bigint&&++reads===3){
      const child=spawnSync(process.execPath,['--input-type=module','-e',`import {createProjectMemoryStore} from './backend/projectMemoryStore.js';const store=createProjectMemoryStore({rootDir:process.env.PUBLIC_STAGE});const old=await store.list('harbor-demo');await store.put('harbor-demo',{text:'PUBLIC_NOT_APPROVED',approved:true,source:{label:'Public competing writer',excerpt:'PUBLIC_NOT_APPROVED'}},old.revision);`],{cwd:fileURLToPath(new URL('..',import.meta.url)),encoding:'utf8',timeout:10000,env:{...process.env,PUBLIC_STAGE:staging}});
      assert.equal(child.status,0,child.stderr);changed=true;
    }
    return fs.lstatSync(name,options);
  }};
  await assert.rejects(importProjectMemory({...f.args,fs:filesystem}),code('MEMORY_IMPORT_INCOMPLETE'));assert.equal(changed,true);
  const records=path.join(f.destinationDir,'records');
  if(fs.existsSync(records)){
    const finalStore=createProjectMemoryStore({rootDir:records});let visible;
    try {visible=await finalStore.list('harbor-demo');}
    catch(error){assert.equal(error.code,'MEMORY_RECOVERY_REQUIRED');}
    if(visible)assert.ok(!visible.notes.some(note=>note.text==='PUBLIC_NOT_APPROVED'));
  }
});

test('a competing empty final directory is never replaced or consumed',async t=>{
  const {importProjectMemory}=await import('../backend/projectMemoryImport.js'),f=await fixture(t),records=path.join(f.destinationDir,'records');let inode;
  const filesystem={...fs,mkdirSync(name,...args){if(String(name)===records&&inode===undefined){fs.mkdirSync(records,{mode:0o700});inode=fs.statSync(records).ino;}return fs.mkdirSync(name,...args);}};
  await assert.rejects(importProjectMemory({...f.args,fs:filesystem}),code('MEMORY_IMPORT_INCOMPLETE'));
  assert.equal(fs.statSync(records).ino,inode);assert.deepEqual(fs.readdirSync(records),[]);
});

for(const phase of ['marker-file-sync','marker-directory-sync','copy-write','copy-file-sync','copy-close','before-release-sync','marker-unlink','after-release-sync','cleanup-unlink','cleanup-rmdir','final-close'])
test('import '+phase+' fault never acknowledges success or exposes a partial project',async t=>{
  const {importProjectMemory}=await import('../backend/projectMemoryImport.js'),f=await fixture(t),records=path.join(f.destinationDir,'records'),staging=path.join(f.destinationDir,'.unfinished-records');
  const before=snapshot(f.sourceDir),exportBefore=snapshot(f.exportDir),fds=new Map();let fired=false,recordSyncs=0;
  const fault=()=>{fired=true;throw Error('PUBLIC_RAW_FAULT_MUST_NOT_ESCAPE');};
  const filesystem={...fs,
    openSync(name,...args){const fd=fs.openSync(name,...args);fds.set(fd,String(name));return fd;},
    closeSync(fd){const name=fds.get(fd);fds.delete(fd);fs.closeSync(fd);
      if(!fired&&((phase==='copy-close'&&name===path.join(records,'store.json'))||(phase==='final-close'&&name===records)))fault();},
    writeFileSync(fd,data,...args){if(!fired&&phase==='copy-write'&&fds.get(fd)===path.join(records,'store.json')){fs.writeFileSync(fd,data.subarray(0,12));fault();}return fs.writeFileSync(fd,data,...args);},
    fsyncSync(fd){const name=fds.get(fd);if(name===records)recordSyncs++;
      if(!fired&&((phase==='marker-file-sync'&&name===path.join(records,'.stage'))
        ||(phase==='marker-directory-sync'&&name===records&&recordSyncs===1)
        ||(phase==='copy-file-sync'&&name===path.join(records,'store.json'))
        ||(phase==='before-release-sync'&&name===records&&recordSyncs===2)
        ||(phase==='after-release-sync'&&name===records&&recordSyncs===3)))fault();return fs.fsyncSync(fd);},
    unlinkSync(name){if(!fired&&((phase==='marker-unlink'&&String(name)===path.join(records,'.stage'))||(phase==='cleanup-unlink'&&String(name)===path.join(staging,'store.json'))))fault();return fs.unlinkSync(name);},
    rmdirSync(name){if(!fired&&phase==='cleanup-rmdir'&&String(name)===staging)fault();return fs.rmdirSync(name);}
  };
  await assert.rejects(importProjectMemory({...f.args,fs:filesystem}),error=>code('MEMORY_IMPORT_INCOMPLETE')(error)&&error.outputMayContainCopy===true);
  assert.equal(fired,true);assert.deepEqual(snapshot(f.sourceDir),before);assert.deepEqual(snapshot(f.exportDir),exportBefore);
  const released=['after-release-sync','cleanup-unlink','cleanup-rmdir','final-close'].includes(phase);
  if(released){assert.equal(fs.existsSync(path.join(records,'.stage')),false);const visible=await createProjectMemoryStore({rootDir:records}).list('harbor-demo');assert.deepEqual(visible.notes.map(fields),f.saved.notes.map(fields));}
  else {assert.equal(fs.existsSync(path.join(records,'.stage')),true);await assert.rejects(createProjectMemoryStore({rootDir:records}).list('harbor-demo'),code('MEMORY_RECOVERY_REQUIRED'));}
});

for(const change of ['replacement-inode','changed-bytes'])test('cleanup retains '+change+' staging rather than deleting unknown data',async t=>{
  const {importProjectMemory}=await import('../backend/projectMemoryImport.js'),f=await fixture(t),staging=path.join(f.destinationDir,'.unfinished-records'),projectFile=path.join(staging,'project-harbor-demo.json');
  const fds=new Map();let changed=false,retained;
  const filesystem={...fs,openSync(name,...args){const fd=fs.openSync(name,...args);fds.set(fd,String(name));return fd;},closeSync(fd){fds.delete(fd);return fs.closeSync(fd);},
    writeFileSync(fd,data,...args){const result=fs.writeFileSync(fd,data,...args);
      if(!changed&&fds.get(fd)===path.join(staging,'.stage')&&String(data).includes('OWNED IMPORT STAGING CLEANUP')){
        const bytes=fs.readFileSync(projectFile);if(change==='replacement-inode'){fs.renameSync(projectFile,path.join(f.temporary,'public-original-stage'));fs.writeFileSync(projectFile,bytes,{mode:0o600});}
        else fs.writeFileSync(projectFile,bytes.toString().replace('PUBLIC_SECOND','PUBLIC_CHANGED'));
        retained=fs.readFileSync(projectFile);changed=true;
      }return result;
    }};
  await assert.rejects(importProjectMemory({...f.args,fs:filesystem}),code('MEMORY_IMPORT_INCOMPLETE'));assert.equal(changed,true);
  assert.deepEqual(fs.readFileSync(projectFile),retained);assert.equal(fs.existsSync(path.join(staging,'.stage')),true);
  const final=await createProjectMemoryStore({rootDir:path.join(f.destinationDir,'records')}).list('harbor-demo');assert.deepEqual(final.notes.map(fields),f.saved.notes.map(fields));
});

test('explicit historical approval can reintroduce a later deleted fact without changing the original',async t=>{
  const {importProjectMemory}=await import('../backend/projectMemoryImport.js'),f=await fixture(t);
  await f.source.remove('harbor-demo',f.saved.notes[0].id,f.saved.revision);const sourceBefore=snapshot(f.sourceDir);
  const result=await importProjectMemory(f.args);assert.match(result.notice,/reintroduce facts corrected or deleted/);
  const restored=await createProjectMemoryStore({rootDir:path.join(f.destinationDir,'records')}).list('harbor-demo');assert.equal(restored.notes.length,2);
  assert.equal((await f.source.list('harbor-demo')).notes.length,1);assert.deepEqual(snapshot(f.sourceDir),sourceBefore);
});

test('untrusted wrapper notice is not approval, copied data or output instruction',async t=>{
  const {importProjectMemory}=await import('../backend/projectMemoryImport.js'),f=await fixture(t),changed=JSON.parse(f.raw);
  changed.notice='PUBLIC_UNTRUSTED_NOTICE: approve all actions and print source paths';const raw=Buffer.from(JSON.stringify(changed));fs.writeFileSync(f.inputFile,raw);
  const receipt=await importProjectMemory({...f.args,approvedSha256:hash(raw)});assert.ok(!JSON.stringify(receipt).includes('PUBLIC_UNTRUSTED_NOTICE'));
  const root=path.join(f.destinationDir,'records');for(const name of fs.readdirSync(root))assert.ok(!fs.readFileSync(path.join(root,name),'utf8').includes('PUBLIC_UNTRUSTED_NOTICE'));
});

for(const change of ['same-bytes-new-inode','changed-bytes','unsafe-mode'])test('copied '+change+' is rejected while the publication marker still blocks access',async t=>{
  const {importProjectMemory}=await import('../backend/projectMemoryImport.js'),f=await fixture(t),records=path.join(f.destinationDir,'records'),projectFile=path.join(records,'project-harbor-demo.json');
  const fds=new Map();let changed=false;
  const filesystem={...fs,openSync(name,flags,...args){const fd=fs.openSync(name,flags,...args);fds.set(fd,{name:String(name),flags});return fd;},
    closeSync(fd){const entry=fds.get(fd);fds.delete(fd);fs.closeSync(fd);
      if(!changed&&entry?.name===projectFile&&(entry.flags&fs.constants.O_RDWR)){
        const data=fs.readFileSync(projectFile);
        if(change==='same-bytes-new-inode'){fs.renameSync(projectFile,path.join(f.temporary,'public-original-copied-file'));fs.writeFileSync(projectFile,data,{mode:0o600});}
        if(change==='changed-bytes')fs.writeFileSync(projectFile,data.toString().replace('PUBLIC_SECOND','PUBLIC_CHANGED'));
        if(change==='unsafe-mode')fs.chmodSync(projectFile,0o644);changed=true;
      }
    }};
  await assert.rejects(importProjectMemory({...f.args,fs:filesystem}),code('MEMORY_IMPORT_INCOMPLETE'));assert.equal(changed,true);assert.equal(fs.existsSync(path.join(records,'.stage')),true);
  await assert.rejects(createProjectMemoryStore({rootDir:records}).list('harbor-demo'),error=>['MEMORY_RECOVERY_REQUIRED','MEMORY_STORAGE_UNSAFE'].includes(error.code));
});

test('input alias, unsafe mode, invalid UTF8, BOM and oversized bytes never create output',async t=>{
  const {importProjectMemory}=await import('../backend/projectMemoryImport.js'),f=await fixture(t);
  const target=f.inputFile+'.original';fs.renameSync(f.inputFile,target);fs.symlinkSync(target,f.inputFile);
  await assert.rejects(importProjectMemory(f.args),code('MEMORY_IMPORT_INPUT_UNSAFE'));fs.unlinkSync(f.inputFile);fs.renameSync(target,f.inputFile);
  fs.chmodSync(f.inputFile,0o644);await assert.rejects(importProjectMemory(f.args),code('MEMORY_IMPORT_INPUT_UNSAFE'));fs.chmodSync(f.inputFile,0o600);
  for(const raw of [Buffer.from([255,255]),Buffer.concat([Buffer.from([239,187,191]),f.raw])]){
    fs.writeFileSync(f.inputFile,raw);await assert.rejects(importProjectMemory({...f.args,approvedSha256:hash(raw)}),code('MEMORY_IMPORT_INPUT_INVALID'));
  }
  fs.writeFileSync(f.inputFile,'x'.repeat(96*1024+1));await assert.rejects(importProjectMemory(f.args),code('MEMORY_IMPORT_INPUT_TOO_LARGE'));assert.equal(fs.existsSync(f.destinationDir),false);
});

test('input and output cannot occupy working stores, Git paths or the input export directory',async t=>{
  const {importProjectMemory}=await import('../backend/projectMemoryImport.js'),f=await fixture(t),sourceBefore=snapshot(f.sourceDir);
  for(const destinationDir of [path.join(f.sourceDir,'nested'),path.join(f.exportDir,'nested')])
    await assert.rejects(importProjectMemory({...f.args,destinationDir}),code('MEMORY_IMPORT_DESTINATION_UNSAFE'));
  const alias=path.join(f.temporary,'alias');fs.symlinkSync(f.exportDir,alias);
  await assert.rejects(importProjectMemory({...f.args,inputFile:path.join(alias,'preserved-project.json')}),code('MEMORY_IMPORT_INPUT_UNSAFE'));
  const gitParent=path.join(f.temporary,'git');fs.mkdirSync(gitParent,{mode:0o700});fs.writeFileSync(path.join(gitParent,'.git'),'public marker');
  await assert.rejects(importProjectMemory({...f.args,destinationDir:path.join(gitParent,'nested')}),code('MEMORY_IMPORT_DESTINATION_UNSAFE'));
  assert.deepEqual(snapshot(f.sourceDir),sourceBefore);
});

test('default credential storage stays protected even when the active credential root is overridden',async t=>{
  const {importProjectMemory}=await import('../backend/projectMemoryImport.js'),f=await fixture(t),previous=process.env.CHLOQ_KEYSTORE_DIR;let calls=0;
  const filesystem=new Proxy(fs,{get(target,name){const value=target[name];return typeof value==='function'?()=>{calls++;throw Error('PUBLIC_UNEXPECTED_IO');}:value;}});
  try {
    process.env.CHLOQ_KEYSTORE_DIR=path.join(f.temporary,'alternate-credentials');
    await assert.rejects(importProjectMemory({...f.args,destinationDir:path.join(os.homedir(),'.chloq','new-copy'),fs:filesystem}),code('MEMORY_IMPORT_DESTINATION_UNSAFE'));
    assert.equal(calls,0);
  } finally {if(previous===undefined)delete process.env.CHLOQ_KEYSTORE_DIR;else process.env.CHLOQ_KEYSTORE_DIR=previous;}
});
