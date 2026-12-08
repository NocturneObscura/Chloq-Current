// Explicit records controller. No startup reads, persistent browser cache or AI writes.
const errorCodes=new Set(['MEMORY_PRIVATE_FORBIDDEN','MEMORY_REQUEST_INVALID','MEMORY_PAYLOAD_TOO_LARGE',
  'MEMORY_RECORD_TOO_LARGE','MEMORY_QUOTA_EXCEEDED','MEMORY_REVISION_CONFLICT','MEMORY_NOTE_NOT_FOUND',
  'MEMORY_STORAGE_UNSAFE','MEMORY_STORAGE_CORRUPT','MEMORY_STORAGE_UNAVAILABLE','MEMORY_RECOVERY_REQUIRED',
  'PREVIEW_STORAGE_DISABLED','MEMORY_COMMIT_UNCERTAIN','MEMORY_STORE_BUSY','MEMORY_REQUEST_EXPIRED']);
const copy=value=>structuredClone(value);
const privateMarker=text=>typeof text==='string'&&/(^|\s)#private\b/i.test(text);
const slug=value=>typeof value==='string'&&/^[a-z][a-z0-9_-]{0,47}$/.test(value);
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const text=value=>typeof value==='string'&&value.length>0&&value.length<=80;
function validProject(project,id) {
  return object(project)&&project.projectId===id&&typeof project.enabled==='boolean'
    &&Array.isArray(project.notes)&&project.notes.length<=32
    &&(project.enabled?text(project.revision):project.revision===null&&project.notes.length===0)
    &&project.notes.every(note=>object(note)&&text(note.id)&&text(note.revision)&&typeof note.text==='string'
      &&note.approved===true&&note.policy==='local_only'&&object(note.source)&&text(note.source.id)
      &&['label','reference','excerpt','excerptSha256'].every(key=>typeof note.source[key]==='string'));
}
async function transport(action,body,{signal}) {
  const response=await fetch('/api/project-memory/'+action,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(body),signal,redirect:'error',cache:'no-store'});
  const result=await response.json();return response.ok?result:{ok:false,error:result?.error};
}

const catalogFailure=code=>Object.assign(new Error(code),{code});
async function catalogRequest(body,{signal}) {
  return fetch('/api/project-memory/catalog',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(body),signal,redirect:'error',cache:'no-store'});
}
async function catalogJson(response,signal) {
  const reject=()=>{throw catalogFailure('MEMORY_REQUEST_FAILED');};
  if(Number(response?.headers?.get?.('content-length'))>1024) {
    try{response.body?.cancel?.()?.catch(()=>{});}catch{}
    reject();
  }
  if(!response?.body?.getReader)reject();
  const reader=response.body.getReader(),buffer=new Uint8Array(1024);let size=0,cancel;
  const aborted=new Promise((_,reject)=>{
    cancel=()=>{try{reader.cancel(signal.reason)?.catch(()=>{});}catch{}reject(signal.reason);};
    signal.addEventListener('abort',cancel,{once:true});
  });
  try {
    signal.throwIfAborted();
    while(true) {
      const {done,value}=await Promise.race([reader.read(),aborted]);signal.throwIfAborted();
      if(done)break;
      if(!(value instanceof Uint8Array)||size+value.byteLength>1024) {
        try{reader.cancel()?.catch(()=>{});}catch{}
        reject();
      }
      buffer.set(value,size);size+=value.byteLength;
    }
    try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buffer.subarray(0,size)));}catch{reject();}
  } finally {signal.removeEventListener('abort',cancel);try{reader.releaseLock();}catch{}}
}

