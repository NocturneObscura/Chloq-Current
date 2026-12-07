import nativeFs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {isPrivateExecution} from './privacyBoundary.js';
import {processIdentity} from './processIdentity.js';
import {limits,MemoryStoreError,fail,bytes,validProject,parsedIdentity,normalNote,validMetadata,validateProject} from './projectMemorySchema.js';
export {MemoryStoreError};

const queues=new Map();
const clone=value=>structuredClone(value);
const privateGuard=()=>{if(isPrivateExecution())fail('MEMORY_PRIVATE_FORBIDDEN');};
function enqueue(root,work,{cleanup=false}={}) {
  const queue=queues.get(root)??{tail:Promise.resolve(),pending:0};
  // One slot is reserved for the snapshot manager's serialized owned cleanup.
  if(queue.pending>=(cleanup?limits.pending:limits.pending-1))return Promise.reject(new MemoryStoreError('MEMORY_STORE_BUSY'));
  queues.set(root,queue);queue.pending++;
  const result=queue.tail.then(()=>{privateGuard();try{return work();}catch(error){
    if(error instanceof MemoryStoreError)throw error;fail('MEMORY_STORAGE_UNAVAILABLE');
  }});
  queue.tail=result.catch(()=>{});
  return result.finally(()=>{queue.pending--;if(!queue.pending)queues.delete(root);});
}

