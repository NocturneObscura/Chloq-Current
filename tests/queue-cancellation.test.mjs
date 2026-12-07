import test from 'node:test';
import assert from 'node:assert/strict';
import { LocalScheduler } from '../backend/localScheduler.js';
test('cancelled queued work never starts and the next caller still runs', async () => {
  const queue = new LocalScheduler();
  let release, ran = false;
  const first = queue.run(() => new Promise(resolve => { release = resolve; }));
  await Promise.resolve();
  const controller = new AbortController();
  const cancelled = queue.run(() => { ran = true; }, false, { signal: controller.signal });
  const rejected = assert.rejects(cancelled, /cancelled/);
  controller.abort(new Error('cancelled'));
  await rejected;
  assert.equal(ran,false,'cancellation must settle without waiting for active work');
  release(); await first;
  assert.equal(ran, false);
  assert.equal(await queue.run(() => 'next'), 'next');
});
test('cancelled waiters release their bounded slots before the active job finishes',async()=>{
 const queue=new LocalScheduler({maxPending:2});let release;const first=queue.run(()=>new Promise(r=>release=r));await Promise.resolve();
 try{
  for(let i=0;i<20;i++){
   const controller=new AbortController(),pending=queue.run(()=>assert.fail('cancelled waiter ran'),false,{signal:controller.signal}),rejected=assert.rejects(pending,/cancelled/);
   controller.abort(Error('cancelled'));await rejected;assert.equal(queue.pending,1);
  }
  const next=queue.run(()=> 'next');release();await first;assert.equal(await next,'next');
 }finally{release();await first;}
});
test('active cancellation cannot release serialization before cleanup completes',async()=>{
 const queue=new LocalScheduler();let release,started=false;
 const controller=new AbortController(),active=queue.run(()=>new Promise(r=>release=r),false,{signal:controller.signal});
 await new Promise(r=>setImmediate(r));const rejected=assert.rejects(active,/cancelled/);controller.abort(Error('cancelled'));await rejected;
 const next=queue.run(()=>{started=true;});await new Promise(r=>setImmediate(r));assert.equal(started,false);assert.equal(queue.pending,2);
 release();await next;assert.equal(started,true);assert.equal(queue.pending,0);
});
test('queued work preserves each caller privacy and outbound async scopes',async()=>{
 const {withPrivateBoundary,isPrivateExecution}=await import('../backend/privacyBoundary.js');
 const {withOutboundPermissions,assertOutboundAllowed}=await import('../backend/outboundPolicy.js');
 const queue=new LocalScheduler();let release;const seen=[];
 const first=withPrivateBoundary(()=>withOutboundPermissions({web:false,cloud:false},()=>queue.run(async()=>{seen.push(isPrivateExecution());await new Promise(r=>release=r);assert.throws(()=>assertOutboundAllowed('cloud'));})));
 await new Promise(r=>setImmediate(r));
 const second=withOutboundPermissions({web:true,cloud:true},()=>queue.run(()=>{seen.push(isPrivateExecution());assert.doesNotThrow(()=>assertOutboundAllowed('cloud'));}));
 release();await Promise.all([first,second]);assert.deepEqual(seen,[true,false]);
});