// Explicit names-only UI projection. The server validates complete local records.
// One owner bounds fetch and body consumption; abort is not producer cooperation.
export function createProjectCatalogController({request=catalogRequest,render=()=>{},isAllowed=()=>true}={}) {
  let generation=0,pending=null;
  const state={projects:[],busy:false,status:'closed',error:null};
  const notify=()=>render(copy(state));
  const owns=run=>pending===run&&generation===run.generation;
  function cancel(run) {
    if(!run)return;
    clearTimeout(run.timer);run.reject(catalogFailure('MEMORY_REQUEST_CANCELLED'));
    run.controller.abort();
  }
  function clear() {
    const previous=pending;pending=null;generation++;
    Object.assign(state,{projects:[],busy:false,status:'closed',error:null});notify();cancel(previous);
  }
  async function show(scope={}) {
    const privacyToken=scope?.privacyToken;
    if(!isAllowed()){clear();return false;}
    const previous=pending,run={generation:++generation,controller:new AbortController()};
    const stopped=new Promise((_,reject)=>run.reject=reject);stopped.catch(()=>{});
    pending=run;Object.assign(state,{projects:[],busy:true,status:'loading',error:null});
    run.timer=setTimeout(()=>{
      if(!owns(run))return;
      pending=null;generation++;
      Object.assign(state,{projects:[],busy:false,status:'error',error:'MEMORY_REQUEST_EXPIRED'});
      notify();run.reject(catalogFailure('MEMORY_REQUEST_EXPIRED'));run.controller.abort();
    },15000);
    let published=false;
    try {
      notify();cancel(previous);
      if(!owns(run)||!isAllowed())return false;
      const body={enabled:true,privateMode:false,...(privacyToken!=null?{privacyToken}:{})};
      const operation=(async()=>{
        const response=await request(body,{signal:run.controller.signal});
        run.controller.signal.throwIfAborted();
        const result=await catalogJson(response,run.controller.signal);
        if(!response.ok)throw catalogFailure(object(result)&&Object.keys(result).length===2&&result.ok===false
          &&errorCodes.has(result.error)?result.error:'MEMORY_REQUEST_FAILED');
        if(!object(result)||Object.keys(result).length!==2||result.ok!==true||!Array.isArray(result.projects)
          ||result.projects.length>16||!result.projects.every((id,index)=>slug(id)&&(index===0||result.projects[index-1]<id)))
          throw catalogFailure('MEMORY_REQUEST_FAILED');
        return result.projects;
      })();
      const projects=await Promise.race([operation,stopped]);
      if(!owns(run)||!isAllowed())return false;
      Object.assign(state,{projects:[...projects],status:projects.length?'loaded':'empty',error:null});published=true;
    } catch(error) {
      if(!owns(run))return false;
      Object.assign(state,{projects:[],status:'error',error:errorCodes.has(error?.code)?error.code:'MEMORY_REQUEST_FAILED'});
    } finally {
      if(owns(run)) {
        clearTimeout(run.timer);pending=null;state.busy=false;
        if(!isAllowed())Object.assign(state,{projects:[],status:'closed',error:null});
        notify();
      }
    }
    return published&&generation===run.generation&&['loaded','empty'].includes(state.status);
  }
  notify();return {snapshot:()=>copy(state),show,clear};
}

