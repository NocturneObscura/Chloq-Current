import test from'node:test';import assert from'node:assert/strict';import{frontend,planFor,task}from'./fixtures/final-memory-harness.mjs';
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
const wait=async fn=>{const until=Date.now()+2000;while(!fn()){assert.ok(Date.now()<until,'VM phase timeout');await new Promise(resolve=>setImmediate(resolve));}};
const response=data=>({ok:true,status:200,json:async()=>data});
function setup(){let mode='complete',id=0,heldPlan,heldWorker;const frames=[],cancels=[];
 const f=frontend({handler:async(url,body,requests,options)=>{
  if(url==='/api/cancel-interaction'){cancels.push({body,options});return response({ok:true});}
  if(url==='/api/orchestrate'){
   const plan=planFor([task(1,[],'general',body.prompt)]);plan.metadata={interaction:{handle:String(++id).padStart(64,'0'),scope:'a'.repeat(64)},private_mode:body.privateMode===true,...(body.privateMode?{privacy_token:'b'.repeat(64)}:{})};
   if(mode==='plan'){heldPlan={...deferred(),plan,options};return heldPlan.promise;}return response(plan);
  }
  frames.push({body,options});if(mode==='worker'){heldWorker={...deferred(),options};return heldWorker.promise;}
  return response({taskId:1,execution_status:'completed',model_used:'synthetic',output:'ANSWER '+body.description});
 }});
 assert.equal(f.run('typeof stopActiveRequest'),'function');
 return{f,frames,cancels,mode:value=>mode=value,plan:()=>heldPlan,worker:()=>heldWorker};
}
test('planning Stop preserves completed history and current draft, aborts sent signal and cancels late old identity',async()=>{
 const{f,mode,plan,cancels,frames}=setup();await f.send('PUBLIC_A');const prior=f.history();mode('plan');const pending=f.send('PUBLIC_B');await wait(()=>plan());
 assert.equal(f.run('stopActiveRequest()'),true);assert.equal(plan().options.signal.aborted,true);assert.deepEqual(f.history(),prior);assert.equal(f.get('prompt-input').value,'PUBLIC_B');
 const shown=f.shown.length;assert.equal(f.run('stopActiveRequest()'),false);assert.equal(f.shown.length,shown);
 plan().resolve(response(plan().plan));await pending;assert.equal(frames.length,1);assert.equal(cancels.length,1);assert.deepEqual(cancels[0].body.interaction,plan().plan.metadata.interaction);assert.equal(cancels[0].options.signal.aborted,false);assert.deepEqual(f.history(),prior);assert.equal(f.shown.length,shown);
});
test('stopped old worker/finally cannot unbusy or clear attachment of a newer request',async()=>{
 const{f,mode,worker}=setup();await f.send('PUBLIC_A');mode('worker');const old=f.send('PUBLIC_B');await wait(()=>worker());const b=worker();f.run('stopActiveRequest()');
 f.run("pendingImageData='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYPgPAAEDAQAIicLsAAAAAElFTkSuQmCC';imageDraftRevision++;");const current=f.send('PUBLIC_C');await wait(()=>worker()!==b);const c=worker();
 b.resolve(response({execution_status:'completed',model_used:'synthetic',output:'PUBLIC_STALE_B'}));await old;
 assert.equal(f.run('conversationBusy'),true);assert.equal(f.get('stop-request-button').disabled,false);assert.equal(f.run('sentImageData'),'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYPgPAAEDAQAIicLsAAAAAElFTkSuQmCC');assert.equal(c.options.signal.aborted,false);
 c.resolve(response({execution_status:'completed',model_used:'synthetic',output:'ANSWER_C'}));await current;assert.deepEqual(f.history(),[{role:'user',content:'PUBLIC_A'},{role:'assistant',content:'ANSWER PUBLIC_A'},{role:'user',content:'PUBLIC_C'},{role:'assistant',content:'ANSWER_C'}]);assert.equal(f.get('stop-request-button').hidden,true);assert.ok(!f.main().includes('PUBLIC_STALE_B'));
});
test('execution Stop preserves exact current text/image/revisions and never aborts a newer image reader',async()=>{
 for(const current of [null,'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC','data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYPgPAAEDAQAIicLsAAAAAElFTkSuQmCC']){
  const{f,mode,worker}=setup();f.run("pendingImageData='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC';");mode('worker');const pending=f.send('PUBLIC_B');await wait(()=>worker());
  f.context.nextImage=current;f.run("pendingImageData=nextImage;imageDraftRevision++;textDraftRevision++;promptInput.value=' PUBLIC_NEXT_DRAFT 🧭  ';activeImageReader={readyState:1,abort(){throw Error('NEW_READER_ABORTED')}};");
  const revision=f.run('imageDraftRevision');assert.equal(f.run('stopActiveRequest()'),true);assert.equal(f.get('prompt-input').value,' PUBLIC_NEXT_DRAFT 🧭  ');assert.equal(f.run('pendingImageData'),current);assert.equal(f.run('imageDraftRevision'),revision);assert.equal(f.run('activeImageReader.readyState'),1);assert.equal(f.get('send-button').disabled,true);assert.equal(f.run('sentImageData'),null);
  worker().resolve(response({execution_status:'completed',model_used:'synthetic',output:'PUBLIC_STALE'}));await pending;assert.equal(f.run('pendingImageData'),current);assert.equal(f.get('send-button').disabled,true);
 }
});
test('Stop in final group delay suppresses late final stream and canonical answer publication',async()=>{
 const{f}=setup();await f.send('PUBLIC_A');const prior=f.history(),gate=deferred(),logs=[];let used=false;f.context.setTimeout=(callback,ms)=>{if(ms===150&&!used){used=true;gate.promise.then(callback);}else queueMicrotask(callback);return 0;};f.context.collectLog=text=>logs.push(text);f.run('writeStreamLog=collectLog;');
 const pending=f.send('PUBLIC_B');await wait(()=>used);f.run('stopActiveRequest()');const before=logs.length;gate.resolve();await pending;assert.deepEqual(f.history(),prior);assert.ok(!logs.slice(before).some(x=>x.includes('final outputs generated')));assert.ok(!f.main().includes('ANSWER PUBLIC_B'));
});
test('private Stop preserves same-mode prior history and cancels only captured private scope',async()=>{
 const{f,mode,worker,cancels}=setup();f.run('setConversationPrivacy(true)');await f.send('PUBLIC_PRIVATE_A');const prior=f.history();mode('worker');const pending=f.send('PUBLIC_PRIVATE_B');await wait(()=>worker());const expected=f.executions.at(-1)[1].interaction;f.run('stopActiveRequest()');await wait(()=>cancels.length>0);
 assert.equal(cancels.at(-1).body.privateMode,true);assert.equal(cancels.at(-1).body.privacyToken,'b'.repeat(64));assert.deepEqual(cancels.at(-1).body.interaction,expected);assert.deepEqual(f.history(),prior);
 worker().resolve(response({execution_status:'completed',model_used:'synthetic',output:'PUBLIC_STALE_PRIVATE'}));await pending;assert.deepEqual(f.history(),prior);f.run('setConversationPrivacy(false)');assert.deepEqual(f.history(),[]);
});
test('idle and completed Stop are inert, ordinary completion disables/hides control',async()=>{
 const{f,cancels}=setup();assert.equal(f.run('stopActiveRequest()'),false);await f.send('PUBLIC_A');assert.equal(f.run('stopActiveRequest()'),false);assert.equal(cancels.length,0);assert.equal(f.get('stop-request-button').disabled,true);assert.equal(f.get('stop-request-button').hidden,true);
});

