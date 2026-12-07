import nativeFs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {isPrivateExecution} from './privacyBoundary.js';
import {createProjectMemoryStore} from './projectMemoryStore.js';
import {MemoryStoreError,limits,validProject,validMetadata,validateProject,validateProjectPreservation} from './projectMemorySchema.js';
import {normalizeMemoryDataPath,assertMemoryDataAncestors} from './projectMemoryPaths.js';

export const importNotice='This creates an independently retained historical copy and can reintroduce facts corrected or deleted after export. It does not repair or activate the original store. Incomplete operations may retain unfinished staging or complete records; deleting records does not delete other retained copies.';
const error=(code,status=400)=>Object.assign(new MemoryStoreError(code),{status});
const fail=(code,status)=>{throw error(code,status);};
const same=(a,b)=>a&&b&&a.dev===b.dev&&a.ino===b.ino;
const stable=(a,b)=>same(a,b)&&['mode','nlink','size','mtimeNs','ctimeNs'].every(key=>a[key]===b[key]);
const regular=entry=>entry?.isFile()&&!entry.isSymbolicLink()&&entry.nlink===1n&&(entry.mode&0o077n)===0n;
const freeze=value=>{if(value&&typeof value==='object'){for(const child of Object.values(value))freeze(child);Object.freeze(value);}return value;};
const noteData=note=>({text:note.text,approved:note.approved,policy:note.policy,source:{label:note.source.label,
  reference:note.source.reference,excerpt:note.source.excerpt,excerptSha256:note.source.excerptSha256,
  ...(note.source.assertedSha256===undefined?{}:{assertedSha256:note.source.assertedSha256})}});

// Bounded retained bytes only. A failing close cannot acknowledge capture.
function readPrivateFile(file,maximum,fs) {
  let fd,result,problem;
  try {
    const named=fs.lstatSync(file,{bigint:true});
    if(!regular(named))fail('MEMORY_IMPORT_INPUT_UNSAFE');
    if(named.size>BigInt(maximum))fail('MEMORY_IMPORT_INPUT_TOO_LARGE',413);
    if(named.size<2n)fail('MEMORY_IMPORT_INPUT_INVALID');
    fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NONBLOCK|(fs.constants.O_NOFOLLOW??0));
    const opened=fs.fstatSync(fd,{bigint:true});if(!stable(named,opened))fail('MEMORY_IMPORT_INPUT_CHANGED',409);
    const buffer=Buffer.alloc(Number(named.size)+1);let length=0,count;
    while(length<buffer.length&&(count=fs.readSync(fd,buffer,length,buffer.length-length,null))>0)length+=count;
    const after=fs.fstatSync(fd,{bigint:true}),current=fs.lstatSync(file,{bigint:true});
    if(length!==Number(named.size)||!stable(opened,after)||!stable(after,current))fail('MEMORY_IMPORT_INPUT_CHANGED',409);
    result={data:buffer.subarray(0,length),identity:current};
  } catch(cause) {problem=cause instanceof MemoryStoreError?cause:error('MEMORY_IMPORT_INPUT_UNAVAILABLE',503);}
  finally {if(fd!==undefined){const closing=fd;fd=undefined;try{fs.closeSync(closing);}catch{problem=error('MEMORY_IMPORT_INPUT_UNAVAILABLE',503);}}}
  if(problem)throw problem;return result;
}

