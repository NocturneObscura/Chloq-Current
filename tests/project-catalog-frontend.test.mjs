import test from 'node:test';import assert from 'node:assert/strict';
import * as memory from '../frontend/projectMemory.js';
const reply=projects=>new Response(JSON.stringify({ok:true,projects}));
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve};};
const flush=async()=>{for(let n=0;n<8;n++)await Promise.resolve();};
function controller(options={}){assert.equal(typeof memory.createProjectCatalogController,'function','explicit catalog controller is absent');return memory.createProjectCatalogController(options);}
test('catalog requests only explicit names with supplied token unchanged and never auto-selects',async()=>{
 const calls=[],states=[],c=controller({request:async(body,options)=>{calls.push({body,options});return reply(['garden-renovation','harbor-demo']);},render:s=>states.push(s)});
 assert.equal(calls.length,0);assert.deepEqual(c.snapshot().projects,[]);
 assert.equal(await c.show({privacyToken:''}),true);assert.deepEqual(calls[0].body,{enabled:true,privateMode:false,privacyToken:''});
 assert.ok(calls[0].options.signal instanceof AbortSignal);assert.deepEqual(c.snapshot().projects,['garden-renovation','harbor-demo']);assert.equal(c.snapshot().busy,false);
 c.snapshot().projects.push('forged');assert.deepEqual(c.snapshot().projects,['garden-renovation','harbor-demo']);
 assert.ok(states.every(s=>Object.keys(s).sort().join(',')==='busy,error,projects,status'));
});
test('default transport posts exact catalog envelope with no-store and redirect rejection',async()=>{
 const original=globalThis.fetch,calls=[];globalThis.fetch=async(...args)=>{calls.push(args);return reply([]);};
 try{const c=controller();await c.show();assert.equal(calls[0][0],'/api/project-memory/catalog');assert.equal(calls[0][1].method,'POST');assert.equal(calls[0][1].cache,'no-store');assert.equal(calls[0][1].redirect,'error');assert.deepEqual(JSON.parse(calls[0][1].body),{enabled:true,privateMode:false});assert.equal(c.snapshot().status,'empty');}finally{globalThis.fetch=original;}
});
test('show captures its supplied privacy token before a reentrant loading renderer',async()=>{
 const scope={privacyToken:'PUBLIC_CAPTURED_TOKEN'};let sent;
 const c=controller({render:state=>{if(state.busy)scope.privacyToken='PUBLIC_REPLACEMENT_TOKEN';},request:async body=>{sent=body;return reply([]);}});
 await c.show(scope);assert.equal(sent.privacyToken,'PUBLIC_CAPTURED_TOKEN');
});
test('whole raw response bound and exact schema reject malformed, unsorted and partial lists',async()=>{
 const invalid=[{ok:true,projects:['z','a']},{ok:true,projects:['a','a']},{ok:true,projects:['A']},{ok:true,projects:['a'.repeat(49)]},{ok:true,projects:['#private']},{ok:true,projects:Array.from({length:17},(_,n)=>'p'+String(n).padStart(2,'0'))},{ok:true,projects:['a'],notes:['PUBLIC_RAW']},{ok:true,projects:'a'},null];
 for(const value of invalid){const c=controller({request:async()=>new Response(JSON.stringify(value))});assert.equal(await c.show(),false);assert.equal(c.snapshot().status,'error');assert.deepEqual(c.snapshot().projects,[]);assert.equal(c.snapshot().error,'MEMORY_REQUEST_FAILED');}
 for(const body of [' '.repeat(1025)+JSON.stringify({ok:true,projects:[]}),new Uint8Array([0xff,0xfe]),'{']){
  const c=controller({request:async()=>new Response(body)});assert.equal(await c.show(),false);assert.deepEqual(c.snapshot().projects,[]);assert.equal(c.snapshot().error,'MEMORY_REQUEST_FAILED');
 }
 const sixteen=Array.from({length:16},(_,n)=>'p'+String(n).padStart(2,'0')+'x'.repeat(45)),c=controller({request:async()=>reply(sixteen)});assert.equal(await c.show(),true);assert.deepEqual(c.snapshot().projects,sixteen);
});
test('fixed HTTP failure clears old projection and never impersonates an empty store or raw error',async()=>{
 let fail=false;const c=controller({request:async()=>fail?new Response(JSON.stringify({ok:false,error:'MEMORY_STORE_BUSY'}),{status:503}):reply(['a'])});await c.show();fail=true;assert.equal(await c.show(),false);assert.equal(c.snapshot().status,'error');assert.equal(c.snapshot().error,'MEMORY_STORE_BUSY');assert.deepEqual(c.snapshot().projects,[]);
 const raw=controller({request:async()=>{throw Error('PUBLIC_RAW_SECRET_PATH');}});assert.equal(await raw.show(),false);assert.equal(raw.snapshot().error,'MEMORY_REQUEST_FAILED');assert.ok(!JSON.stringify(raw.snapshot()).includes('PUBLIC_RAW'));
});
test('HTTP error envelopes cannot smuggle extra fields into a recognized store-error state',async()=>{
 const c=controller({request:async()=>new Response(JSON.stringify({ok:false,error:'MEMORY_STORE_BUSY',projects:['a']}),{status:503})});
 assert.equal(await c.show(),false);assert.equal(c.snapshot().error,'MEMORY_REQUEST_FAILED');assert.deepEqual(c.snapshot().projects,[]);
});
test('clear revokes before abort callbacks and old success/finally cannot overwrite a new owner',async()=>{
 const old=deferred(),newer=deferred();let c,calls=0,observed;
 c=controller({request:(body,{signal})=>{calls++;if(calls===1){signal.addEventListener('abort',()=>{observed=c.snapshot();});return old.promise;}return newer.promise;}});
 const first=c.show();await flush();c.clear();assert.deepEqual(observed.projects,[]);assert.equal(observed.busy,false);
 const second=c.show();old.resolve(reply(['old']));assert.equal(await first,false);assert.equal(c.snapshot().busy,true);newer.resolve(reply(['new']));assert.equal(await second,true);assert.deepEqual(c.snapshot().projects,['new']);
});
test('private scope revocation and superseding refresh ignore late abort-ignoring producers',async()=>{
 const one=deferred(),two=deferred();let allowed=true,calls=0;
 const c=controller({isAllowed:()=>allowed,request:()=>++calls===1?one.promise:two.promise});const first=c.show();const second=c.show();two.resolve(reply(['new']));assert.equal(await second,true);one.resolve(reply(['old']));assert.equal(await first,false);assert.deepEqual(c.snapshot().projects,['new']);
 allowed=false;c.clear();assert.equal(await c.show(),false);assert.equal(calls,2);assert.deepEqual(c.snapshot().projects,[]);
});
test('15-second complete-response deadline settles uncooperative fetch and stalled body',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 for(const bodyStall of [false,true]){
  let cancelled=0,signal;const pending=deferred();const c=controller({request:(body,options)=>{signal=options.signal;return bodyStall?new Response(new ReadableStream({start(s){s.enqueue(new TextEncoder().encode('{'));},cancel(){cancelled++;return new Promise(()=>{});}})):pending.promise;}});
  const result=c.show();await flush();t.mock.timers.tick(15000);await flush();assert.equal(await result,false);assert.equal(c.snapshot().error,'MEMORY_REQUEST_EXPIRED');assert.equal(c.snapshot().busy,false);assert.deepEqual(c.snapshot().projects,[]);assert.equal(signal.aborted,true);if(bodyStall)assert.equal(cancelled,1);
  pending.resolve(reply(['late']));await flush();assert.deepEqual(c.snapshot().projects,[]);
 }
});