test('reentrant abort cleanup starting another turn retains the new owner and shared attachment',async()=>{
 const{f,mode,worker}=setup();mode('worker');const old=f.send('PUBLIC_B');await wait(()=>worker());const b=worker();let current;
 b.options.signal.addEventListener('abort',()=>{f.run("resetConversation();pendingImageData='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYPgPAAEDAQAIicLsAAAAAElFTkSuQmCC';imageDraftRevision++;");current=f.send('PUBLIC_C');},{once:true});
 assert.equal(f.run('stopActiveRequest()'),true);await wait(()=>worker()!==b);const c=worker();assert.equal(f.run('conversationBusy'),true);assert.equal(f.run('sentImageData'),'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYPgPAAEDAQAIicLsAAAAAElFTkSuQmCC');assert.equal(f.get('stop-request-button').disabled,false);assert.equal(c.options.signal.aborted,false);
 b.resolve(response({execution_status:'completed',model_used:'synthetic',output:'PUBLIC_STALE_B'}));await old;assert.equal(f.run('conversationBusy'),true);
 c.resolve(response({execution_status:'completed',model_used:'synthetic',output:'ANSWER_C'}));await current;assert.deepEqual(f.history(),[{role:'user',content:'PUBLIC_C'},{role:'assistant',content:'ANSWER_C'}]);
});

test('Stop aborts both overlapping lanes and keeps their late outputs out of the next turn', async () => {
  const held = new Map(), calls = [], cancels = [];
  const f = frontend({ handler: async (url, body, _requests, options) => {
    if (url === '/api/cancel-interaction') {
      cancels.push(body.interaction);
      return response({ ok: true });
    }
    if (url === '/api/orchestrate') {
      if (body.prompt === 'Public follow-up') {
        const plan = planFor([task(1, [], 'general', body.prompt)]);
        plan.metadata.interaction = { handle: 'b'.repeat(64), scope: 'c'.repeat(64) };
        return response(plan);
      }
      const plan = planFor([task(2), task(1), { ...task(3, [1]), hub: 'cloud' }, task(4, [2, 3])]);
      plan.metadata.interaction = { handle: 'a'.repeat(64), scope: 'c'.repeat(64) };
      plan.metadata.final_answer_task_id = 4;
      plan.execution_plan.groups = [
        { group: 0, hub: 'local', tasks: [2, 1] },
        { group: 1, hub: 'cloud', tasks: [3] },
        { group: 2, hub: 'local', tasks: [4] }
      ];
      return response(plan);
    }
    if (body.interaction.handle.startsWith('b')) {
      return response({ execution_status: 'completed', output: 'Public follow-up answer' });
    }
    calls.push(body.taskId);
    if (body.taskId === 1) return response({ execution_status: 'completed', output: 'Prepared input' });
    const request = deferred();
    held.set(body.taskId, { ...request, signal: options.signal });
    return request.promise;
  } });
  const interrupted = f.send('Public hybrid request');
  await wait(() => held.has(2) && held.has(3));
  assert.equal(f.run('stopActiveRequest()'), true);
  assert.equal(held.get(2).signal.aborted, true);
  assert.equal(held.get(3).signal.aborted, true);
  await f.send('Public follow-up');
  for (const request of held.values()) {
    request.resolve(response({ execution_status: 'completed', output: 'STALE RESULT' }));
  }
  await interrupted;
  assert.deepEqual(calls.sort(), [1, 2, 3]);
  assert.deepEqual(cancels.map(id => id.handle), ['a'.repeat(64)]);
  assert.deepEqual(f.history(), [
    { role: 'user', content: 'Public follow-up' },
    { role: 'assistant', content: 'Public follow-up answer' }
  ]);
  assert.ok(!f.main().includes('STALE RESULT'));
});
