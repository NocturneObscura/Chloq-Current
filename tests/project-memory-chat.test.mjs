import test from 'node:test';
import assert from 'node:assert/strict';
import {frontend,task,planFor} from './fixtures/final-memory-harness.mjs';
const revision='12345678-1234-4234-8234-123456789abc:1';
const selection={enabled:true,projectId:'harbor-demo',revision,noteIds:['n:'+revision.slice(0,-1)+'2']};
const memory={selection,sourceIds:['s:public-1'],contextBytes:500};
const descriptor={snapshotId:'a'.repeat(64),projectId:selection.projectId,revision,policy:'local_only',
  noteIds:selection.noteIds,sourceIds:memory.sourceIds,contextBytes:500,snapshotBytes:1000};
const interaction={handle:'b'.repeat(64),scope:'c'.repeat(64)};
const plan=()=>({...planFor([task()]),metadata:{interaction,project_memory:descriptor}});
const result=(extra={})=>({execution_status:'completed',output:'PUBLIC_MEMORY_DERIVED_ANSWER',model_used:'synthetic',project_memory:descriptor,...extra});
const response=value=>({ok:true,json:async()=>value});
const selected=f=>{f.context.window.getProjectMemorySelection=()=>structuredClone(memory);return f;};
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};

test('selected chat sends metadata-only selector, omits cloud key, verifies sources and releases completed interaction',async()=>{
  const f=selected(frontend({handler:async url=>response(url==='/api/orchestrate'?plan():result())}));
  f.get('gemini-key-input').value='PUBLIC_KEY_MUST_NOT_LEAVE';await f.send();
  assert.deepEqual(f.requests[0].body.projectMemory,selection);assert.equal(f.requests[1].body.apiKey,undefined);
  assert.equal(f.requests[1].body.projectMemory,undefined);assert.deepEqual(f.requests[1].body.interaction,interaction);
  assert.deepEqual(f.history(),[{role:'user',content:'PUBLIC_REQUEST'},{role:'assistant',content:'PUBLIC_MEMORY_DERIVED_ANSWER'}]);
  const shown=f.shown.filter(message=>message[0]==='assistant').at(-1);assert.deepEqual(JSON.parse(JSON.stringify(shown[3].memoryMetadata)),descriptor);
  const cancelled=f.requests.filter(request=>request.url==='/api/cancel-interaction');assert.equal(cancelled.length,1);assert.deepEqual(cancelled[0].body.interaction,interaction);
  assert.equal(f.storageWrites(),0);
});

test('missing/mixed/cloud plan descriptors and worker source mismatch cannot publish successful memory answers',async()=>{
  for(const change of [{metadata:{interaction}}, {metadata:{interaction,project_memory:{...descriptor,revision:'other'}}},
    {decomposition:{tasks:[{...task(),hub:'cloud'}]}}]) {
    const f=selected(frontend({handler:async url=>response(url==='/api/orchestrate'?{...plan(),...change}:result())}));await f.send();
    assert.equal(f.requests.some(request=>request.url==='/api/execute-task'),false);assert.deepEqual(f.history(),[]);
  }
  for(const project_memory of [null,{...descriptor,sourceIds:['s:wrong']},{...descriptor,snapshotId:'d'.repeat(64)}]) {
    const f=selected(frontend({handler:async url=>response(url==='/api/orchestrate'?plan():result({project_memory}))}));await f.send();
    assert.deepEqual(f.history(),[]);assert.equal(f.main().includes('PUBLIC_MEMORY_DERIVED_ANSWER'),false);
  }
});

test('first safe local note selection keeps unsent text without automatically sending',()=>{
  const f=selected(frontend({handler:async()=>{throw Error('No outbound work expected');}}));
  f.get('prompt-input').value='  Draft to preserve exactly.  ';
  f.run('conversationHistory.push({role:"user",content:"OLD_CONTEXT"}); window.chloqMemorySelectionChanged({enteredLocalReference:true});');
  assert.equal(f.get('prompt-input').value,'  Draft to preserve exactly.  ');
  assert.deepEqual(f.history(),[]);
  assert.equal(f.requests.length,0);
});

