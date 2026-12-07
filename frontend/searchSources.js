// Volatile snippets and explicit draft handoff. No transport, persistence or URL actions.
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const keys=(value,names)=>object(value)&&Object.keys(value).length===names.length&&names.every(name=>Object.hasOwn(value,name));
const bytes=value=>new TextEncoder().encode(value).length;
const text=(value,max)=>typeof value==='string'&&value.length<=max&&bytes(value)<=max&&!/(^|\s)#private\b/i.test(value);
function validatedPacket(value,taskId) {
  if(!keys(value,['schemaVersion','snapshotId','taskId','acquisition','retrievedAt','results'])||value.schemaVersion!==1
    ||value.taskId!==taskId||!Number.isSafeInteger(taskId)||taskId<1
    ||typeof value.snapshotId!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value.snapshotId)
    ||!['duckduckgo_html','duckduckgo_api'].includes(value.acquisition)
    ||typeof value.retrievedAt!=='string'||value.retrievedAt.length!==24
    ||!Array.isArray(value.results)||!value.results.length||value.results.length>5)return null;
  try {if(new Date(value.retrievedAt).toISOString()!==value.retrievedAt)return null;}catch{return null;}
  for(const row of value.results) {
    if(!keys(row,['title','url','snippet'])||!text(row.title,512)||!text(row.url,2048)||!text(row.snippet,4096)||!row.snippet.trim())return null;
    try {const url=new URL(row.url);if(!['http:','https:'].includes(url.protocol)||url.username||url.password||/[\x00-\x20\x7f]/.test(row.url))return null;}catch{return null;}
  }
  if(bytes(JSON.stringify(value.results))>12000||bytes(JSON.stringify(value))>14000)return null;
  return Object.freeze({...value,results:Object.freeze(value.results.map(row=>Object.freeze({...row})))});
}
export function createSearchSourceInspector({document,isAllowed=()=>false,draftTarget=()=>null,onSourcesInvalidated=()=>{}}={}) {
  let generation=0,retainedBytes=0;const turns=new WeakMap(),retained=new Set();
  const stateFor=token=>token&&turns.get(token);
  const active=state=>state&&state.generation===generation&&isAllowed();
  function release(entry) {
    if(retained.delete(entry)){retainedBytes-=entry.bytes;entry.packet=null;entry.buttons=[];onSourcesInvalidated();refreshDraftAvailability();}
  }
  function refreshDraftAvailability() {
    const availability=draftTarget()?.availability?.()??{ok:false,message:'Open and load project notes explicitly first.'};
    for(const entry of retained)for(const button of entry.buttons??[]) {
      button.disabled=!availability.ok||!isAllowed();button.title=availability.ok?'Prepare an unapproved draft; saving requires review.':availability.message;
    }
  }
  function prepareDraft(entry,index,notice) {
    const currentGeneration=generation;
    const isCurrent=()=>generation===currentGeneration&&retained.has(entry)&&Boolean(entry.packet)&&isAllowed();
    if(!isCurrent())return;
    const packet=entry.packet,row=packet.results[index];
    const candidate=Object.freeze({title:row.title,url:row.url,snippet:row.snippet,acquisition:packet.acquisition,retrievedAt:packet.retrievedAt});
    const result=draftTarget()?.prepare?.(candidate,isCurrent)??{ok:false,message:'Open and load project notes explicitly first.'};
    notice.textContent=result.message;refreshDraftAvailability();
  }
  const element=(tag,content,className)=>{const node=document.createElement(tag);if(content!==undefined)node.textContent=content;if(className)node.className=className;return node;};
  return {
    beginTurn(){const token=Object.freeze({});turns.set(token,{generation,allowed:isAllowed(),entries:new Map()});return token;},
    accept(token,taskId,result) {
      const state=stateFor(token);if(!active(state)||!state.allowed)return 'ignored';
      if(state.entries.has(taskId))return 'ignored';
      if(!result?.source_inspection&&!result?.web_augmented)return 'ignored';
      const value=result?.source_inspection;
      const packet=result?.taskId===taskId&&result.private_mode!==true&&result.privateMode!==true&&!result.project_memory
        &&keys(value,['status','packet'])&&value.status==='available'?validatedPacket(value.packet,taskId):null;
      const size=packet?bytes(JSON.stringify(packet)):0;
      if(!packet||retainedBytes+size>65536) {
        state.entries.set(taskId,{taskId,packet:null,bytes:0,mounted:false,limit:Boolean(packet)});return 'unavailable';
      }
      const entry={taskId,packet,bytes:size,mounted:false,node:null,buttons:[]};retainedBytes+=size;retained.add(entry);state.entries.set(taskId,entry);return 'stored';
    },
    mount(token,target) {
      const state=stateFor(token);if(!active(state)||!state.allowed||!target)return;
      for(const entry of state.entries.values()) {
        if(entry.mounted)continue;entry.mounted=true;
        if(!entry.packet){target.append(element('p',entry.limit?'Retrieved source inspection unavailable: this conversation limit is full. Clear older retrieved sources or start a new conversation; this packet was not retained.':'Retrieved source inspection unavailable for task '+entry.taskId+'. Nothing was shortened or saved.','search-source-inspection'));continue;}
        if(!retained.has(entry))continue;
        const packet=entry.packet,view=element('details',undefined,'search-source-inspection');entry.node=view;
        view.append(element('summary','Retrieved search snippets for task '+entry.taskId),
          element('p','Search snippets or instant answers; not verified source pages. These may have fed an extractor rather than the final model. Nothing is saved automatically.'),
          element('p','Method: '+(packet.acquisition==='duckduckgo_html'?'DuckDuckGo search snippets':'DuckDuckGo instant answers')+' · Retrieved: '+packet.retrievedAt+' · Retrieval time is not publication time.'));
        for(const [index,row]of packet.results.entries()) {
          const article=element('article');article.append(element('h4',row.title),element('p',row.url,'search-source-reference'),element('pre',row.snippet,'search-source-snippet'));
          const prepare=element('button','Prepare note draft','search-source-prepare-note'),notice=element('p');prepare.type='button';notice.setAttribute?.('role','status');
          prepare.addEventListener('click',()=>prepareDraft(entry,index,notice));entry.buttons.push(prepare);article.append(prepare,notice);view.append(article);
        }
        const clear=element('button','Clear these retrieved sources');clear.type='button';
        clear.addEventListener('click',()=>{release(entry);view.replaceChildren(element('p','Retrieved sources cleared. They will not reload automatically.'));});
        view.append(clear);target.append(view);refreshDraftAvailability();
      }
    },
    refreshDraftAvailability,
    endTurn(token){const state=stateFor(token);if(!state)return;for(const entry of state.entries.values())if(!entry.mounted)release(entry);turns.delete(token);},
    reset(){generation++;for(const entry of retained){entry.node?.remove();release(entry);}for(const node of document.querySelectorAll('.search-source-inspection'))node.remove();}
  };
}
if(typeof window!=='undefined'&&typeof document!=='undefined') {
  window.chloqSearchSources=createSearchSourceInspector({document,isAllowed:()=>window.getConversationPrivacyState?.()?.privateMode===false&&!window.getProjectMemorySelection?.()?.selection,
    draftTarget:()=>window.chloqProjectMemoryDraft,onSourcesInvalidated:()=>window.chloqProjectMemoryDraft?.reconcile()});
  window.chloqSourceContextChanged=()=>window.chloqSearchSources.reset();
}
