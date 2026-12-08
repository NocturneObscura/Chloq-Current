import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
import * as memory from '../frontend/projectMemory.js';
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve};};
const flush=async()=>{for(let n=0;n<12;n++)await Promise.resolve();};
const saved={id:'n:1',revision:'note:1',text:'PUBLIC alpha',approved:true,policy:'local_only',source:{id:'s:1',label:'PUBLIC label',reference:'fixture:public',excerpt:'PUBLIC source',excerptSha256:'a'.repeat(64)}};
const descendants=(node,match)=>node.children.flatMap(child=>[...(match(child)?[child]:[]),...descendants(child,match)]);
function fixture({catalogRequest,sourceChanged,contextChanged,onSelection,saveResponse,reloadResponse,initialNotes=[saved]}={}){
 let notes=structuredClone(initialNotes),listCount=0;
 const nodes=new Map(),requests=[],events=[],counts={renders:0,reconciles:0,refreshes:0};let controller,catalog,privacy={privateMode:false};const document={};
 function element(tag='div'){return{tagName:tag.toUpperCase(),value:'',textContent:'',children:[],listeners:{},disabled:false,hidden:false,checked:false,open:false,scrollTop:0,classList:{toggle(){},add(){},remove(){}},append(...c){this.children.push(...c);},appendChild(c){this.append(c);return c;},replaceChildren(...c){this.children=[...c];},addEventListener(name,fn){(this.listeners[name]??=[]).push(fn);},dispatchEvent(e){for(const fn of this.listeners[e.type]??[])fn(e);return true;},emit(type){this.dispatchEvent({type,preventDefault(){}});},focus(){document.activeElement=this;},querySelector(s){return s==='.memory-body'?get('body'):s===':scope > summary'?get('panel-summary'):null;}};}
 const get=id=>{if(!nodes.has(id))nodes.set(id,element());return nodes.get(id);};document.getElementById=get;document.createElement=element;get('memory-project-input').value='chloq';get('project-memory-panel').open=true;
 const window={getConversationPrivacyState:()=>privacy,chloqProjectContextChanged(){events.push('context');contextChanged?.(f);},chloqSourceContextChanged(){events.push('source');sourceChanged?.(f);},chloqMemorySelectionChanged(){events.push('selection');onSelection?.(f);},chloqSearchSources:{refreshDraftAvailability(){counts.refreshes++;}},confirm:()=>false};
 const context=vm.createContext({document,window,Event,TextEncoder,AbortController,structuredClone,console,
 ...memory,createProjectCatalogController:options=>{assert.equal(typeof memory.createProjectCatalogController,'function');catalog=memory.createProjectCatalogController({...options,request:(body,options)=>{requests.push({action:'catalog',body,options});return catalogRequest?catalogRequest(body,options):Promise.resolve(new Response(JSON.stringify({ok:true,projects:['chloq','garden']})));}});return catalog;},
 createProjectMemoryController:options=>{controller=memory.createProjectMemoryController({...options,render:state=>{counts.renders++;options.render(state);},request:async(action,body)=>{requests.push({action,body});if(action==='list'&&++listCount>1&&reloadResponse)return reloadResponse;if(action==='save'&&saveResponse)return saveResponse;if(action==='delete')notes=notes.filter(note=>note.id!==body.noteId);return{ok:true,project:{projectId:body.projectId,enabled:true,revision:action==='delete'?'project:2':'project:1',notes:structuredClone(notes)},selectionSizing:{maxContextBytes:1024,baseBytes:100,notes:notes.map(note=>({id:note.id,bytes:100}))}};}});return controller;},
 createProjectMemorySelection:options=>{const selection=memory.createProjectMemorySelection(options),old=selection.reconcile;selection.reconcile=(...args)=>{counts.reconciles++;return old(...args);};return selection;}});
 const f={get,window,requests,events,counts,controller:()=>controller,catalog:()=>catalog,context,replacePrivacy(next){privacy=next;},setPrivacy(next){privacy=next;window.chloqMemoryPrivacyChanged(next);},async load(){await controller.open();},async show(){get('memory-catalog-show').emit('click');await flush();},choose(id){get('memory-project-chooser').value=id;get('memory-project-chooser').emit('change');},manual(id){get('memory-project-input').value=id;get('memory-project-input').emit('change');},snapshot(){return JSON.stringify({state:controller.snapshot(),selection:window.getProjectMemorySelection(),fields:['memory-note-text','memory-source-label','memory-source-reference','memory-source-excerpt','memory-source-asserted-hash'].map(id=>get(id).value),approval:get('memory-approve').checked,find:get('memory-find-input').value});}};
 vm.runInContext(fs.readFileSync(new URL('../frontend/projectMemoryPanel.js',import.meta.url),'utf8').replace(/^import[^\n]*\n/,''),context);return f;
}
test('explicit Show renders only catalog and leaves draft, approval, Find, selection and note DOM untouched',async()=>{
 const f=fixture();assert.equal(f.requests.length,0);await f.load();const selected=descendants(f.get('memory-notes-list'),n=>n.tagName==='INPUT')[0];selected.checked=true;selected.emit('change');assert.ok(f.window.getProjectMemorySelection().selection);f.get('memory-note-text').value='PUBLIC unsaved';f.get('memory-approve').checked=true;f.get('memory-find-input').value='alpha';
 const before=f.snapshot(),counts={...f.counts},articles=f.get('memory-notes-list').children;await f.show();assert.equal(f.requests.at(-1).action,'catalog');assert.equal(f.snapshot(),before);assert.deepEqual(f.counts,counts);assert.equal(f.get('memory-notes-list').children,articles);assert.equal(f.get('memory-project-chooser').children.length,3);assert.equal(f.get('memory-project-chooser').value,'');
});
test('manual and chooser dirty or invalid switches preserve exact fields and committed project before callbacks',async()=>{
 for(const chooser of [false,true])for(const dirty of ['memory-note-text','memory-source-label','memory-source-reference','memory-source-excerpt','memory-source-asserted-hash','approval']){
  const f=fixture();await f.load();await f.show();if(dirty==='approval')f.get('memory-approve').checked=true;else f.get(dirty).value='PUBLIC programmatic draft';const before=f.snapshot(),events=f.events.length;
  chooser?f.choose('garden'):f.manual('garden');assert.equal(f.snapshot(),before);assert.equal(f.events.length,events);assert.equal(f.get('memory-project-input').value,'chloq');assert.match(f.get('memory-project-transition-status').textContent,/draft|saving/i);
 }
 const f=fixture();await f.load();const before=f.snapshot();f.manual('INVALID NAME');assert.equal(f.snapshot(),before);assert.match(f.get('memory-project-transition-status').textContent,/name/i);
});
test('same-ID change is a true no-op even with draft and selection',async()=>{
 const f=fixture();await f.load();f.get('memory-note-text').value='PUBLIC draft';const before=f.snapshot(),events=f.events.length,counts={...f.counts};f.manual('chloq');assert.equal(f.snapshot(),before);assert.equal(f.events.length,events);assert.deepEqual(f.counts,counts);
});
test('accepted chooser uses actual project change event, revokes names and requires separate Open',async()=>{
 const f=fixture();await f.load();await f.show();let changes=0;f.get('memory-project-input').addEventListener('change',()=>changes++);const before=f.requests.length;f.choose('garden');assert.equal(changes,1);assert.equal(f.controller().snapshot().projectId,'garden');assert.equal(f.controller().snapshot().enabled,false);assert.equal(f.get('memory-open-toggle').checked,false);assert.equal(f.requests.length,before);assert.deepEqual(f.catalog().snapshot().projects,[]);assert.equal(f.events.at(-1),'source');
});
test('close/private/superseding refresh revoke late lists; mutation busy blocks discovery and choosing',async()=>{
 const held=deferred(),save=deferred(),f=fixture({catalogRequest:()=>held.promise,saveResponse:save.promise});await f.load();await f.show();const request=f.requests.at(-1);const saving=f.controller().save({text:'PUBLIC save',approved:true,source:{label:'PUBLIC',excerpt:'PUBLIC'}});assert.equal(request.options.signal.aborted,true);assert.equal(f.get('memory-catalog-show').disabled,true);const before=f.snapshot();f.manual('garden');assert.equal(f.snapshot(),before);const n=f.requests.length;await f.show();assert.equal(f.requests.length,n);held.resolve(new Response(JSON.stringify({ok:true,projects:['late']})));await flush();assert.deepEqual(f.catalog().snapshot().projects,[]);save.resolve({ok:false,error:'MEMORY_STORAGE_UNAVAILABLE'});await saving;
 f.setPrivacy({privateMode:true});assert.deepEqual(f.catalog().snapshot().projects,[]);assert.equal(f.get('memory-project-chooser').children.length,1);f.setPrivacy({privateMode:false});assert.equal(f.requests.length,n);
});
test('source callback privacy reentry cannot finish an admitted project transition',async()=>{
 const f=fixture({sourceChanged:f=>f.setPrivacy({privateMode:true})});await f.load();f.manual('garden');assert.equal(f.controller().snapshot().projectId,'chloq');assert.equal(f.controller().snapshot().privateMode,true);assert.equal(f.get('memory-project-input').value,'chloq');
});
test('prepared source capture and editing survive refused switch until explicit New note',async()=>{
 const f=fixture();await f.load();const prepared=f.window.chloqProjectMemoryDraft.prepare({title:'PUBLIC title',url:'https://example.org/source',snippet:'PUBLIC exact source',acquisition:'duckduckgo_html',retrievedAt:'2026-11-14T00:00:00.000Z'},()=>true);assert.equal(prepared.ok,true);const before=f.snapshot();f.manual('garden');assert.equal(f.snapshot(),before);f.get('memory-new-button').emit('click');f.manual('garden');assert.equal(f.controller().snapshot().projectId,'garden');
});
test('editing and dirty flags guard transitions even when all actual fields were programmatically reset',async()=>{
 for(const chooser of [false,true]){
  const f=fixture();await f.load();await f.show();descendants(f.get('memory-notes-list'),n=>n.tagName==='BUTTON'&&n.textContent==='Edit note')[0].emit('click');
  for(const id of ['memory-note-text','memory-source-reference','memory-source-excerpt','memory-source-asserted-hash'])f.get(id).value='';f.get('memory-source-label').value='My project note';
  const before=f.snapshot(),events=f.events.length;chooser?f.choose('garden'):f.manual('garden');assert.equal(f.snapshot(),before);assert.equal(f.events.length,events);assert.match(f.get('memory-project-transition-status').textContent,/draft/i);
 }
});
test('pending manual and source saves cannot be retargeted or cleared by catalog controls',async()=>{
 for(const source of [false,true]){
  const pending=deferred(),f=fixture({saveResponse:pending.promise});await f.load();await f.show();
  if(source)assert.equal(f.window.chloqProjectMemoryDraft.prepare({title:'PUBLIC',url:'https://example.org/public',snippet:'PUBLIC source',acquisition:'duckduckgo_html',retrievedAt:'2026-11-14T00:00:00.000Z'},()=>true).ok,true);
  f.get('memory-note-text').value='PUBLIC pending';f.get('memory-source-excerpt').value='PUBLIC source';f.get('memory-approve').checked=true;f.get('memory-editor').emit('submit');await flush();assert.equal(f.controller().snapshot().busy,true);
  const before=f.snapshot(),events=f.events.length;f.manual('garden');assert.equal(f.snapshot(),before);assert.equal(f.events.length,events);assert.equal(f.get('memory-catalog-show').disabled,true);assert.equal(f.get('memory-project-chooser').disabled,true);
  pending.resolve({ok:false,error:'MEMORY_STORAGE_UNAVAILABLE'});await flush();
 }
});
test('close and private entry clear names before abort and late completion cannot restore them',async()=>{
 for(const privateEntry of [false,true]){
  const held=deferred(),f=fixture({catalogRequest:()=>held.promise});await f.show();const signal=f.requests[0].options.signal;
  if(privateEntry)f.setPrivacy({privateMode:true});else{f.get('project-memory-panel').open=false;f.get('project-memory-panel').emit('toggle');}
  assert.equal(signal.aborted,true);held.resolve(new Response(JSON.stringify({ok:true,projects:['late']})));await flush();assert.deepEqual(f.catalog().snapshot().projects,[]);assert.equal(f.get('memory-project-chooser').children.length,1);
 }
});
test('accepted transition checks each reentrant callback and selection clearing precedes the committed target',async()=>{
 const f=fixture();await f.load();const checkbox=descendants(f.get('memory-notes-list'),n=>n.tagName==='INPUT')[0];checkbox.checked=true;checkbox.emit('change');f.events.length=0;f.manual('garden');assert.deepEqual(f.events,['context','source','selection']);assert.equal(f.controller().snapshot().projectId,'garden');
 const interrupted=fixture({contextChanged:f=>f.setPrivacy({privateMode:true})});await interrupted.load();interrupted.events.length=0;interrupted.manual('garden');assert.deepEqual(interrupted.events,['context']);assert.equal(interrupted.controller().snapshot().projectId,'chloq');
 let interrupt=false;const selected=fixture({onSelection:f=>{if(interrupt)f.setPrivacy({privateMode:true});}});await selected.load();const choice=descendants(selected.get('memory-notes-list'),n=>n.tagName==='INPUT')[0];choice.checked=true;choice.emit('change');interrupt=true;selected.manual('garden');assert.equal(selected.controller().snapshot().privateMode,true);assert.equal(selected.controller().snapshot().projectId,'chloq');
});
test('empty, failed and expired listings preserve a prepared approved draft and never recommend reloading notes',async()=>{
 let mode='empty';const f=fixture({catalogRequest:async()=>{
  if(mode==='expired')throw Object.assign(Error('PUBLIC cause'),{code:'MEMORY_REQUEST_EXPIRED'});
  if(mode==='failed')throw Error('PUBLIC cause');
  return new Response(JSON.stringify({ok:true,projects:[]}));
 }});await f.load();assert.equal(f.window.chloqProjectMemoryDraft.prepare({title:'PUBLIC',url:'https://example.org/public',snippet:'PUBLIC source',acquisition:'duckduckgo_html',retrievedAt:'2026-11-14T00:00:00.000Z'},()=>true).ok,true);
 f.get('memory-note-text').value='PUBLIC exact draft';f.get('memory-approve').checked=true;f.get('memory-find-input').value='alpha';const before=f.snapshot(),counts={...f.counts};
 for(mode of ['empty','failed','expired']){await f.show();assert.equal(f.snapshot(),before);assert.deepEqual(f.counts,counts);assert.doesNotMatch(f.get('memory-catalog-status').textContent,/reload|check saved state|PUBLIC cause/i);if(mode!=='empty')assert.match(f.get('memory-catalog-status').textContent,/Show saved projects again/);}
});
test('a privacy-token change inside an accepted callback stops the old project transition',async()=>{
 const f=fixture({contextChanged:f=>f.replacePrivacy({privateMode:false,privacyToken:'PUBLIC_NEW_TOKEN'})});await f.load();f.manual('garden');assert.equal(f.controller().snapshot().projectId,'chloq');assert.equal(f.get('memory-project-input').value,'chloq');assert.deepEqual(f.events,['context']);
});

