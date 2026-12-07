import test from 'node:test';import assert from 'node:assert/strict';
import {InteractionBudgets} from '../backend/interactionBudget.js';
import {elapsedBudget} from '../backend/elapsedBudget.js';
const binding={privateMode:false,privacyToken:null};
const prompt='PUBLIC original request',prior=[{role:'user',content:'<limit>7</limit> 🧭  '},{role:'assistant',content:'9'},{role:'user',content:'same'},{role:'user',content:'same'}];
const pending=()=>[...prior.map(v=>({...v})),{role:'user',content:prompt}];
function fixture({history=prior,privateMode=false}={}){
 const registry=new InteractionBudgets(),mode={privateMode,privacyToken:privateMode?'public-token':null};
 const authority=registry.create(elapsedBudget(5000),mode);authority.bindConversation({prompt,history});return {registry,authority,mode};
}
test('bound model conversation refuses changes before consuming task authority',()=>{
 const f=fixture();try{f.authority.publish([1]);f.authority.release();
 for(const history of [[],prior,[...pending()].reverse(),[{role:'user',content:'foreign'}],pending().map((h,i)=>i? h:{...h,content:h.content.trim()})])
  assert.throws(()=>f.registry.claim(f.authority.identity,f.mode,1,history),e=>e.code==='INTERACTION_CONTEXT_MISMATCH'&&e.status===403);
 const a=f.registry.claim(f.authority.identity,f.mode,1,pending());a.release();assert.throws(()=>f.registry.claim(f.authority.identity,f.mode,1,pending()),/ALREADY_USED/);
 }finally{f.registry.close();}
});
test('private and structured-tool contexts use genuine prior records explicitly',()=>{
 for(const privateMode of [false,true]){const f=fixture({privateMode});try{f.authority.publish([1],{priorHistoryTaskIds:[1]});f.authority.release();
 assert.throws(()=>f.registry.claim(f.authority.identity,f.mode,1,pending()),/CONTEXT_MISMATCH/);
 const a=f.registry.claim(f.authority.identity,f.mode,1,prior);a.release();
 }finally{f.registry.close();}}
});
test('empty normal history retains exact legacy compatibility but excludes injection',()=>{
 for(const history of [undefined,[],[{role:'user',content:prompt}]]){const f=fixture({history:[]});try{f.authority.publish([1]);f.authority.release();assert.throws(()=>f.registry.claim(f.authority.identity,f.mode,1,[{role:'user',content:'foreign'}]),/CONTEXT_MISMATCH/);f.registry.claim(f.authority.identity,f.mode,1,history).release();}finally{f.registry.close();}}
});
test('commitments are immutable, transient metadata without plaintext or public digest',()=>{
 const history=prior.map(v=>({...v})),f=fixture({history});try{
 history[0].content='mutated';assert.throws(()=>f.authority.bindConversation({prompt,history}),/ALREADY_BOUND/);
 f.authority.publish([1]);assert.throws(()=>f.authority.bindConversation({prompt,history}),/PLAN_ALREADY_USED/);
 assert.deepEqual(Object.keys(f.authority.identity).sort(),['handle','scope']);const state=JSON.stringify([...f.registry.records.values()].map(r=>({...r,timer:null})));assert.ok(!state.includes('PUBLIC original'));assert.ok(!state.includes('limit>'));assert.ok(!state.includes('mutated'));
 f.authority.release();f.registry.claim(f.authority.identity,f.mode,1,pending()).release();
 const context=f.registry.records.get(f.authority.identity.handle).conversation;f.registry.cancel(f.authority.identity,f.mode);assert.equal(f.registry.records.get(f.authority.identity.handle).conversation,null);assert.ok(context.key.every(b=>b===0));assert.throws(()=>f.registry.claim(f.authority.identity,f.mode,1,pending()),/CANCELLED/);
 }finally{f.registry.close();}
});
test('a full prior snapshot cannot be silently trimmed for a model task',()=>{
 const history=Array.from({length:20},()=>({role:'user',content:'x'})),f=fixture({history});try{f.authority.publish([1]);f.authority.release();assert.throws(()=>f.registry.claim(f.authority.identity,f.mode,1,history),e=>e.code==='INTERACTION_CONTEXT_LIMIT'&&e.status===413);}finally{f.registry.close();}
});