// Construction is lazy and never creates/reads a directory or credential store.
export function createProjectMemoryStore({rootDir=process.env.CHLOQ_PROJECT_MEMORY_DIR
  ??path.join(os.homedir(),'.local','share','chloq','project-memory'),fs=nativeFs,onMutation}={}) {
  privateGuard();
  if(onMutation!==undefined&&typeof onMutation!=='function')fail('MEMORY_REQUEST_INVALID');
  if(typeof rootDir!=='string'||!path.isAbsolute(rootDir)||rootDir.includes('\0')||rootDir.length>4096)fail('MEMORY_STORAGE_UNSAFE');
  const root=path.resolve(rootDir);
  const sourceRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
  const credentialRoot=path.resolve(process.env.CHLOQ_KEYSTORE_DIR||path.join(os.homedir(),'.chloq'));
  const configuredAssets=process.env.CHLOQ_MODEL_DIR;
  if(configuredAssets!==undefined&&(typeof configuredAssets!=='string'||!configuredAssets||!path.isAbsolute(configuredAssets)
    ||configuredAssets.length>4096||/[\x00-\x1f\x7f]/.test(configuredAssets)))fail('MEMORY_STORAGE_UNSAFE');
  const assetRoot=path.resolve(configuredAssets??path.join(sourceRoot,'models'));
  const inside=(child,parent)=>{const relative=path.relative(parent,child);return relative===''||(!relative.startsWith('..'+path.sep)&&relative!=='..'&&!path.isAbsolute(relative));};
  if([sourceRoot,credentialRoot,assetRoot].some(protectedRoot=>inside(root,protectedRoot)||inside(protectedRoot,root)))fail('MEMORY_STORAGE_UNSAFE');
  const file=name=>path.join(root,name);
  let recallOwner=null,recallReferences=0;
  const markerMatches=(named,identity)=>named?.isFile()&&!named.isSymbolicLink()&&named.nlink===1&&(named.mode&0o077)===0
    &&named.dev===identity.dev&&named.ino===identity.ino&&named.size===identity.size
    &&named.mtimeMs===identity.mtimeMs&&named.ctimeMs===identity.ctimeMs;
  const projectName=id=>`project-${id}.json`;
  const missing=projectId=>({projectId,enabled:false,revision:null,notes:[]});
  const stat=name=>{try{return fs.lstatSync(name);}catch(error){if(error.code==='ENOENT')return null;throw error;}};

  function checkRoot(create=false) {
    let current=path.parse(root).root;
    for(const component of root.slice(current.length).split(path.sep)) {
      current=path.join(current,component);let entry=stat(current);
      if(!entry&&create) {fs.mkdirSync(current,{mode:0o700});syncNamedDirectory(path.dirname(current));entry=stat(current);}
      if(!entry)return false;
      if(!entry.isDirectory()||entry.isSymbolicLink())fail('MEMORY_STORAGE_UNSAFE');
      if(stat(path.join(current,'.git')))fail('MEMORY_STORAGE_UNSAFE');
    }
    if((stat(root).mode&0o077)!==0)fail('MEMORY_STORAGE_UNSAFE');
    return true;
  }
  function readJson(name,maximum) {
    const named=stat(file(name));
    if(!named||!named.isFile()||named.isSymbolicLink()||named.nlink!==1||(named.mode&0o077)!==0)fail('MEMORY_STORAGE_UNSAFE');
    if(named.size<2||named.size>maximum)fail('MEMORY_STORAGE_CORRUPT');
    let fd;
    try {
      fd=fs.openSync(file(name),fs.constants.O_RDONLY|fs.constants.O_NONBLOCK|(fs.constants.O_NOFOLLOW??0));
      const before=fs.fstatSync(fd);
      if(!before.isFile()||before.dev!==named.dev||before.ino!==named.ino)fail('MEMORY_STORAGE_UNSAFE');
      const buffer=Buffer.alloc(named.size+1);let length=0,count;
      while(length<buffer.length&&(count=fs.readSync(fd,buffer,length,buffer.length-length,null))>0)length+=count;
      const after=fs.fstatSync(fd);
      if(length!==named.size||after.size!==before.size||after.mtimeMs!==before.mtimeMs||after.ctimeMs!==before.ctimeMs)fail('MEMORY_STORAGE_CORRUPT');
      try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buffer.subarray(0,length)));}
      catch{fail('MEMORY_STORAGE_CORRUPT');}
    } finally {if(fd!==undefined)fs.closeSync(fd);}
  }
  function catalog(ownedLock=null,{exportReadOnly=false}={}) {
    if(!checkRoot())return {metadata:null,projects:new Map(),total:0};
    let total=0;const projects=new Map();
    const names=fs.readdirSync(root);
    for(const name of names) {
      const entry=stat(file(name));
      if(!entry?.isFile()||entry.isSymbolicLink()||entry.nlink!==1||(entry.mode&0o077)!==0)fail('MEMORY_STORAGE_UNSAFE');
      total+=entry.size;
      if(name==='.mutation-lock') {
        if(!ownedLock||entry.dev!==ownedLock.dev||entry.ino!==ownedLock.ino)fail('MEMORY_RECOVERY_REQUIRED');
      } else if(name==='.recall-owner') {
        if(!recallOwner&&!exportReadOnly)fail('MEMORY_STORE_BUSY');
        if(recallOwner&&!markerMatches(entry,recallOwner))fail('MEMORY_RECOVERY_REQUIRED');
      } else if(name==='.stage')fail('MEMORY_RECOVERY_REQUIRED');
      else if(name!=='store.json'&&(!name.startsWith('project-')||!name.endsWith('.json')||!validProject(name.slice(8,-5))))fail('MEMORY_STORAGE_UNSAFE');
      if(['.mutation-lock','.recall-owner'].includes(name)&&entry.size>512)fail('MEMORY_STORAGE_CORRUPT');
    }
    if(recallOwner&&!names.includes('.recall-owner'))fail('MEMORY_RECOVERY_REQUIRED');
    if(total>limits.total)fail('MEMORY_QUOTA_EXCEEDED');
    const projectNames=names.filter(name=>name.startsWith('project-'));
    if(projectNames.length>limits.projects)fail('MEMORY_STORAGE_CORRUPT');
    const hasMetadata=names.includes('store.json');
    const metadata=hasMetadata?readJson('store.json',limits.metadata):null;
    if((hasMetadata&&!validMetadata(metadata))||(!hasMetadata&&projectNames.length))fail('MEMORY_STORAGE_CORRUPT');
    for(const name of projectNames) {
      const id=name.slice(8,-5);projects.set(id,validateProject(readJson(name,limits.project),id,metadata));
    }
    return {metadata,projects,total};
  }
  const exportSignature=entry=>['dev','ino','mode','nlink','size','mtimeNs','ctimeNs'].map(key=>{
    if(typeof entry[key]!=='bigint')fail('MEMORY_STORAGE_UNAVAILABLE');
    return entry[key].toString();
  });
  function exportInventory() {
    if(!checkRoot())fail('MEMORY_NOTE_NOT_FOUND');
    const directory=fs.lstatSync(root,{bigint:true}),names=fs.readdirSync(root).sort();
    if(names.includes('.stage')||names.includes('.mutation-lock'))fail('MEMORY_RECOVERY_REQUIRED');
    if(names.length>limits.projects+2)fail('MEMORY_STORAGE_CORRUPT');
    return {directory:exportSignature(directory),files:names.map(name=>[name,exportSignature(fs.lstatSync(file(name),{bigint:true}))])};
  }
  const freezeExport=value=>{
    if(value&&typeof value==='object') {for(const child of Object.values(value))freezeExport(child);Object.freeze(value);}
    return value;
  };
  function captureProjectExport(projectId) {
    if(!checkRoot())fail('MEMORY_NOTE_NOT_FOUND');
    let fd;
    try {
      fd=fs.openSync(root,fs.constants.O_RDONLY|(fs.constants.O_DIRECTORY??0)|(fs.constants.O_NOFOLLOW??0));
      const opened=exportSignature(fs.fstatSync(fd,{bigint:true})),before=exportInventory();
      if(JSON.stringify(opened)!==JSON.stringify(before.directory))fail('MEMORY_EXPORT_CHANGED');
      // This mode exists only for inert export. Ordinary record/snapshot reads
      // and every mutation retain their original foreign-owner refusal.
      const state=catalog(null,{exportReadOnly:true}),after=exportInventory();
      if(JSON.stringify(before)!==JSON.stringify(after)
        ||JSON.stringify(opened)!==JSON.stringify(exportSignature(fs.fstatSync(fd,{bigint:true}))))fail('MEMORY_EXPORT_CHANGED');
      const project=state.projects.get(projectId);
      if(!project)fail('MEMORY_NOTE_NOT_FOUND');
      return freezeExport({schemaVersion:1,kind:'chloq-project-preservation',
        origin:{schemaVersion:state.metadata.schemaVersion,storeId:state.metadata.storeId,nextSequence:state.metadata.nextSequence},
        project:clone(project),sourceHadRecallOwner:before.files.some(([name])=>name==='.recall-owner'),
        notice:'Persistent point-in-time copy of published records. Source deletions do not delete this copy. No restore, activation, latest-state or factual-correctness claim.'});
    } finally {if(fd!==undefined)fs.closeSync(fd);}
  }
  function syncNamedDirectory(directory) {
    const named=stat(directory);
    if(!named?.isDirectory()||named.isSymbolicLink())fail('MEMORY_STORAGE_UNSAFE');
    const fd=fs.openSync(directory,fs.constants.O_RDONLY|(fs.constants.O_DIRECTORY??0)|(fs.constants.O_NOFOLLOW??0));
    try {
      const opened=fs.fstatSync(fd);
      if(!opened.isDirectory()||opened.dev!==named.dev||opened.ino!==named.ino)fail('MEMORY_STORAGE_UNSAFE');
      fs.fsyncSync(fd);
    } finally {fs.closeSync(fd);}
  }
  function syncDirectory() {
    if(!checkRoot())fail('MEMORY_STORAGE_UNSAFE');
    syncNamedDirectory(root);
  }
  function unlinkOwned(name,identity,allowMissing=false) {
    const named=stat(file(name));
    if(!named&&allowMissing)return;
    if(!named||named.dev!==identity.dev||named.ino!==identity.ino||!named.isFile())fail('MEMORY_RECOVERY_REQUIRED');
    fs.unlinkSync(file(name));
  }
  function atomicWrite(name,value,maximum,catalogTotal) {
    const data=Buffer.from(JSON.stringify(value)+'\n');
    if(data.length>maximum)fail('MEMORY_QUOTA_EXCEEDED');
    if(catalogTotal+data.length>limits.total)fail('MEMORY_QUOTA_EXCEEDED');
    let fd,identity,published=false;
    try {
      fd=fs.openSync(file('.stage'),fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_EXCL|(fs.constants.O_NOFOLLOW??0),0o600);
      identity=fs.fstatSync(fd);fs.writeFileSync(fd,data);fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;
      fs.renameSync(file('.stage'),file(name));published=true;syncDirectory();
    } catch(error) {if(published)fail('MEMORY_COMMIT_UNCERTAIN');throw error;}
    finally {
      try{if(fd!==undefined)fs.closeSync(fd);if(identity)unlinkOwned('.stage',identity,true);}
      catch(error){if(published)fail('MEMORY_COMMIT_UNCERTAIN');throw error;}
    }
  }
  function mutate(work) {
    checkRoot(true);
    // Existing orphan stages/locks are evidence; never silently reap them.
    const initial=catalog();
    if(!initial.metadata) {
      // Also cover a retry after mkdir succeeded but its parent fsync failed.
      // No durable allocator yet establishes that this hierarchy was published.
      for(let directory=root;path.dirname(directory)!==directory;directory=path.dirname(directory))
        syncNamedDirectory(path.dirname(directory));
    }
    let fd,lock;
    try {
      try {fd=fs.openSync(file('.mutation-lock'),fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_EXCL|(fs.constants.O_NOFOLLOW??0),0o600);}
      catch(error){if(error.code==='EEXIST')fail('MEMORY_STORE_BUSY');throw error;}
      lock=fs.fstatSync(fd);fs.writeFileSync(fd,'1\n');fs.fsyncSync(fd);
      return work(catalog(lock));
    } finally {
      // Cleanup must not replace an uncertain publication with a raw I/O error
      // that would skip the synchronous invalidation observer.
      try {
        if(fd!==undefined)fs.closeSync(fd);
        if(lock){unlinkOwned('.mutation-lock',lock);syncDirectory();}
      } catch{fail('MEMORY_COMMIT_UNCERTAIN');}
    }
  }
  function mutateProject(projectId,work) {
    let notified=false;
    const notify=outcome=>{
      notified=true;
      try {
        const result=onMutation?.({projectId,outcome});
        if(result&&typeof result.then==='function') {
          Promise.resolve(result).catch(()=>{});fail('MEMORY_COMMIT_UNCERTAIN');
        }
      } catch{fail('MEMORY_COMMIT_UNCERTAIN');}
    };
    try {
      return mutate(state=>{const result=work(state);notify('committed');return result;});
    } catch(error) {
      // Includes uncertain allocator/project publication or owned cleanup. The
      // synchronous observer runs before this queue item can acknowledge/settle.
      if(error.code==='MEMORY_COMMIT_UNCERTAIN'&&!notified)notify('uncertain');
      throw error;
    }
  }
  function recallLease(identity) {
    let released=false;
    const assertCurrent=()=>{
      privateGuard();
      try {
        const named=checkRoot()?stat(file('.recall-owner')):null;
        if(released||!recallOwner||recallReferences<1||!markerMatches(named,identity))
          fail('MEMORY_RECOVERY_REQUIRED');
      } catch(error){if(error instanceof MemoryStoreError)throw error;fail('MEMORY_STORAGE_UNAVAILABLE');}
    };
    return Object.freeze({assertCurrent,async release(){
      privateGuard();
      return enqueue(root,()=>{
        if(released)return;
        assertCurrent();
        if(!recallOwner||identity.dev!==recallOwner.dev||identity.ino!==recallOwner.ino||recallReferences<1)
          fail('MEMORY_RECOVERY_REQUIRED');
        if(recallReferences>1){recallReferences--;released=true;return;}
        unlinkOwned('.recall-owner',identity);
        try{syncDirectory();}catch{fail('MEMORY_COMMIT_UNCERTAIN');}
        recallOwner=null;recallReferences=0;released=true;
      },{cleanup:true});
    }});
  }
  function expected(project,revision) {
    if((project?.revision??null)!==revision)fail('MEMORY_REVISION_CONFLICT');
  }
  function allocate(state,tombstone) {
    const metadata=clone(state.metadata??{schemaVersion:1,storeId:crypto.randomUUID(),nextSequence:1,tombstones:[]});
    if(metadata.nextSequence>=Number.MAX_SAFE_INTEGER)fail('MEMORY_QUOTA_EXCEEDED');
    const revision=`${metadata.storeId}:${metadata.nextSequence++}`;
    if(tombstone)metadata.tombstones.push({...tombstone,revision});
    metadata.tombstones=metadata.tombstones.slice(-limits.tombstones);
    atomicWrite('store.json',metadata,limits.metadata,state.total);
    return revision;
  }
  function validateArguments(id,revision) {
    privateGuard();if(!validProject(id)||(revision!==undefined&&revision!==null&&!parsedIdentity(revision)))fail('MEMORY_REQUEST_INVALID');
  }
  return {
    async captureProjectExport(projectId) {
      validateArguments(projectId);
      return enqueue(root,()=>captureProjectExport(projectId));
    },
    async acquireRecallLease() {
      privateGuard();
      return enqueue(root,()=>{
        const state=catalog();
        if(!state.metadata)fail('MEMORY_NOTE_NOT_FOUND');
        if(recallReferences>=64)fail('MEMORY_QUOTA_EXCEEDED');
        if(recallOwner){recallReferences++;return recallLease(recallOwner);}
        const owner={schemaVersion:1,...processIdentity(process.pid),nonce:crypto.randomBytes(16).toString('hex')};
        const data=Buffer.from(JSON.stringify(owner)+'\n');
        if(data.length>512||state.total+data.length>limits.total)fail('MEMORY_QUOTA_EXCEEDED');
        let fd,identity;
        try {
          fd=fs.openSync(file('.recall-owner'),fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_EXCL|(fs.constants.O_NOFOLLOW??0),0o600);
          identity=fs.fstatSync(fd);fs.writeFileSync(fd,data);fs.fsyncSync(fd);identity=fs.fstatSync(fd);fs.closeSync(fd);fd=undefined;
          syncDirectory();recallOwner=identity;recallReferences=1;return recallLease(identity);
        } catch(error) {
          if(identity) {
            try{unlinkOwned('.recall-owner',identity);syncDirectory();}catch{fail('MEMORY_RECOVERY_REQUIRED');}
          }
          if(error.code==='EEXIST')fail('MEMORY_STORE_BUSY');throw error;
        } finally {if(fd!==undefined)fs.closeSync(fd);}
      });
    },
    async listProjects() {
      privateGuard();
      return enqueue(root,()=>[...catalog().projects.keys()].sort());
    },
    async list(projectId) {
      validateArguments(projectId);
      return enqueue(root,()=>clone(catalog().projects.get(projectId)??missing(projectId)));
    },
    async put(projectId,note,expectedRevision) {
      validateArguments(projectId,expectedRevision);const input=normalNote(note);
      return enqueue(root,()=>mutateProject(projectId,state=>{
        const current=state.projects.get(projectId);expected(current,expectedRevision);
        if(!current&&state.projects.size>=limits.projects)fail('MEMORY_QUOTA_EXCEEDED');
        const notes=clone(current?.notes??[]),index=input.id===undefined?-1:notes.findIndex(n=>n.id===input.id);
        if(input.id!==undefined&&index<0)fail('MEMORY_NOTE_NOT_FOUND');
        if(index<0&&notes.length>=limits.notes)fail('MEMORY_QUOTA_EXCEEDED');
        // Bound the complete record before persistent allocation or generation writes.
        const anticipated=`${state.metadata?.storeId??'00000000-0000-4000-8000-000000000000'}:${state.metadata?.nextSequence??1}`;
        const build=revision=>({id:input.id??'n:'+revision,revision,text:input.text,approved:true,policy:'local_only',
          source:{...input.source,id:'s:'+revision,excerptSha256:crypto.createHash('sha256').update(input.source.excerpt).digest('hex')}});
        if(bytes(build(anticipated))>limits.record)fail('MEMORY_RECORD_TOO_LARGE');
        const prospective={schemaVersion:1,projectId,enabled:true,revision:anticipated,notes:[...notes]};
        if(index<0)prospective.notes.push(build(anticipated));else prospective.notes[index]=build(anticipated);
        if(bytes(prospective)+1>limits.project)fail('MEMORY_QUOTA_EXCEEDED');
        const revision=allocate(state),saved=build(revision);
        if(index<0)notes.push(saved);else notes[index]=saved;
        const next={schemaVersion:1,projectId,enabled:true,revision,notes};
        atomicWrite(projectName(projectId),next,limits.project,state.total+limits.metadata);
        return clone(next);
      }));
    },
    async remove(projectId,noteId,expectedRevision) {
      validateArguments(projectId,expectedRevision);if(!parsedIdentity(noteId,'n:'))fail('MEMORY_REQUEST_INVALID');
      return enqueue(root,()=>mutateProject(projectId,state=>{
        const current=state.projects.get(projectId);expected(current,expectedRevision);
        if(!current?.notes.some(note=>note.id===noteId))fail('MEMORY_NOTE_NOT_FOUND');
        const revision=allocate(state,{projectId,noteId});
        const next={...current,revision,notes:current.notes.filter(note=>note.id!==noteId)};
        atomicWrite(projectName(projectId),next,limits.project,state.total+limits.metadata);return clone(next);
      }));
    },
    async disable(projectId,expectedRevision) {
      validateArguments(projectId,expectedRevision);
      return enqueue(root,()=>mutateProject(projectId,state=>{
        const current=state.projects.get(projectId);expected(current,expectedRevision);
        if(!current)fail('MEMORY_REVISION_CONFLICT');
        allocate(state,{projectId});fs.unlinkSync(file(projectName(projectId)));
        try{syncDirectory();}catch{fail('MEMORY_COMMIT_UNCERTAIN');}
        return missing(projectId);
      }));
    },
    async readSnapshot(projectId,noteIds,expectedRevision) {
      validateArguments(projectId,expectedRevision);
      if(!Array.isArray(noteIds)||noteIds.length>limits.notes||Array.from(noteIds).some(id=>!parsedIdentity(id,'n:'))
        ||new Set(noteIds).size!==noteIds.length)fail('MEMORY_REQUEST_INVALID');
      const ids=[...noteIds];
      return enqueue(root,()=>{
        const current=catalog().projects.get(projectId);expected(current,expectedRevision);
        if(!current||ids.some(id=>!current.notes.some(note=>note.id===id)))fail('MEMORY_NOTE_NOT_FOUND');
        return clone({...current,notes:ids.map(id=>current.notes.find(note=>note.id===id))});
      });
    }
  };
}