export function createProjectMemoryController({request=transport,render=()=>{},beforeMutation=()=>{}}={}) {
  const state={projectId:'chloq',enabled:false,privateMode:false,busy:false,revision:null,notes:[],selectionSizing:null,status:'closed',error:null,generation:0};
  let pending=null,privacyToken=null;
  const notify=()=>render(copy(state));
  const active=run=>pending===run&&state.generation===run.generation&&state.projectId===run.projectId&&state.enabled&&!state.privateMode;
  function reset(status) {
    state.generation++;pending?.controller.abort();pending=null;
    Object.assign(state,{enabled:false,busy:false,revision:null,notes:[],selectionSizing:null,status,error:null});notify();
  }
  async function command(action,extra={}) {
    if(!state.enabled||state.privateMode||state.busy||!slug(state.projectId))return false;
    const target={generation:state.generation,projectId:state.projectId,revision:state.revision},payload=copy(extra);
    if(action!=='list')beforeMutation(target.projectId);
    if(!state.enabled||state.privateMode||state.busy||state.generation!==target.generation
      ||state.projectId!==target.projectId||state.revision!==target.revision)return false;
    const run={...target,controller:new AbortController()};
    pending=run;state.busy=true;state.error=null;
    state.status={list:'loading',save:'saving',delete:'deleting',disable:'forgetting'}[action];
    let completed=false,acknowledgedRevision;
    try {
      notify();
      if(!active(run)||state.revision!==run.revision)return false;
      const result=await request(action,{projectId:run.projectId,enabled:true,privateMode:false,
        ...(privacyToken?{privacyToken}:{}),...payload},{signal:run.controller.signal});
      if(!active(run))return false;
      if(result?.ok!==true)throw new Error(errorCodes.has(result?.error)?result.error:'MEMORY_REQUEST_FAILED');
      if(!validProject(result.project,run.projectId)||(action==='save'&&!result.project.enabled)
        ||(action==='disable'&&result.project.enabled))throw new Error('MEMORY_REQUEST_FAILED');
      state.revision=result.project.revision;state.notes=copy(result.project.notes);state.selectionSizing=copy(result.selectionSizing??null);
      state.status={list:'loaded',save:'saved',delete:'deleted',disable:'forgotten'}[action];state.error=null;
      completed=true;acknowledgedRevision=state.revision;
    } catch(error) {
      if(!active(run))return false;
      state.error=errorCodes.has(error?.message)?error.message:'MEMORY_REQUEST_FAILED';state.status='error';return false;
    } finally {
      if(active(run)) {pending=null;state.busy=false;notify();}
    }
    // The durable operation may have succeeded while final render revoked this
    // UI target. A stale acknowledgement must not clear a newer draft.
    return completed&&pending===null&&!state.busy&&!state.error&&state.enabled&&!state.privateMode
      &&state.generation===run.generation&&state.projectId===run.projectId&&state.revision===acknowledgedRevision;
  }
  const controller={
    snapshot:()=>copy(state),
    setProject(projectId) {
      state.projectId=slug(projectId)?projectId:'';reset(state.privateMode?'private':'closed');
      if(!state.projectId){state.error='MEMORY_REQUEST_INVALID';state.status='error';notify();}
    },
    setPrivacy(scope={}) {
      state.privateMode=scope.privateMode!==false;
      privacyToken=typeof scope.privacyToken==='string'?scope.privacyToken:null;
      reset(state.privateMode?'private':'closed');
    },
    close(){reset(state.privateMode?'private':'closed');},
    async open() {
      if(state.privateMode||!slug(state.projectId)||state.busy)return false;
      state.enabled=true;return command('list');
    },
    reload:()=>command('list'),
    async save(note) {
      if(!state.enabled||state.privateMode||state.busy)return false;
      const strings=[note?.text,note?.source?.label,note?.source?.reference,note?.source?.excerpt,note?.source?.assertedSha256];
      if(note?.approved!==true||strings.some(privateMarker)) {
        state.error=strings.some(privateMarker)?'MEMORY_PRIVATE_FORBIDDEN':'MEMORY_REQUEST_INVALID';state.status='error';notify();return false;
      }
      return command('save',{expectedRevision:state.revision,note});
    },
    remove:noteId=>command('delete',{expectedRevision:state.revision,noteId}),
    forgetProject:()=>command('disable',{expectedRevision:state.revision})
  };
  notify();return controller;
}

// Volatile selection authority is separate from records/drafts. Retain only
// IDs/revision/source IDs and exact byte counts across disclosure collapse.
export function createProjectMemorySelection({onChange=()=>{}}={}) {
  let state={selection:null,sourceIds:[],contextBytes:0,error:null};
  function commit(next) {
    const changed=JSON.stringify(state.selection)!==JSON.stringify(next.selection);
    const enteredLocalReference=state.selection===null&&next.selection!==null;
    state=next;if(changed)onChange(copy(state),{enteredLocalReference});return true;
  }
  const clear=()=>commit({selection:null,sourceIds:[],contextBytes:0,error:null});
  const invalid=error=>{state.error=error;return false;};
  return {
    snapshot:()=>copy(state),clear,
    beforeMutation(projectId){if(state.selection?.projectId===projectId)clear();},
    reconcile(project) {
      const selected=state.selection;
      if(selected?.projectId===project.projectId&&(!project.enabled||project.revision!==selected.revision
        ||!selected.noteIds.every((id,index)=>project.notes.some(note=>note.id===id&&note.source?.id===state.sourceIds[index]))))clear();
    },
    select(project,sizing,noteId,checked) {
      if(!validProject(project,project?.projectId)||!project.enabled||!slug(project.projectId)||typeof checked!=='boolean'
        ||!project.notes.some(note=>note.id===noteId)||!object(sizing)||sizing.maxContextBytes!==1024
        ||!Number.isInteger(sizing.baseBytes)||sizing.baseBytes<1||sizing.baseBytes>1024
        ||!Array.isArray(sizing.notes)||sizing.notes.length!==project.notes.length
        ||new Set(sizing.notes.map(row=>row?.id)).size!==project.notes.length
        ||!sizing.notes.every(row=>object(row)&&project.notes.some(note=>note.id===row.id)&&Number.isInteger(row.bytes)&&row.bytes>0&&row.bytes<=2048))
        return invalid('MEMORY_SELECTION_INVALID');
      const previous=state.selection,ids=new Set(previous?.projectId===project.projectId&&previous.revision===project.revision?previous.noteIds:[]);
      if(checked)ids.add(noteId);else ids.delete(noteId);
      const notes=project.notes.filter(note=>ids.has(note.id));
      if(!notes.length)return clear();
      const contextBytes=sizing.baseBytes+notes.reduce((bytes,note)=>bytes+sizing.notes.find(row=>row.id===note.id).bytes,0)+notes.length-1;
      if(contextBytes>1024)return invalid('MEMORY_CONTEXT_TOO_LARGE');
      return commit({selection:{enabled:true,projectId:project.projectId,revision:project.revision,noteIds:notes.map(note=>note.id)},
        sourceIds:notes.map(note=>note.source.id),contextBytes,error:null});
    }
  };
}