test('draft capture does not bypass private mode or restore after a nested selection clear',()=>{
  const privateChat=selected(frontend({handler:async()=>{throw Error('No outbound work expected');}}));
  privateChat.run('setConversationPrivacy(true)');
  privateChat.get('prompt-input').value='PRIVATE_DRAFT';
  privateChat.run('window.chloqMemorySelectionChanged({enteredLocalReference:true});');
  assert.equal(privateChat.get('prompt-input').value,'');
  const reentrant=selected(frontend({handler:async()=>{throw Error('No outbound work expected');}}));
  reentrant.get('prompt-input').value='OLD_LOCAL_TRANSITION_DRAFT';
  reentrant.run(`window.chloqSearchSources={reset(){window.chloqSearchSources=null;window.getProjectMemorySelection=()=>null;window.chloqMemorySelectionChanged();}};
    window.chloqMemorySelectionChanged({enteredLocalReference:true});`);
  assert.equal(reentrant.get('prompt-input').value,'');
  assert.equal(reentrant.requests.length,0);
});

test('changing selection clears derived history/draft before a new ordinary cloud-permitted request',async()=>{
  const f=selected(frontend({handler:async url=>response(url==='/api/orchestrate'?plan():result())}));await f.send();
  f.get('prompt-input').value='PUBLIC_MEMORY_DERIVED_DRAFT';f.context.window.getProjectMemorySelection=()=>null;
  f.run('window.chloqMemorySelectionChanged()');assert.deepEqual(f.history(),[]);assert.equal(f.get('prompt-input').value,'');
  await f.send('PUBLIC_FRESH_REQUEST');const requests=f.requests.filter(request=>request.url==='/api/orchestrate');
  assert.deepEqual(requests[1].body.conversationHistory,[]);assert.equal(requests[1].body.projectMemory,undefined);
});

test('late old planning success is cancelled with captured binding and cannot overwrite newer busy state or history',async()=>{
  const old=deferred(),fresh=deferred();let plans=0;
  const f=selected(frontend({handler:async url=>url==='/api/orchestrate'?(++plans===1?old.promise:fresh.promise):response(result())}));
  const first=f.send('PUBLIC_OLD_REQUEST');f.run('window.chloqMemorySelectionChanged()');
  const second=f.send('PUBLIC_NEW_REQUEST');old.resolve(response(plan()));await first;
  assert.equal(f.run('conversationBusy'),true);assert.equal(f.get('send-button').disabled,true);
  const cancelled=f.requests.filter(request=>request.url==='/api/cancel-interaction');assert.equal(cancelled.length,1);assert.equal(cancelled[0].body.privateMode,false);
  assert.equal(f.shown.filter(message=>message[0]==='assistant').length,0);
  fresh.resolve(response(plan()));await second;assert.deepEqual(f.history().map(record=>record.content),['PUBLIC_NEW_REQUEST','PUBLIC_MEMORY_DERIVED_ANSWER']);
});

test('late rejected old planning or worker cannot add errors after selection reset',async()=>{
  for(const phase of ['planning','worker']) {
    const pending=deferred(),started=deferred();
    const f=selected(frontend({handler:async url=>{
      if(url==='/api/cancel-interaction')return response({cancelled:true});
      if((phase==='planning'&&url==='/api/orchestrate')||(phase==='worker'&&url==='/api/execute-task')){started.resolve();return pending.promise;}
      return response(plan());
    }}));
    const sending=f.send();await started.promise;f.run('window.chloqMemorySelectionChanged()');
    pending.reject(Error('PUBLIC_OLD_FAILURE'));await sending;
    assert.deepEqual(f.history(),[]);assert.equal(f.shown.some(message=>message[0]==='assistant'),false);assert.equal(f.run('conversationBusy'),false);
  }
});

test('late first private plan is cancelled with its returned old token without changing the new normal mode',async()=>{
  const pending=deferred(),token='d'.repeat(64);
  const f=frontend({handler:async url=>url==='/api/orchestrate'?pending.promise:response({cancelled:true})});
  f.run('setConversationPrivacy(true)');const sending=f.send('PUBLIC_PRIVATE_FIXTURE');
  f.run('setConversationPrivacy(false)');pending.resolve(response({...plan(),metadata:{interaction,private_mode:true,privacy_token:token}}));await sending;
  const cancelled=f.requests.find(request=>request.url==='/api/cancel-interaction');assert.equal(cancelled.body.privateMode,true);assert.equal(cancelled.body.privacyToken,token);
  assert.equal(f.run('privateConversation'),false);assert.equal(f.run('privacyToken'),null);assert.deepEqual(f.history(),[]);
});