test('deleting an unrelated note preserves the current editor, but deleting its owner clears it',async()=>{
 const second={...structuredClone(saved),id:'n:2',revision:'note:2',text:'PUBLIC second'};
 const f=fixture({initialNotes:[saved,second]});await f.load();
 const buttons=label=>descendants(f.get('memory-notes-list'),n=>n.tagName==='BUTTON'&&n.textContent===label);
 buttons('Edit note')[0].emit('click');
 f.get('memory-note-text').value='Unsaved edited text';
 f.get('memory-source-excerpt').value='Unsaved excerpt';
 f.get('memory-note-text').emit('input');
 f.get('memory-approve').checked=true;
 buttons('Delete note')[1].emit('click');await flush();
 assert.deepEqual(f.controller().snapshot().notes.map(note=>note.id),[saved.id]);
 assert.equal(f.get('memory-note-text').value,'Unsaved edited text');
 assert.equal(f.get('memory-source-excerpt').value,'Unsaved excerpt');
 assert.equal(f.get('memory-approve').checked,true);
 buttons('Delete note')[0].emit('click');await flush();
 assert.deepEqual(f.controller().snapshot().notes,[]);
 assert.equal(f.get('memory-note-text').value,'');
 assert.equal(f.get('memory-approve').checked,false);
});

