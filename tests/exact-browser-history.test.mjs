import test from 'node:test';
import assert from 'node:assert/strict';
import {frontend} from './fixtures/final-memory-harness.mjs';
import {validateConversationHistory} from '../backend/conversationContext.js';

for(const prompt of ['9','  vector<int> <limit>4</limit>  ','x'.repeat(2050)+' DO NOT USE CLOUD','x'.repeat(1999)+'🧭','雪 é'])
test('exact prompt survives browser storage and subsequent planning: '+prompt.slice(-25),async()=>{
 const f=frontend();await f.send(prompt);assert.equal(f.history()[0]?.content,prompt);
 await f.send('Follow up');assert.equal(f.requests.filter(r=>r.url==='/api/orchestrate')[1].body.conversationHistory[0].content,prompt);
});

test('exact byte limit rejects whole pending input before any request and retains editable draft',async()=>{
 for(const bytes of [16384,16385]){
  const f=frontend(),prompt='🧭'.repeat(4095)+'x'.repeat(bytes-16380);await f.send(prompt);
  if(bytes===16384){assert.equal(f.requests.length,2);assert.equal(f.requests[1].body.conversationHistory[0].content,prompt);}
  else{assert.equal(f.requests.length,0);assert.equal(f.get('prompt-input').value,prompt);assert.deepEqual(f.history(),[]);await f.send('short');assert.equal(f.requests.length,2);}
 }
});

test('completed oversized pair preserves old history and blocks a misleading followup',async()=>{
 const f=frontend({responses:{1:{output:'🧭'.repeat(4096)}}});
 f.run('addToHistory("user","prior");addToHistory("assistant","answer")');const before=f.history();
 await f.send('current');assert.deepEqual(f.history(),before);assert.equal(f.get('conversation-context-status').hidden,false);
 const count=f.requests.length;await f.send('followup');assert.equal(f.requests.length,count);assert.equal(f.get('prompt-input').value,'followup');
});

test('twenty retained records are never silently evicted to admit the next request',async()=>{
 const f=frontend();for(let i=0;i<10;i++)await f.send('request '+i);
 const before=f.history(),count=f.requests.length;assert.equal(before.length,20);validateConversationHistory(before);
 await f.send('eleventh');assert.deepEqual(f.history(),before);assert.equal(f.requests.length,count);assert.equal(f.get('prompt-input').value,'eleventh');
});

test('fresh conversation explicitly resets context while preserving same-mode unsent draft and image',async()=>{
 const f=frontend();await f.send('prior');f.get('prompt-input').value='next draft';f.run('pendingImageData="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC"');
 f.get('new-conversation-button').listeners.click();assert.deepEqual(f.history(),[]);assert.equal(f.get('prompt-input').value,'next draft');assert.equal(f.run('pendingImageData'),'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC');
 f.run('setConversationPrivacy(true)');assert.equal(f.get('prompt-input').value,'');assert.equal(f.run('pendingImageData'),null);
});

test('UTF8 bound agrees with server for surrogate pairs and unpaired code units',()=>{
 for(const content of ['🧭'.repeat(4096),'雪'.repeat(5461)+'a','\ud83d'.repeat(5461)+'a','🧭'.repeat(4096)+'a']){
  const f=frontend();f.context.sample=content;f.run('addToHistory("user",sample)');
  if(Buffer.byteLength(content)<=16384){assert.equal(f.history()[0]?.content,content);validateConversationHistory(f.history());}
  else assert.deepEqual(f.history(),[]);
 }
});

test('full record history gives usable recovery advice and reset clears a blocked conversation',async()=>{
 const f=frontend();for(let i=0;i<10;i++)await f.send('turn '+i);
 await f.send('x');assert.doesNotMatch(f.get('conversation-context-status').textContent,/Shorten/);
 f.run('blockConversationContext()');f.get('new-conversation-button').listeners.click();
 assert.equal(f.run('conversationContextBlocked'),false);assert.equal(f.get('conversation-context-status').hidden,true);
 assert.equal(f.get('prompt-input').value,'x');await f.send('x');assert.equal(f.history().length,2);
});

test('pending image read cannot replace a persistent context refusal',()=>{
 const f=frontend();f.run('blockConversationContext();activeImageReader={readyState:1}');
 const notice=f.get('conversation-context-status').textContent;
 f.get('new-conversation-button').listeners.click();assert.equal(f.get('conversation-context-status').textContent,notice);
});

for(const delayed of ['/api/orchestrate','/api/execute-task'])
test('fresh conversation rejects stale '+delayed+' response after replacement send',async()=>{
 const {planFor,task}=await import('./fixtures/final-memory-harness.mjs');let release,entered;
 const wait=new Promise(r=>entered=r);let held=false;
 const f=frontend({handler:async(url)=>{
  if(url===delayed&&!held){held=true;entered();await new Promise(r=>release=r);}
  return {ok:true,json:async()=>url==='/api/orchestrate'?{...planFor([task()]),metadata:{interaction:{id:'synthetic-owned',token:'synthetic'}}}:{execution_status:'completed',output:'answer',model_used:'synthetic'}};
 }});
 const old=f.send('old');await wait;f.get('prompt-input').value='replacement';f.get('new-conversation-button').listeners.click();
 await f.send('replacement');release();await old;
 assert.deepEqual(f.history(),[{role:'user',content:'replacement'},{role:'assistant',content:'answer'}]);
 assert.equal(f.run('conversationBusy'),false);assert.equal(f.requests.filter(r=>r.url==='/api/cancel-interaction').length,1);
});
