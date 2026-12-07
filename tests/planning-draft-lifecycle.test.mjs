import test from 'node:test';
import assert from 'node:assert/strict';
import {frontend,planFor,task} from './fixtures/final-memory-harness.mjs';

for(const failure of ['limit','network','malformed'])test(`planning ${failure} preserves complete draft and attachment`,async()=>{
  const f=frontend({handler:async()=>{
    if(failure==='network')throw new Error('Public network failure');
    return {ok:false,status:413,json:async()=>{if(failure==='malformed')throw new Error('Public parse failure');return {error:'CONVERSATION_HISTORY_LIMIT'};}};
  }});
  f.run('pendingImageData="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC"');
  const draft='  Public draft 🧭 <limit>4</limit>  ';await f.send(draft);
  assert.equal(f.get('prompt-input').value,draft);
  assert.equal(f.run('pendingImageData'),'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC');
  assert.equal(f.requests.length,1);assert.deepEqual(f.history(),[]);
  if(failure==='limit')assert.match(f.main(),/conversation.*limit/i);
});

test('accepted plan consumes its draft while retaining newer text and image choices',async()=>{
  for(const changed of [false,true]) {
    let release,ready;const waiting=new Promise(r=>ready=r),pending=new Promise(r=>release=r);
    const f=frontend({handler:async(url)=>{
      if(url==='/api/orchestrate'){ready();await pending;return {ok:true,json:async()=>planFor([task()])};}
      return {ok:true,json:async()=>({execution_status:'completed',output:'PUBLIC ANSWER'})};
    }});
    f.run('pendingImageData="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC"');const sending=f.send('ORIGINAL');await waiting;
    if(changed){f.get('prompt-input').value='NEXT DRAFT';f.run('pendingImageData="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYPgPAAEDAQAIicLsAAAAAElFTkSuQmCC"');}
    release();await sending;
    assert.equal(f.get('prompt-input').value,changed?'NEXT DRAFT':'');
    assert.equal(f.run('pendingImageData'),changed?'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYPgPAAEDAQAIicLsAAAAAElFTkSuQmCC':null);
    assert.equal(f.requests.find(r=>r.url==='/api/execute-task').body.imageData,'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC');
  }
});

test('privacy reset while planning cannot resurrect the previous draft or image',async()=>{
  let release,ready;const waiting=new Promise(r=>ready=r),pending=new Promise(r=>release=r);
  const f=frontend({handler:async()=>{ready();await pending;return {ok:false,status:413,json:async()=>({error:'CONVERSATION_HISTORY_LIMIT'})};}});
  f.run('pendingImageData="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC"');const sending=f.send('OLD DRAFT');await waiting;
  f.run('setConversationPrivacy(true)');release();await sending;
  assert.equal(f.get('prompt-input').value,'');assert.equal(f.run('pendingImageData'),null);assert.deepEqual(f.history(),[]);
});

test('explicit private send retains a visible removable image before planning',async()=>{
  const f=frontend({handler:async()=>({ok:false,status:503,json:async()=>({error:'PUBLIC_UNAVAILABLE'})})});
  const capsule=f.get('public-capsule');let inserted;
  capsule.insertBefore=node=>{inserted=node;};capsule.querySelector=()=>null;
  f.context.document.querySelector=selector=>selector==='.input-capsule'?capsule:null;
  f.run('pendingImageData="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC"');
  await f.send('#private Public image question');
  assert.equal(f.run('privateConversation'),true);
  assert.equal(f.run('pendingImageData'),'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC');
  assert.ok(inserted,'retained image must have a visible composer preview');
  assert.ok(inserted.innerHTML.includes('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC'));
  assert.equal(f.requests.length,0,'known private image refusal must precede planning');
});