function activatePanelSummary(f) {
 const event=new Event('click',{cancelable:true});
 f.get('panel-summary').dispatchEvent(event);
 if(!event.defaultPrevented) {
  const panel=f.get('project-memory-panel');panel.open=!panel.open;panel.emit('toggle');
 }
 return event.defaultPrevented;
}
test('cancel on unsaved manual-note collapse keeps the open editor; confirmation closes and erases',async()=>{
 const f=fixture();await f.load();const editor=f.get('memory-note-text');
 editor.value='PUBLIC unsaved';editor.emit('input');f.get('memory-source-excerpt').value='PUBLIC unsaved excerpt';f.get('memory-approve').checked=true;
 const before=f.snapshot(),n=f.requests.length,questions=[];let discard=false;
 f.window.confirm=message=>{questions.push(message);return discard;};
 assert.equal(activatePanelSummary(f),true);assert.equal(f.get('project-memory-panel').open,true);
 assert.equal(f.snapshot(),before);assert.equal(f.requests.length,n);
 discard=true;assert.equal(activatePanelSummary(f),false);assert.equal(f.get('project-memory-panel').open,false);
 assert.equal(f.controller().snapshot().enabled,false);assert.equal(editor.value,'');assert.equal(f.get('memory-source-excerpt').value,'');
 assert.equal(f.get('memory-approve').checked,false);assert.equal(f.requests.length,n);assert.equal(questions.length,2);assert.match(questions[0],/discard/i);
});
test('clean, source-bound, programmatic close, and privacy resets never await discard consent',async()=>{
 for(const mode of ['clean','source','programmatic','privacy']){
  const f=fixture();await f.load();
  if(mode==='source'){assert.equal(f.window.chloqProjectMemoryDraft.prepare({title:'PUBLIC',url:'https://example.org',snippet:'PUBLIC source',acquisition:'duckduckgo_html',retrievedAt:'2026-11-14T00:00:00.000Z'},()=>true).ok,true);}
  if(mode!=='clean'){f.get('memory-note-text').value='PUBLIC temporary';f.get('memory-note-text').emit('input');}
  f.window.confirm=()=>assert.fail('No discard dialog expected: '+mode);const n=f.requests.length;
  if(mode==='privacy')f.setPrivacy({privateMode:true});
  else if(mode==='programmatic'){const panel=f.get('project-memory-panel');panel.open=false;panel.emit('toggle');}
  else assert.equal(activatePanelSummary(f),false);
  assert.equal(f.controller().snapshot().enabled,false);assert.equal(f.get('memory-note-text').value,'');
  assert.equal(f.get('memory-source-excerpt').value,'');assert.equal(f.requests.length,n);
 }
});