// Explicit operator action only. Old approved:true never supplies new consent.
export async function importProjectMemory({inputFile,projectId,approvedSha256,approveHistoricalCopy,destinationDir,fs=nativeFs}={}) {
  if(isPrivateExecution())fail('MEMORY_PRIVATE_FORBIDDEN',403);
  if(approveHistoricalCopy!==true||typeof approvedSha256!=='string'||!/^[a-f0-9]{64}$/.test(approvedSha256))fail('MEMORY_IMPORT_APPROVAL_REQUIRED');
  if(!validProject(projectId))fail('MEMORY_REQUEST_INVALID');
  let input,destination,parent;
  try {input=normalizeMemoryDataPath(inputFile);}
  catch {fail('MEMORY_IMPORT_INPUT_UNSAFE');}
  try {const target=normalizeMemoryDataPath(destinationDir,[input.parent]);destination=target.target;parent=target.parent;}
  catch {fail('MEMORY_IMPORT_DESTINATION_UNSAFE');}
  try {assertMemoryDataAncestors(input.parent,fs);}catch{fail('MEMORY_IMPORT_INPUT_UNSAFE');}
  const raw=readPrivateFile(input.target,96*1024,fs);
  if(crypto.createHash('sha256').update(raw.data).digest('hex')!==approvedSha256)fail('MEMORY_IMPORT_APPROVAL_MISMATCH',409);
  let captured;
  try {
    const value=JSON.parse(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(raw.data));
    validateProjectPreservation(value,projectId);
    // Discard untrusted wrapper notice/claims. They cannot become consent,
    // output text, operational paths or execution authority.
    captured=freeze({project:structuredClone(value.project),originStoreId:value.origin.storeId});
  } catch {fail('MEMORY_IMPORT_INPUT_INVALID');}
  if(!captured.project.notes.length)fail('MEMORY_IMPORT_EMPTY_PROJECT');

  const handles=new Set();let created=false,result,problem;
  const open=(name,flags,mode)=>{const fd=fs.openSync(name,flags,mode);handles.add(fd);return fd;};
  const close=fd=>{handles.delete(fd);fs.closeSync(fd);};
  const stat=name=>{try{return fs.lstatSync(name,{bigint:true});}catch(cause){if(cause?.code==='ENOENT')return null;throw cause;}};
  const directory=(name,expected)=>{
    const entry=stat(name);
    if(!entry?.isDirectory()||entry.isSymbolicLink()||(expected&&(!same(entry,expected)||entry.mode!==expected.mode)))fail('MEMORY_IMPORT_DESTINATION_UNSAFE');
    return entry;
  };
  const ownedFile=(name,expected)=>{
    const entry=stat(name);
    if(!regular(entry)||!stable(entry,expected)||(entry.mode&0o777n)!==0o600n)fail('MEMORY_IMPORT_DESTINATION_UNSAFE');
    return entry;
  };
  const inventory=(root,names)=>{
    const actual=fs.readdirSync(root).sort();
    if(JSON.stringify(actual)!==JSON.stringify([...names].sort()))fail('MEMORY_IMPORT_DESTINATION_UNSAFE');
  };
  const marker=(root,rootFd,text)=>{
    const name=path.join(root,'.stage'),data=Buffer.from(text),fd=open(name,fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_EXCL|(fs.constants.O_NOFOLLOW??0),0o600);
    fs.writeFileSync(fd,data);fs.fsyncSync(fd);const identity=fs.fstatSync(fd,{bigint:true});ownedFile(name,identity);fs.fsyncSync(rootFd);
    return {name,identity,fd};
  };
  try {
    assertMemoryDataAncestors(parent,fs);
    const parentIdentity=directory(parent),parentFd=open(parent,fs.constants.O_RDONLY|(fs.constants.O_DIRECTORY??0)|(fs.constants.O_NOFOLLOW??0));
    if(!same(fs.fstatSync(parentFd,{bigint:true}),parentIdentity)||stat(destination))fail('MEMORY_IMPORT_DESTINATION_UNSAFE');
    fs.mkdirSync(destination,{mode:0o700});created=true;
    const containerIdentity=directory(destination);
    if((containerIdentity.mode&0o777n)!==0o700n)fail('MEMORY_IMPORT_DESTINATION_UNSAFE');
    const containerFd=open(destination,fs.constants.O_RDONLY|(fs.constants.O_DIRECTORY??0)|(fs.constants.O_NOFOLLOW??0));
    if(!same(fs.fstatSync(containerFd,{bigint:true}),containerIdentity))fail('MEMORY_IMPORT_DESTINATION_UNSAFE');
    directory(parent,parentIdentity);
    const staging=path.join(destination,'.unfinished-records'),records=path.join(destination,'records');
    fs.mkdirSync(staging,{mode:0o700});const stageIdentity=directory(staging),stageFd=open(staging,fs.constants.O_RDONLY|(fs.constants.O_DIRECTORY??0)|(fs.constants.O_NOFOLLOW??0));
    if((stageIdentity.mode&0o777n)!==0o700n||!same(fs.fstatSync(stageFd,{bigint:true}),stageIdentity))fail('MEMORY_IMPORT_DESTINATION_UNSAFE');
    fs.fsyncSync(containerFd);fs.fsyncSync(parentFd);
    const store=createProjectMemoryStore({rootDir:staging,fs});let revision=null;
    for(const old of captured.project.notes) {
      directory(destination,containerIdentity);directory(staging,stageIdentity);
      const saved=await store.put(projectId,{text:old.text,approved:true,source:{label:old.source.label,reference:old.source.reference,excerpt:old.source.excerpt,
        ...(old.source.assertedSha256===undefined?{}:{assertedSha256:old.source.assertedSha256})}},revision);revision=saved.revision;
    }
    const prepared=await store.captureProjectExport(projectId),oldIds=new Set(captured.project.notes.flatMap(note=>[note.id,note.revision,note.source.id]));
    if(prepared.origin.storeId===captured.originStoreId||prepared.origin.nextSequence!==captured.project.notes.length+1
      ||JSON.stringify(prepared.project.notes.map(noteData))!==JSON.stringify(captured.project.notes.map(noteData))
      ||prepared.project.notes.some(note=>[note.id,note.revision,note.source.id].some(id=>oldIds.has(id))))fail('MEMORY_IMPORT_DESTINATION_UNSAFE');
    const names=['store.json',`project-${projectId}.json`],files=names.map(name=>({name,...readPrivateFile(path.join(staging,name),name==='store.json'?limits.metadata:limits.project,fs)}));
    // Capture-to-buffer is another boundary: a cooperating store may have
    // changed staging since prepared was accepted. Validate the actual bytes,
    // not merely the earlier view, before creating or unblocking final records.
    const decode=data=>JSON.parse(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(data));
    const metadata=decode(files[0].data),project=decode(files[1].data);
    if(!validMetadata(metadata)||metadata.tombstones.length||metadata.storeId!==prepared.origin.storeId
      ||metadata.schemaVersion!==prepared.origin.schemaVersion||metadata.nextSequence!==prepared.origin.nextSequence)fail('MEMORY_IMPORT_DESTINATION_UNSAFE');
    validateProject(project,projectId,metadata);
    if(JSON.stringify(project)!==JSON.stringify(prepared.project)
      ||JSON.stringify(await store.captureProjectExport(projectId))!==JSON.stringify(prepared))fail('MEMORY_IMPORT_DESTINATION_UNSAFE');
    inventory(staging,names);inventory(destination,['.unfinished-records']);directory(staging,stageIdentity);

    // Never rename over a competing empty directory. Reserve final records
    // exclusively and durably block normal readers/writers before data copying.
    fs.mkdirSync(records,{mode:0o700});const recordsIdentity=directory(records),recordsFd=open(records,fs.constants.O_RDONLY|(fs.constants.O_DIRECTORY??0)|(fs.constants.O_NOFOLLOW??0));
    if((recordsIdentity.mode&0o777n)!==0o700n||!same(fs.fstatSync(recordsFd,{bigint:true}),recordsIdentity))fail('MEMORY_IMPORT_DESTINATION_UNSAFE');
    const publication=marker(records,recordsFd,'CHLOQ HISTORICAL IMPORT INCOMPLETE\n');fs.fsyncSync(containerFd);
    const copied=new Map();
    for(const file of files) {
      directory(records,recordsIdentity);ownedFile(publication.name,publication.identity);
      const name=path.join(records,file.name),fd=open(name,fs.constants.O_RDWR|fs.constants.O_CREAT|fs.constants.O_EXCL|(fs.constants.O_NOFOLLOW??0),0o600);
      fs.writeFileSync(fd,Buffer.from(file.data));fs.fsyncSync(fd);
      const written=readPrivateFile(name,file.name==='store.json'?limits.metadata:limits.project,fs);
      if(!written.data.equals(file.data)||!same(written.identity,fs.fstatSync(fd,{bigint:true}))||(written.identity.mode&0o777n)!==0o600n)fail('MEMORY_IMPORT_DESTINATION_UNSAFE');
      close(fd);copied.set(file.name,written.identity);
    }
    const verifyCopies=()=>{for(const file of files){
      const current=readPrivateFile(path.join(records,file.name),file.name==='store.json'?limits.metadata:limits.project,fs);
      if(!stable(current.identity,copied.get(file.name))||!current.data.equals(file.data))fail('MEMORY_IMPORT_DESTINATION_UNSAFE');
    }};
    // Exact captured bytes already passed production schemas. Verify all named
    // copies again while the owned marker still excludes ordinary access.
    verifyCopies();
    inventory(records,[...names,'.stage']);ownedFile(publication.name,publication.identity);directory(records,recordsIdentity);
    fs.fsyncSync(recordsFd);fs.unlinkSync(publication.name);fs.fsyncSync(recordsFd);
    // Marker release is publication. Later failure never restores it/rolls back.
    const finalStore=createProjectMemoryStore({rootDir:records,fs}),published=await finalStore.captureProjectExport(projectId);
    if(JSON.stringify(published)!==JSON.stringify(prepared))fail('MEMORY_IMPORT_DESTINATION_UNSAFE');
    verifyCopies();inventory(records,names);
    directory(destination,containerIdentity);directory(records,recordsIdentity);fs.fsyncSync(containerFd);fs.fsyncSync(parentFd);

    // Cleanup only our generated staging after complete durable publication.
    // The existing .stage veto excludes cooperating normal replacements.
    const cleanup=marker(staging,stageFd,'CHLOQ OWNED IMPORT STAGING CLEANUP\n');
    inventory(staging,[...names,'.stage']);directory(staging,stageIdentity);
    for(const file of files) {
      const current=readPrivateFile(path.join(staging,file.name),file.name==='store.json'?limits.metadata:limits.project,fs);
      if(!stable(current.identity,file.identity)||!current.data.equals(file.data))fail('MEMORY_IMPORT_DESTINATION_UNSAFE');
    }
    for(const file of files){ownedFile(cleanup.name,cleanup.identity);ownedFile(path.join(staging,file.name),file.identity);fs.unlinkSync(path.join(staging,file.name));}
    fs.fsyncSync(stageFd);inventory(staging,['.stage']);ownedFile(cleanup.name,cleanup.identity);fs.unlinkSync(cleanup.name);fs.fsyncSync(stageFd);
    directory(staging,stageIdentity);fs.rmdirSync(staging);fs.fsyncSync(containerFd);
    inventory(destination,['records']);directory(parent,parentIdentity);directory(destination,containerIdentity);directory(records,recordsIdentity);
    if(JSON.stringify(await finalStore.captureProjectExport(projectId))!==JSON.stringify(prepared))fail('MEMORY_IMPORT_DESTINATION_UNSAFE');
    verifyCopies();inventory(records,names);
    result={status:'IMPORTED',projectId,notes:captured.project.notes.length,historical:true,persistentCopy:true,activated:false,sourceRepaired:false,recordsDirectoryName:'records',notice:importNotice};
  } catch(cause) {
    problem=created?Object.assign(error('MEMORY_IMPORT_INCOMPLETE',503),{outputMayContainCopy:true}):error('MEMORY_IMPORT_DESTINATION_UNSAFE');
  } finally {
    for(const fd of [...handles].reverse())try{close(fd);}catch{problem=created?Object.assign(error('MEMORY_IMPORT_INCOMPLETE',503),{outputMayContainCopy:true}):error('MEMORY_IMPORT_DESTINATION_UNSAFE');}
  }
  if(problem)throw problem;return result;
}
