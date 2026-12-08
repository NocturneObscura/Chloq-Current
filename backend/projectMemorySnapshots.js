import crypto from 'node:crypto';
import {isPrivateExecution} from './privacyBoundary.js';
import {ProjectMemoryError,isProjectMemoryError,withProjectMemoryContext,issueProjectMemoryContext,revokeProjectMemoryContext,formatProjectMemoryReference,projectMemoryExecutionNote} from './projectMemoryContext.js';

const fail=code=>{throw new ProjectMemoryError(code);};
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const exact=(value,names)=>object(value)&&Object.keys(value).length===names.length&&names.every(name=>Object.hasOwn(value,name));
const hex=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const slug=value=>typeof value==='string'&&/^[a-z][a-z0-9_-]{0,47}$/.test(value);
const revision=value=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}:[1-9]\d{0,15}$/.test(value)
  &&Number.isSafeInteger(Number(value.split(':')[1]));
const noteId=value=>typeof value==='string'&&value.startsWith('n:')&&revision(value.slice(2));
const privateGuard=()=>{if(isPrivateExecution())fail('MEMORY_PRIVATE_FORBIDDEN');};
const freeze=value=>{if(value&&typeof value==='object'){for(const child of Object.values(value))freeze(child);Object.freeze(value);}return value;};
export function validateProjectMemorySelection(value) {
  if(!exact(value,['enabled','projectId','revision','noteIds'])||value.enabled!==true||!slug(value.projectId)||!revision(value.revision)
    ||!Array.isArray(value.noteIds)||!value.noteIds.length||value.noteIds.length>32
    ||!Array.from(value.noteIds).every(noteId)||new Set(value.noteIds).size!==value.noteIds.length)fail('MEMORY_SELECTION_INVALID');
  return structuredClone(value);
}
function authorityValue(authority,{preparing=false}={}) {
  if(authority?.privateMode===true)fail('MEMORY_PRIVATE_FORBIDDEN');
  if(!object(authority)||authority.privateMode!==false||!exact(authority.identity,['handle','scope'])
    ||!hex(authority.identity.handle)||!hex(authority.identity.scope)||typeof authority.status!=='function'
    ||typeof authority.cancel!=='function'||!authority.signal||typeof authority.signal.addEventListener!=='function'
    ||(preparing&&(typeof authority.bindMemoryReference!=='function'||typeof authority.invalidateMemoryReference!=='function')))fail('MEMORY_SNAPSHOT_INVALID');
  return authority;
}
function authorityCurrent(authority) {
  let status;
  try{status=authority.status();}catch{fail('MEMORY_SNAPSHOT_UNAVAILABLE');}
  if(status?.error==='REQUEST_DEADLINE_EXCEEDED')fail('MEMORY_SNAPSHOT_EXPIRED');
  if(status?.error==='INTERACTION_CANCELLED'||authority.signal.aborted)fail('MEMORY_SNAPSHOT_STALE');
  if(status?.error||!Number.isFinite(status?.remainingMs)||status.remainingMs<=0)fail('MEMORY_SNAPSHOT_UNAVAILABLE');
}
function publicFailure(error) {
  if(isProjectMemoryError(error))return error;
  const code=error?.code;
  if(code==='REQUEST_DEADLINE_EXCEEDED')return new ProjectMemoryError('MEMORY_SNAPSHOT_EXPIRED');
  if(code==='INTERACTION_CANCELLED'||code==='MEMORY_SNAPSHOT_STALE')return new ProjectMemoryError('MEMORY_SNAPSHOT_STALE');
  if(code==='MEMORY_PRIVATE_FORBIDDEN')return new ProjectMemoryError(code);
  if(['MEMORY_REVISION_CONFLICT','MEMORY_NOTE_NOT_FOUND'].includes(code))return new ProjectMemoryError('MEMORY_SNAPSHOT_STALE');
  return new ProjectMemoryError('MEMORY_SNAPSHOT_UNAVAILABLE');
}