test('a delayed read-only reload cannot silently discard an ordinary draft on summary activation',async()=>{
 const pending=deferred(),f=fixture({reloadResponse:pending.promise});await f.load();
 f.get('memory-note-text').value='PUBLIC pending reload draft';f.get('memory-note-text').emit('input');
 f.get('memory-reload-button').emit('click');await flush();
 assert.equal(f.controller().snapshot().status,'loading');assert.equal(f.controller().snapshot().busy,true);
 let questions=0;f.window.confirm=()=>{questions++;return false;};
 assert.equal(activatePanelSummary(f),true);assert.equal(questions,1);
 assert.equal(f.controller().snapshot().busy,true);assert.equal(f.get('memory-note-text').value,'PUBLIC pending reload draft');
 f.setPrivacy({privateMode:true});pending.resolve({ok:false,error:'MEMORY_REQUEST_FAILED'});await flush();
 assert.equal(f.controller().snapshot().privateMode,true);assert.equal(f.get('memory-note-text').value,'');
 assert.deepEqual(f.requests.map(r=>r.action),['list','list']);
});

test('closing an already-submitted note remains an immediate revoke, not a promise to undo the save',async()=>{
 const pending=deferred(),f=fixture({saveResponse:pending.promise});await f.load();
 const note=f.get('memory-note-text');note.value='PUBLIC sent';note.emit('input');
 f.get('memory-source-excerpt').value='PUBLIC source';f.get('memory-approve').checked=true;
 f.get('memory-editor').emit('submit');await flush();assert.equal(f.controller().snapshot().status,'saving');
 f.window.confirm=()=>assert.fail('Do not block revocation after a save was sent');
 assert.equal(activatePanelSummary(f),false);assert.equal(f.controller().snapshot().enabled,false);assert.equal(note.value,'');
 pending.resolve({ok:true,project:{projectId:'chloq',enabled:true,revision:'project:2',notes:[saved]}});await flush();
 assert.equal(f.controller().snapshot().enabled,false);assert.equal(note.value,'');
 assert.deepEqual(f.requests.map(r=>r.action),['list','save']);
});