test('expiry erases ephemeral keys and cannot consume a task or renew its context',()=>{
 let now=0;const r=new InteractionBudgets(),a=r.create(elapsedBudget(100,{platform:'test',monotonic:()=>now}),binding);
 try{a.bindConversation({prompt,history:prior});a.publish([1]);a.release();const record=r.records.get(a.identity.handle),context=record.conversation;
 now=101;assert.throws(()=>r.claim(a.identity,binding,1,pending()),/DEADLINE/);assert.equal(record.claimed.size,0);assert.equal(record.conversation,null);assert.ok(context.key.every(b=>b===0));
 }finally{r.close();}
});
test('identical histories receive different keyed commitments across interactions',()=>{
 const a=fixture(),b=fixture();try{const x=a.registry.records.get(a.authority.identity.handle).conversation,y=b.registry.records.get(b.authority.identity.handle).conversation;
 assert.notDeepEqual(x.key,y.key);assert.notDeepEqual(x.prior,y.prior);assert.notDeepEqual(x.pending,y.pending);
 }finally{a.registry.close();b.registry.close();}
});
test('role and Unicode normalization changes never count as exact source context',()=>{
 for(const history of [[{role:'user',content:'é  '}],prior]){
 const f=fixture({history});try{f.authority.publish([1]);f.authority.release();const h=[...history,{role:'user',content:prompt}];
 const changed=h.map((r,i)=>i?r:history===prior?{...r,role:'assistant'}:{...r,content:'é  '});
 assert.throws(()=>f.registry.claim(f.authority.identity,f.mode,1,changed),/CONTEXT_MISMATCH/);f.registry.claim(f.authority.identity,f.mode,1,h).release();
 }finally{f.registry.close();}}
});
test('exact staged UTF8 boundary fits while overflow cannot be repaired by dropping records',()=>{
 const remaining=16384-Buffer.byteLength(prompt),text='🧭'.repeat(Math.floor(remaining/4))+'x'.repeat(remaining%4);
 const f=fixture({history:[{role:'user',content:text}]});try{f.authority.publish([1]);f.authority.release();f.registry.claim(f.authority.identity,f.mode,1,[{role:'user',content:text},{role:'user',content:prompt}]).release();}finally{f.registry.close();}
 const g=fixture({history:[{role:'user',content:text+'x'}]});try{g.authority.publish([1]);g.authority.release();assert.throws(()=>g.registry.claim(g.authority.identity,g.mode,1,[{role:'user',content:text}]),e=>e.code==='INTERACTION_CONTEXT_LIMIT'&&e.status===413);}finally{g.registry.close();}
});

test('trusted standalone policy uses committed prior metadata and refuses before claim',()=>{
 const f=fixture();try{assert.equal(f.authority.hasPriorConversation,true);f.authority.publish([1]);f.authority.release();
 assert.throws(()=>f.registry.claim(f.authority.identity,f.mode,1,pending(),{requireStandalone:true}),e=>e.code==='INTERACTION_CONTEXT_UNSUPPORTED'&&e.status===400);
 f.registry.claim(f.authority.identity,f.mode,1,pending()).release();
 }finally{f.registry.close();}
 const g=fixture({history:[]});try{assert.equal(g.authority.hasPriorConversation,false);g.authority.publish([1]);g.authority.release();const a=g.registry.claim(g.authority.identity,g.mode,1,[],{requireStandalone:true});assert.equal(a.hasPriorConversation,false);a.release();g.registry.cancel(g.authority.identity,g.mode);assert.equal(g.authority.hasPriorConversation,null);}finally{g.registry.close();}
 const r=new InteractionBudgets(),a=r.create(elapsedBudget(5000),binding);try{assert.equal(a.hasPriorConversation,null);a.publish([1]);a.release();assert.throws(()=>r.claim(a.identity,binding,1,[],{requireStandalone:true}),/CONTEXT_UNSUPPORTED/);r.claim(a.identity,binding,1).release();}finally{r.close();}
});