// Content cache only. Existing interaction authority owns time/task identity;
// existing native runtime owns model resources, reservations and cleanup.
export function createProjectMemorySnapshots({getStore,maxSnapshots=64,maxSnapshotBytes=4096,maxTotalBytes=262144}={}) {
  privateGuard();
  if(typeof getStore!=='function')fail('MEMORY_SNAPSHOT_UNAVAILABLE');
  for(const [value,maximum] of [[maxSnapshots,64],[maxSnapshotBytes,4096],[maxTotalBytes,262144]])
    if(!Number.isInteger(value)||value<1||value>maximum)fail('MEMORY_SNAPSHOT_CAPACITY');
  const entries=new Map(),pending=new Map();
  let totalBytes=0,generation=0n,closed=false,cleanupBlocked=false,releases=Promise.resolve(),releaseJobs=0;

  function queueRelease(lease) {
    if(!lease)return;
    releaseJobs++;
    releases=releases.then(()=>lease.release()).catch(()=>{cleanupBlocked=true;}).finally(()=>{releaseJobs--;});
  }
  function dispose(entry,{cancel=false}={}) {
    if(entry.disposed)return;
    entry.disposed=true;
    if(entries.get(entry.id)===entry){entries.delete(entry.id);totalBytes-=entry.bytes;}
    revokeProjectMemoryContext(entry.context);
    entry.authority.signal.removeEventListener('abort',entry.onAbort);
    entry.envelope=null;queueRelease(entry.writer);entry.writer=null;
    if(cancel) {try{entry.authority.cancel();}catch{cleanupBlocked=true;}}
  }
  function assertEntry(entry) {
    privateGuard();
    if(entry.disposed||entries.get(entry.id)!==entry)fail('MEMORY_SNAPSHOT_STALE');
    try{authorityCurrent(entry.authority);entry.writer.assertCurrent();}
    catch(error){dispose(entry,{cancel:true});throw publicFailure(error);}
  }
  function descriptor(entry) {
    const envelope=entry.envelope;
    return freeze({snapshotId:entry.id,projectId:envelope.projectId,revision:envelope.revision,policy:'local_only',
      noteIds:envelope.notes.map(note=>note.id),sourceIds:envelope.notes.map(note=>note.source.id),contextBytes:entry.contextBytes,snapshotBytes:entry.bytes});
  }
  function resolved(authority,echoedReference) {
    privateGuard();
    if(!authority) {if(echoedReference!==undefined)fail('MEMORY_SNAPSHOT_INVALID');return null;}
    authorityValue(authority);
    const reference=authority.memoryReference;
    if(reference===null) {if(echoedReference!==undefined)fail('MEMORY_SNAPSHOT_INVALID');return null;}
    if(!exact(reference,['snapshotId'])||!hex(reference.snapshotId))fail('MEMORY_SNAPSHOT_INVALID');
    if(echoedReference!==undefined&&(!exact(echoedReference,['snapshotId'])||echoedReference.snapshotId!==reference.snapshotId))fail('MEMORY_SNAPSHOT_INVALID');
    const entry=entries.get(reference.snapshotId);
    if(!entry)fail('MEMORY_SNAPSHOT_STALE');
    if(entry.authority.identity!==authority.identity)fail('MEMORY_SNAPSHOT_INVALID');
    assertEntry(entry);return entry;
  }
  async function awaitRead(promise,authority) {
    // Observe a read immediately: a synchronous precheck may refuse before the
    // race is installed, while the already-started read can reject later.
    const observed=Promise.resolve(promise);observed.catch(()=>{});
    authorityCurrent(authority);
    let rejectAbort;const aborted=new Promise((resolve,reject)=>{rejectAbort=reject;});
    const abort=()=>rejectAbort(new ProjectMemoryError(authority.status()?.error==='REQUEST_DEADLINE_EXCEEDED'
      ?'MEMORY_SNAPSHOT_EXPIRED':'MEMORY_SNAPSHOT_STALE'));
    authority.signal.addEventListener('abort',abort,{once:true});
    try{if(authority.signal.aborted)abort();return await Promise.race([observed,aborted]);}
    finally{authority.signal.removeEventListener('abort',abort);}
  }
  const manager={
    async createForInteraction({selection,authority}={}) {
      privateGuard();const selected=validateProjectMemorySelection(selection);authorityValue(authority,{preparing:true});authorityCurrent(authority);
      if(authority.memoryReference!==null||pending.has(authority.identity))fail('MEMORY_SNAPSHOT_INVALID');
      const refuseFresh=code=>{try{authority.cancel();}catch{cleanupBlocked=true;}fail(code);};
      if(closed||cleanupBlocked)refuseFresh('MEMORY_SNAPSHOT_UNAVAILABLE');
      if(entries.size+pending.size>=maxSnapshots)refuseFresh('MEMORY_SNAPSHOT_CAPACITY');
      const before=generation;
      let done;const preparation={authority,done:new Promise(resolve=>{done=resolve;})};pending.set(authority.identity,preparation);
      let writer=null,entry=null;
      try {
        const store=getStore();writer=await store.acquireRecallLease();
        if(!writer||typeof writer.assertCurrent!=='function'||typeof writer.release!=='function')fail('MEMORY_SNAPSHOT_UNAVAILABLE');
        authorityCurrent(authority);writer.assertCurrent();
        const selectedRecords=await awaitRead(store.readSnapshot(selected.projectId,selected.noteIds,selected.revision),authority);
        authorityCurrent(authority);writer.assertCurrent();
        if(closed||generation!==before)fail('MEMORY_SNAPSHOT_STALE');
        if(selectedRecords?.projectId!==selected.projectId||selectedRecords.revision!==selected.revision||selectedRecords.enabled!==true
          ||!Array.isArray(selectedRecords.notes)||selectedRecords.notes.length!==selected.noteIds.length
          ||!selectedRecords.notes.every((note,index)=>note&&note.id===selected.noteIds[index]&&note.approved===true&&note.policy==='local_only'&&object(note.source)))
          fail('MEMORY_SNAPSHOT_INVALID');
        const notes=selectedRecords.notes.map(projectMemoryExecutionNote),id=crypto.randomBytes(32).toString('hex');
        const reference=formatProjectMemoryReference({projectId:selected.projectId,revision:selected.revision,notes});
        const contextBytes=Buffer.byteLength(reference,'utf8');if(contextBytes>1024)fail('MEMORY_CONTEXT_TOO_LARGE');
        const envelope=freeze({snapshotId:id,projectId:selected.projectId,revision:selected.revision,policy:'local_only',notes,reference});
        const bytes=Buffer.byteLength(JSON.stringify(envelope),'utf8');
        if(bytes>maxSnapshotBytes)fail('MEMORY_SNAPSHOT_TOO_LARGE');
        if(totalBytes+bytes>maxTotalBytes||entries.size>=maxSnapshots)fail('MEMORY_SNAPSHOT_CAPACITY');
        entry={id,envelope,bytes,contextBytes,authority,writer,disposed:false,onAbort:null,context:null};
        entry.context=issueProjectMemoryContext({snapshotId:id,reference,assertCurrent:()=>assertEntry(entry)});
        const bound=Object.freeze({snapshotId:id});authority.bindMemoryReference(bound);
        entries.set(id,entry);totalBytes+=bytes;writer=null;
        entry.onAbort=()=>dispose(entry);authority.signal.addEventListener('abort',entry.onAbort,{once:true});
        assertEntry(entry);return {reference:bound,metadata:descriptor(entry)};
      } catch(error) {
        if(entry)dispose(entry,{cancel:true});else {queueRelease(writer);writer=null;try{authority.cancel();}catch{cleanupBlocked=true;}}
        throw publicFailure(error);
      } finally {pending.delete(authority.identity);done();}
    },
    resolveForInteraction(authority,echoedReference) {return resolved(authority,echoedReference)?.context??null;},
    // Experimental trusted in-process consumer only. The existing recall lease,
    // private guard and interaction identity remain the authorities.
    withSelectedNoteData(authority,work) {
      const entry=resolved(authority);
      if(!entry||typeof work!=='function')fail('MEMORY_SNAPSHOT_INVALID');
      return withProjectMemoryContext(entry.context,()=>{
        const result=work(entry.envelope.notes);
        if(result&&typeof result.then==='function'){
          Promise.resolve(result).catch(()=>{});
          fail('MEMORY_SNAPSHOT_INVALID');
        }
        assertEntry(entry);
        return result;
      });
    },
    describeForInteraction(authority) {const entry=resolved(authority);return entry?descriptor(entry):null;},
    invalidateProject(projectId) {
      if(!slug(projectId))fail('MEMORY_SELECTION_INVALID');
      generation++;
      const affected=[...entries.values()].filter(entry=>entry.envelope.projectId===projectId);
      // Revoke every affected body first; cancellation cannot expose a sibling
      // as still-current if an abort callback runs synchronously.
      for(const entry of affected)dispose(entry);
      for(const entry of affected){try{entry.authority.invalidateMemoryReference();}catch{cleanupBlocked=true;}}
    },
    disposeForInteraction(authority) {const entry=resolved(authority);if(entry)dispose(entry,{cancel:true});},
    async flushReleases() {while(releaseJobs)await releases;if(cleanupBlocked)fail('MEMORY_SNAPSHOT_UNAVAILABLE');},
    stats:()=>({activeSnapshots:entries.size,pendingSelections:pending.size,totalBytes,cleanupBlocked}),
    async close() {
      closed=true;generation++;
      for(const entry of [...entries.values()])dispose(entry,{cancel:true});
      const waiting=[...pending.values()];for(const preparation of waiting){try{preparation.authority.cancel();}catch{cleanupBlocked=true;}}
      await Promise.allSettled(waiting.map(preparation=>preparation.done));await manager.flushReleases();
    }
  };
  return manager;
}