// UI admission estimate only; the store validates the actual record and revision.
export function projectNoteSizeIssue(note) {
  const source=note?.source;
  const fields=[['Note',note?.text,1024],['Source label',source?.label,128],['Source reference',source?.reference??'',256],['Source excerpt',source?.excerpt,1024],['Supplied hash',source?.assertedSha256??'',64]];
  for(const[name,value,limit]of fields) {
    if(typeof value!=='string')return 'Check the note and source fields before copying or saving.';
    const size=new TextEncoder().encode(value).length;
    if(size>limit)return `${name} needs ${size} UTF8 bytes; limit ${limit}. Edit it explicitly; nothing was shortened.`;
  }
  // Max valid revision length:36 UUID + colon +16 sequence digits. Reserve real
  // stored IDs/checksum/policy overhead without claiming these are actual IDs.
  const revision='00000000-0000-4000-8000-000000000000:9007199254740991';
  const record={id:'n:'+revision,revision,text:note.text,approved:true,policy:'local_only',
    source:{label:source.label,reference:source.reference??'',excerpt:source.excerpt,
      ...(source.assertedSha256?{assertedSha256:source.assertedSha256}:{}),id:'s:'+revision,excerptSha256:'0'.repeat(64)}};
  const size=new TextEncoder().encode(JSON.stringify(record)).length;
  return size>2048?`Conservative saved-record size is ${size} bytes; limit 2048. Edit the note or source explicitly; nothing was shortened.`:null;
}
export function prepareSearchSourceDraft(candidate) {
  const invalid=()=>({ok:false,message:'This retrieved source is unavailable for note preparation.'});
  if(!object(candidate)||Object.keys(candidate).length!==5
    ||!['title','url','snippet','acquisition','retrievedAt'].every(key=>Object.hasOwn(candidate,key))
    ||!['duckduckgo_html','duckduckgo_api'].includes(candidate.acquisition)
    ||![candidate.title,candidate.url,candidate.snippet].every(value=>typeof value==='string'&&!privateMarker(value))
    ||typeof candidate.retrievedAt!=='string'||candidate.retrievedAt.length!==24)return invalid();
  try {
    if(new Date(candidate.retrievedAt).toISOString()!==candidate.retrievedAt)return invalid();
    const url=new URL(candidate.url);
    if(!['http:','https:'].includes(url.protocol)||url.username||url.password||/[\x00-\x20\x7f]/.test(candidate.url)||!candidate.snippet.trim())return invalid();
  }catch{return invalid();}
  const source={label:`${candidate.acquisition==='duckduckgo_html'?'DDG snippet':'DDG instant answer'} · ${candidate.retrievedAt} · ${candidate.title}`,
    reference:candidate.url,excerpt:candidate.snippet};
  const message=projectNoteSizeIssue({text:'x',source});
  return message?{ok:false,message}:{ok:true,source};
}
