import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {frontend,planFor,task} from './fixtures/final-memory-harness.mjs';
const response=(data,status=200)=>({ok:status>=200&&status<300,status,json:async()=>data});
test('Local only captures explicit network denials and requires server confirmation before consuming drafts',async()=>{
 for(const confirmed of [true,false]){
  const f=frontend({handler:async(url,body)=>{if(url!=='/api/orchestrate')return response({execution_status:'completed',model_used:'public',output:'PUBLIC answer'});const p=planFor([task(1,[],'general',body.prompt)]);if(confirmed)p.metadata.outbound_permissions={web:false,cloud:false};return response(p);}});
  f.get('execution-mode-select').value='local';await f.send('PUBLIC local request');
  assert.deepEqual(f.requests[0].body.outboundPermissions,{web:false,cloud:false});
  if(!confirmed){assert.equal(f.executions.length,0);assert.equal(f.get('prompt-input').value,'PUBLIC local request');}
  else assert.equal(f.executions.length,1);
 }
});
test('web-search consent remains independent from direct cloud selection',async()=>{
 const f=frontend({handler:async(url,body)=>{const p=planFor([task(1,[],'general',body.prompt)]);p.metadata.outbound_permissions={web:false,cloud:true};return response(p);}});
 f.get('allow-web-search').type='checkbox';f.get('allow-web-search').checked=false;await f.send('PUBLIC explanation');
 assert.deepEqual(f.requests[0].body.outboundPermissions,{web:false,cloud:true});
});
test('main input has an associated label and response announcements use a separate status region',()=>{
 const html=fs.readFileSync(new URL('../frontend/index.html',import.meta.url),'utf8');
 assert.match(html,/<label[^>]*for="prompt-input"/);assert.match(html,/id="answer-announcement"[^>]*role="status"[^>]*aria-live="polite"/);
});

test('missing required retrieval leaves the draft and does not execute a worker',async()=>{
 const f=frontend({handler:async()=>response({error:'REQUIRED_SEARCH_NOT_PLANNED'},503)});
 const prompt='Search the web for evidence about mint.';
 await f.send(prompt);
 assert.equal(f.get('prompt-input').value,prompt);
 assert.equal(f.executions.length,0);
 assert.match(f.shown.map(x=>x[1]).join(' '),/skipped required web search/);
});

test('sandbox sliders stay in the simulated preview while live chat uses measured hardware',async()=>{
 const f=frontend({handler:async(url,body)=>url.endsWith('orchestrate')
  ?response({...planFor([task(1,[],'general',body.prompt)]),metadata:{outbound_permissions:{web:false,cloud:true}}})
  :response({execution_status:'completed',output:'PUBLIC answer'})});
 f.run('isSandboxMode = true');
 await f.run('runSandboxScenario()');
 await f.send('PUBLIC real chat while sandbox remains open.');
 const [preview,live]=f.requests.filter(row=>row.url.endsWith('orchestrate'));
 assert.equal(preview.body.mockMode,true);
 assert.ok(preview.body.metrics);
 assert.equal(live.body.mockMode,false);
 assert.equal(Object.hasOwn(live.body,'metrics'),false);
 assert.equal(f.executions.length,1);
});

test('a simulation response in live chat leaves the draft untouched and dispatches no task',async()=>{
 const f=frontend({handler:async(url,body)=>{
  const plan=planFor([task(1,[],'general',body.prompt)]);
  plan.metadata.simulation_only=true;
  return response(plan);
 }});
 const prompt='PUBLIC keep this live draft.';
 await f.send(prompt);
 assert.equal(f.get('prompt-input').value,prompt);
 assert.equal(f.executions.length,0);
 assert.match(f.shown.map(x=>x[1]).join(' '),/routing simulation/);
});

for(const scope of ['private','notes'])test('Local Only survives entering and leaving '+scope+'; Hybrid still requires an explicit choice',async()=>{
 // Reject the first local plan at the application boundary; no provider is contacted.
 const f=frontend({handler:async()=>response({error:'PUBLIC_OFFLINE_FIXTURE'},503)});
 const mode=f.get('execution-mode-select'),web=f.get('allow-web-search'),draft=f.get('prompt-input');
 const choose=value=>{mode.value=value;mode.listeners.change();};
 web.type='checkbox';web.checked=true;choose('local');
 const transition=enabled=>{
  if(scope==='private') f.run('setConversationPrivacy('+enabled+')');
  else {
   f.context.window.getProjectMemorySelection=()=>enabled?{selection:{enabled:true,projectId:'garden'}}:{selection:null};
   f.run('window.chloqMemorySelectionChanged()');
  }
 };
 f.run('addToHistory("user","PUBLIC before scope")');draft.value='PUBLIC before scope';
 transition(true);
 assert.equal(f.requests.length,0);assert.deepEqual(f.history(),[]);assert.equal(draft.value,'');
 assert.equal(mode.disabled,true);assert.equal(web.disabled,true);assert.equal(web.checked,false);
 f.run('addToHistory("user","PUBLIC restricted")');draft.value='PUBLIC restricted';
 transition(false);
 assert.equal(f.requests.length,0);assert.deepEqual(f.history(),[]);assert.equal(draft.value,'');
 await f.send('PUBLIC ordinary after scope');
 assert.equal(f.requests.length,1);const first=f.requests[0].body;
 assert.deepEqual(first.outboundPermissions,{web:false,cloud:false});
 assert.deepEqual(first.conversationHistory,[]);assert.equal(first.privateMode,false);
 assert.equal(first.projectMemory,undefined);assert.equal(first.hasImage,false);
 assert.equal(mode.value,'local');assert.equal(mode.disabled,false);assert.equal(web.disabled,true);
 assert.match(f.get('execution-mode-status').textContent,/local only/i);
 assert.match(f.get('privacy-status').textContent,/local only/i);
 assert.equal(f.executions.length,0);
 choose('balanced');assert.equal(web.disabled,false);assert.equal(web.checked,false);
 await f.send('PUBLIC intentional Hybrid');
 assert.deepEqual(f.requests[1].body.outboundPermissions,{web:false,cloud:true});
 assert.doesNotMatch(f.get('privacy-status').textContent,/local only/i);
});
