import test from 'node:test';import assert from 'node:assert/strict';
import * as evidence from '../backend/evidencePrompt.js';
let mod={};try{mod=await import('../frontend/searchSources.js');}catch(error){if(error.code!=='ERR_MODULE_NOT_FOUND')throw error;}
class Element {
 constructor(tag){this.tagName=tag;this.children=[];this.listeners={};this.className='';this.textContent='';}
 append(...children){for(const x of children){this.children.push(x);x.parent=this;}}appendChild(x){this.append(x);return x;}
 addEventListener(type,cb){this.listeners[type]=cb;}remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this);}
 replaceChildren(...children){this.children=[];this.textContent='';this.append(...children);}click(){this.listeners.click?.();}
}
const all=node=>[node,...node.children.flatMap(all)];
const contents=node=>all(node).map(x=>x.textContent).join('\n');
const setup=()=>{
 assert.equal(typeof mod.createSearchSourceInspector,'function');const root=new Element('root');let allowed=true;
 const document={createElement:tag=>new Element(tag),querySelectorAll:selector=>all(root).filter(x=>x.className===selector.slice(1))};
 const inspector=mod.createSearchSourceInspector({document,isAllowed:()=>allowed});return{root,inspector,setAllowed:v=>allowed=v};
};
const result=(taskId=1,patch={})=>({taskId,source_inspection:{status:'available',packet:{schemaVersion:1,snapshotId:'00000000-0000-4000-8000-000000000001',taskId,
 acquisition:'duckduckgo_html',retrievedAt:'2026-11-08T02:00:00.000Z',results:[{title:'<img src=x onerror=BAD()>',url:'https://127.0.0.1/never-request',snippet:'PUBLIC_SNIPPET <script>BAD()</script> **untrusted**'}],...patch}}});
test('source DOM preserves exact inert text, apart from model prose; clear removes and cannot reconstruct',()=>{
 const{root,inspector}=setup(),token=inspector.beginTurn();assert.equal(inspector.accept(token,1,result()),'stored');inspector.mount(token,root);inspector.endTurn(token);
 assert.match(contents(root),/PUBLIC_SNIPPET <script>BAD\(\)<\/script>/);assert.match(contents(root),/https:\/\/127.0.0.1\/never-request/);
 assert.ok(!all(root).some(x=>['a','img','script','iframe'].includes(x.tagName)));assert.match(contents(root),/not verified/);
 const clear=all(root).find(x=>x.tagName==='button'&&x.textContent==='Clear these retrieved sources');clear.click();assert.doesNotMatch(contents(root),/PUBLIC_SNIPPET/);
 inspector.mount(token,root);assert.doesNotMatch(contents(root),/PUBLIC_SNIPPET/);
});
test('stale tokens cannot accept or mount after reset, or current scope becomes private/local-only',()=>{
 const{root,inspector,setAllowed}=setup(),old=inspector.beginTurn();inspector.accept(old,1,result());inspector.reset();
 assert.equal(inspector.accept(old,1,result()),'ignored');inspector.mount(old,root);assert.doesNotMatch(contents(root),/PUBLIC_SNIPPET/);
 const token=inspector.beginTurn();inspector.accept(token,1,result());setAllowed(false);inspector.mount(token,root);assert.doesNotMatch(contents(root),/PUBLIC_SNIPPET/);
});
test('private or project metadata, mismatched task, unknown packet keys and bad fields cannot create cards',()=>{
 const{root,inspector}=setup();
 for(const value of [{...result(),private_mode:true},{...result(),project_memory:{policy:'local_only'}},result(2),result(1,{private_mode:true}),result(1,{acquisition:'invented'}),result(1,{results:[{title:'Bad',url:'javascript:BAD()',snippet:'PUBLIC_BAD_SOURCE'}]})]){
  const token=inspector.beginTurn();assert.equal(inspector.accept(token,1,value),'unavailable');inspector.mount(token,root);inspector.endTurn(token);
 }
 assert.doesNotMatch(contents(root),/PUBLIC_SNIPPET|PUBLIC_BAD_SOURCE/);assert.match(contents(root),/unavailable/);
});
test('pending and mounted packets share whole64KiB budget; ending an unpublished turn releases its reservation',()=>{
 const{root,inspector}=setup(),large=result(1,{results:[{title:'PUBLIC',url:'https://example.org/',snippet:'x'.repeat(3900)},{title:'PUBLIC2',url:'https://example.org/2',snippet:'y'.repeat(3900)}]});
 const pending=[];let stored=0,limited=0;
 for(let i=0;i<12;i++){const token=inspector.beginTurn();pending.push(token);const outcome=inspector.accept(token,1,large);if(outcome==='stored')stored++;else if(outcome==='unavailable')limited++;}
 assert.ok(stored>0&&stored<12&&limited>0);for(const token of pending)inspector.endTurn(token);
 const token=inspector.beginTurn();assert.equal(inspector.accept(token,1,large),'stored');inspector.mount(token,root);inspector.endTurn(token);inspector.reset();assert.doesNotMatch(contents(root),/xxxxxxxx/);
 const next=inspector.beginTurn();assert.equal(inspector.accept(next,1,large),'stored');
});
test('completed sources survive next normal turn; reset removes mounted text and invalidates all old tokens',()=>{
 const{root,inspector}=setup(),a=inspector.beginTurn();inspector.accept(a,1,result());inspector.mount(a,root);inspector.endTurn(a);
 const b=inspector.beginTurn();inspector.endTurn(b);assert.match(contents(root),/PUBLIC_SNIPPET/);inspector.reset();assert.doesNotMatch(contents(root),/PUBLIC_SNIPPET/);
});

test('aggregate exactly65536 bytes fits; +one packet refuses, clear releases once, duplicate acceptance is inert',()=>{
 const{root,inspector}=setup();
 const sized=size=>{const r=result(1,{results:Array.from({length:3},(_,i)=>({title:'P',url:'https://example.org/'+i,snippet:'x'}))});
  let extra=size-new TextEncoder().encode(JSON.stringify(r.source_inspection.packet)).length;
  for(const row of r.source_inspection.packet.results){const count=Math.min(extra,4095);row.snippet+='x'.repeat(count);extra-=count;}
  assert.equal(extra,0);assert.equal(new TextEncoder().encode(JSON.stringify(r.source_inspection.packet)).length,size);return r;};
 let first;
 for(let i=0;i<6;i++){const token=inspector.beginTurn(),r=sized(i===5?10926:10922);if(!i)first=token;
  assert.equal(inspector.accept(token,1,r),'stored');assert.equal(inspector.accept(token,1,r),'ignored');inspector.mount(token,root);inspector.endTurn(token);}
 const blocked=inspector.beginTurn();assert.equal(inspector.accept(blocked,1,result()),'unavailable');inspector.mount(blocked,root);assert.match(contents(root),/conversation limit.*Clear older retrieved sources/);inspector.endTurn(blocked);
 const button=all(root).find(x=>x.tagName==='button'&&x.textContent==='Clear these retrieved sources');button.click();button.click();
 const next=inspector.beginTurn();assert.equal(inspector.accept(next,1,sized(10922)),'stored');
 assert.equal(inspector.accept(first,1,result()),'ignored');
});
