import nativeFs from 'node:fs';
import path from 'node:path';
import {createProjectMemoryStore,MemoryStoreError} from './projectMemoryStore.js';
import {isPrivateExecution} from './privacyBoundary.js';
import {normalizeMemoryDataPath,assertMemoryDataAncestors} from './projectMemoryPaths.js';

export const preservationNotice='This is another persistent copy of approved note/source text. Later source deletion does not delete it. It does not restore or activate a memory store. An incomplete export may retain private partial files.';
const fail=code=>{throw new MemoryStoreError(code);};
const sameEntry=(a,b)=>a.dev===b.dev&&a.ino===b.ino;

// Explicit operator action only. Never wired to startup, HTTP or automatic error
// recovery. Capture uses production validators; output is not a live store.
export async function preserveProject({sourceDir,projectId,destinationDir,fs=nativeFs}={}) {
  if(isPrivateExecution())fail('MEMORY_PRIVATE_FORBIDDEN');
  const store=createProjectMemoryStore({rootDir:sourceDir,fs});
  if(typeof sourceDir!=='string'||typeof destinationDir!=='string'||!path.isAbsolute(destinationDir)
    ||destinationDir.length>4096||/[\x00-\x1f\x7f]/.test(destinationDir))fail('MEMORY_EXPORT_DESTINATION_UNSAFE');
  let destination,parent;
  try {const normalized=normalizeMemoryDataPath(destinationDir,[sourceDir]);destination=normalized.target;parent=normalized.parent;}
  catch {fail('MEMORY_EXPORT_DESTINATION_UNSAFE');}
  // Capture is complete before any destination creation. Later source changes
  // do not convert this historical copy into a current execution reference.
  const captured=await store.captureProjectExport(projectId);
  const data=Buffer.from(JSON.stringify(captured)+'\n');
  let parentFd,directoryFd,outputFd,created=false,result,error;
  const stat=name=>{try{return fs.lstatSync(name,{bigint:true});}catch(cause){if(cause.code==='ENOENT')return null;throw cause;}};
  const checkDirectory=(name,expected)=>{
    const current=stat(name);
    if(!current?.isDirectory()||current.isSymbolicLink()||(expected&&(!sameEntry(current,expected)||current.mode!==expected.mode)))fail('MEMORY_EXPORT_DESTINATION_UNSAFE');
    return current;
  };
  const incomplete=()=>Object.assign(new MemoryStoreError('MEMORY_EXPORT_INCOMPLETE'),{outputMayContainCopy:true});
  try {
    assertMemoryDataAncestors(parent,fs);
    const parentIdentity=checkDirectory(parent);
    parentFd=fs.openSync(parent,fs.constants.O_RDONLY|(fs.constants.O_DIRECTORY??0)|(fs.constants.O_NOFOLLOW??0));
    if(!sameEntry(fs.fstatSync(parentFd,{bigint:true}),parentIdentity)||stat(destination))fail('MEMORY_EXPORT_DESTINATION_UNSAFE');
    fs.mkdirSync(destination,{mode:0o700});created=true;
    const directoryIdentity=checkDirectory(destination);
    if((directoryIdentity.mode&0o777n)!==0o700n)fail('MEMORY_EXPORT_DESTINATION_UNSAFE');
    checkDirectory(parent,parentIdentity);
    directoryFd=fs.openSync(destination,fs.constants.O_RDONLY|(fs.constants.O_DIRECTORY??0)|(fs.constants.O_NOFOLLOW??0));
    if(!sameEntry(fs.fstatSync(directoryFd,{bigint:true}),directoryIdentity))fail('MEMORY_EXPORT_DESTINATION_UNSAFE');
    const partial=path.join(destination,'preserved-project.partial'),final=path.join(destination,'preserved-project.json');
    outputFd=fs.openSync(partial,fs.constants.O_RDWR|fs.constants.O_CREAT|fs.constants.O_EXCL|(fs.constants.O_NOFOLLOW??0),0o600);
    fs.writeFileSync(outputFd,data);fs.fsyncSync(outputFd);
    const opened=fs.fstatSync(outputFd,{bigint:true}),named=stat(partial);
    if(!named?.isFile()||named.isSymbolicLink()||!sameEntry(opened,named)||named.nlink!==1n
      ||(named.mode&0o777n)!==0o600n||named.size!==BigInt(data.length)
      ||named.mtimeNs!==opened.mtimeNs||named.ctimeNs!==opened.ctimeNs)fail('MEMORY_EXPORT_DESTINATION_UNSAFE');
    checkDirectory(parent,parentIdentity);checkDirectory(destination,directoryIdentity);
    if(stat(final))fail('MEMORY_EXPORT_DESTINATION_UNSAFE');
    fs.renameSync(partial,final);fs.fsyncSync(directoryFd);fs.fsyncSync(parentFd);
    checkDirectory(parent,parentIdentity);checkDirectory(destination,directoryIdentity);
    // Read back the bounded bytes through the retained descriptor. Timestamps
    // alone cannot establish content equality on every supported filesystem.
    const verified=Buffer.alloc(data.length+1);let length=0,count;
    while(length<verified.length&&(count=fs.readSync(outputFd,verified,length,verified.length-length,length))>0)length+=count;
    const published=fs.fstatSync(outputFd,{bigint:true}),finalEntry=stat(final),names=fs.readdirSync(destination);
    if(!finalEntry?.isFile()||finalEntry.isSymbolicLink()||!sameEntry(finalEntry,opened)||!sameEntry(finalEntry,published)
      ||finalEntry.nlink!==1n||(finalEntry.mode&0o777n)!==0o600n||finalEntry.size!==BigInt(data.length)
      ||finalEntry.mtimeNs!==opened.mtimeNs||finalEntry.mtimeNs!==published.mtimeNs||finalEntry.ctimeNs!==published.ctimeNs
      ||length!==data.length||!verified.subarray(0,length).equals(data)
      ||names.length!==1||names[0]!=='preserved-project.json')fail('MEMORY_EXPORT_DESTINATION_UNSAFE');
    result={status:'PRESERVED',projectId:captured.project.projectId,notes:captured.project.notes.length,
      sourceHadRecallOwner:captured.sourceHadRecallOwner,persistentCopy:true,activated:false,restored:false,notice:preservationNotice};
  } catch(cause) {
    error=created?incomplete():new MemoryStoreError('MEMORY_EXPORT_DESTINATION_UNSAFE');
  } finally {
    // Retain all newly owned partial output on failure. No recursive cleanup,
    // overwrite, source unlink or claim that a published rename was rolled back.
    for(const fd of [outputFd,directoryFd,parentFd])if(fd!==undefined) {
      try{fs.closeSync(fd);}catch{error=created?incomplete():new MemoryStoreError('MEMORY_EXPORT_DESTINATION_UNSAFE');}
    }
  }
  if(error)throw error;
  return result;
}
