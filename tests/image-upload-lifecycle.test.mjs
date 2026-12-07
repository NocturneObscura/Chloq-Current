import test from 'node:test';
import assert from 'node:assert/strict';
import {frontend,task,planFor} from './fixtures/final-memory-harness.mjs';

function fixture() {
  const f=frontend({plan:planFor([{...task(),hub:'cloud'}])}), readers=[];
  f.context.FileReader=class {
    constructor(){this.readyState=0;readers.push(this);}
    readAsDataURL(){this.readyState=1;}
    abort(){this.aborted=true;this.readyState=2;}
    complete(value){this.readyState=2;this.onload?.({target:{result:value}});}
  };
  const capsule=f.get('fixture-capsule');
  capsule.querySelector=()=>null;
  f.context.document.querySelector=selector=>selector==='.input-capsule'?capsule:null;
  f.upload=(file={name:'public',type:'image/png',size:69})=>{const count=readers.length;f.get('image-upload-input').listeners.change({target:{files:[file]}});return readers.length===count?null:readers.at(-1);};
  return f;
}

for(const transition of ['privacy','selection']) test(`late image read cannot cross ${transition} reset into a cloud request`,async()=>{
  const f=fixture();
  if(transition==='privacy')f.run('setConversationPrivacy(true)');
  const reader=f.upload();
  f.run(transition==='privacy'?'setConversationPrivacy(false)':'window.chloqMemorySelectionChanged()');
  // Deliver even an already queued callback after cancellation.
  reader.complete('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC');
  await f.send();
  const worker=f.requests.find(r=>r.url==='/api/execute-task');
  assert.ok(worker);assert.equal(worker.body.privateMode,false);
  assert.ok(!worker.body.imageData,'old-scope image must never enter new request');
  assert.equal(reader.aborted,true);
});

test('newest image wins when reads complete in reverse order',()=>{
  const f=fixture(),old=f.upload(),fresh=f.upload();
  fresh.complete('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYPgPAAEDAQAIicLsAAAAAElFTkSuQmCC');old.complete('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC');
  assert.equal(f.run('pendingImageData'),'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYPgPAAEDAQAIicLsAAAAAElFTkSuQmCC');
});

test('late old read errors cannot clear a newer image',()=>{
  const f=fixture(),old=f.upload(),fresh=f.upload();
  fresh.complete('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYPgPAAEDAQAIicLsAAAAAElFTkSuQmCC');old.onerror?.();old.onabort?.();
  assert.equal(f.run('pendingImageData'),'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYPgPAAEDAQAIicLsAAAAAElFTkSuQmCC');
});

test('failed replacement clears the prior image instead of silently sending it',async()=>{
  const f=fixture(),old=f.upload();old.complete('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC');
  const replacement=f.upload();replacement.onerror?.();await f.send();
  assert.ok(!f.requests.find(r=>r.url==='/api/execute-task').body.imageData);
});

test('send waits for the selected image instead of silently dropping it',async()=>{
  const f=fixture(),current=f.upload();
  assert.equal(f.get('send-button').disabled,true);
  await f.send();assert.equal(f.requests.length,0);assert.equal(f.get('prompt-input').value,'PUBLIC_REQUEST');
  current.complete('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYPgPAAEDAQAIicLsAAAAAElFTkSuQmCC');
  assert.equal(f.get('send-button').disabled,false);await f.send();
  const worker=f.requests.filter(r=>r.url==='/api/execute-task').at(-1);
  assert.equal(worker.body.imageData,'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYPgPAAEDAQAIicLsAAAAAElFTkSuQmCC');
});

const publicImage='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC';
test('file admission uses explicit MIME and raw bytes, never a filename guess',()=>{
 for(const file of [{name:'fake.png',type:'',size:69},{name:'fake.png',type:'image/svg+xml',size:69},{type:'image/png',size:0},{type:'image/png',size:10*1024*1024+1}]){
  const f=fixture();f.get('prompt-input').value='PUBLIC exact draft';assert.equal(f.upload(file),null);assert.equal(f.run('pendingImageData'),null);assert.equal(f.get('prompt-input').value,'PUBLIC exact draft');assert.equal(f.get('send-button').disabled,false);
 }
 const f=fixture();f.upload({name:'no-extension',type:'image/png',size:69}).complete(publicImage);assert.equal(f.run('pendingImageData'),publicImage);
});
test('reader result requires declared MIME, full byte length and canonical encoding',()=>{
 for(const result of [publicImage.replace('image/png','image/jpeg'),publicImage.replace('base64,','base64,YQ=='), 'data:image/png;base64,YR==',null]){
  const f=fixture();f.upload().complete(result);assert.equal(f.run('pendingImageData'),null);assert.equal(f.get('send-button').disabled,false);assert.equal(f.get('new-conversation-button').disabled,false);assert.ok(f.get('conversation-context-status').textContent);
 }
 const f=fixture();f.upload({type:'image/png',size:68}).complete(publicImage);assert.equal(f.run('pendingImageData'),null);
});
test('late invalid old reader cannot clear accepted newer image or its controls',()=>{
 const f=fixture(),old=f.upload(),fresh=f.upload();fresh.complete(publicImage);old.complete('data:image/png;base64,YR==');assert.equal(f.run('pendingImageData'),publicImage);assert.equal(f.get('send-button').disabled,false);
});
test('missing image helper and malformed retained images refuse before any planning without losing draft',async()=>{
 for(const missing of [false,true]){
  const f=fixture();f.context.image=missing?publicImage:'data:image/png;base64,YR==';f.run('pendingImageData=image;');if(missing)f.run('delete globalThis.chloqImageAttachment');await f.send(' PUBLIC kept draft  ');assert.equal(f.requests.length,0);assert.equal(f.get('prompt-input').value,' PUBLIC kept draft  ');assert.equal(f.run('pendingImageData'),f.context.image);assert.equal(f.run('conversationBusy'),false);
 }
});
test('private supported image refusal precedes planning and retains accepted attachment',async()=>{
 const f=fixture();f.run('setConversationPrivacy(true)');f.upload().complete(publicImage);await f.send(' PUBLIC private image draft  ');assert.equal(f.requests.length,0);assert.equal(f.run('pendingImageData'),publicImage);assert.equal(f.get('prompt-input').value,' PUBLIC private image draft  ');assert.match(f.get('conversation-context-status').textContent,/Private image/);
});
