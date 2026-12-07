import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
const r1='1'.repeat(64),r2='2'.repeat(64),defer=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve};};
const response=(data,status=200)=>({ok:status>=200&&status<300,status,json:async()=>data});
function fixture(handler){
 const elements=new Map(),requests=[],writes=[];
 function element(){const e={value:'',style:{},listeners:{},children:[],classList:{add(){},remove(){}},addEventListener(n,f){this.listeners[n]=f;},querySelector:()=>element(),querySelectorAll(){return this.buttons??[];},appendChild(){},remove(){}};let html='';Object.defineProperty(e,'innerHTML',{get:()=>html,set:v=>{html=v;e.buttons=[...v.matchAll(/data-key-index="(\d+)"/g)].map(m=>({...element(),dataset:{keyIndex:m[1]},disabled:false}));}});Object.defineProperty(e,'textContent',{get:()=>html,set:v=>{html=String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');}});return e;}
 const get=id=>{if(!elements.has(id))elements.set(id,element());return elements.get(id);};get('key-provider').value='gemini';
 const context=vm.createContext({document:{getElementById:get,createElement:element,querySelector:()=>null,querySelectorAll:()=>[]},window:{addEventListener(){}},console:{warn(){},error(){},log(){}},AbortSignal,AbortController,setTimeout,clearTimeout,localStorage:{removeItem(){},setItem(){writes.push('local');}},sessionStorage:{removeItem(){},setItem(){writes.push('session');}},fetch:async(url,opts={})=>{const body=opts.body?JSON.parse(opts.body):null;requests.push({url,body});return handler(url,body,requests);}});
 vm.runInContext(fs.readFileSync(new URL('../frontend/app.js',import.meta.url),'utf8'),context);
 const run=s=>vm.runInContext(s,context),load=()=>run('fetchSavedKeys()'),buttons=()=>get('saved-keys-list').buttons??[];
 return{get,run,context,requests,writes,load,buttons,click:button=>button.listeners.click()};
}
const view=(revision=r1)=>({gemini:['...G111'],nvidia:['...N111'],revision});
test('detached old-provider row never reinterprets index under current provider',async()=>{
 const f=fixture(async()=>response(view()));await f.load();const old=f.buttons()[0];f.get('key-provider').value='nvidia';await f.load();const before=f.requests.length;await f.click(old);assert.equal(f.requests.length,before);assert.match(f.get('saved-keys-list').innerHTML,/N111/);
});
test('valid removal carries exact rendered provider and revision; duplicate clicks send once',async()=>{
 const held=defer();const f=fixture(async url=>url.endsWith('/list')?response(view()):held.promise);await f.load();const row=f.buttons()[0],pending=f.click(row),duplicate=f.click(row);const sent=f.requests.filter(x=>x.url.endsWith('/remove'));held.resolve(response({removed:true,keys:[],revision:r2}));await Promise.all([pending,duplicate]);assert.equal(sent.length,1);assert.deepEqual(sent[0].body,{provider:'gemini',index:0,expectedRevision:r1});assert.equal(f.get('saved-keys-list').innerHTML,'');
});
test('late removal acknowledgement cannot overwrite a newer provider view',async()=>{
 const held=defer();const f=fixture(async url=>url.endsWith('/list')?response(view(r2)):held.promise);await f.load();const pending=f.click(f.buttons()[0]);f.get('key-provider').value='nvidia';await f.load();held.resolve(response({removed:true,keys:['...WRONG'],revision:r2}));await pending;assert.match(f.get('saved-keys-list').innerHTML,/N111/);assert.doesNotMatch(f.get('saved-keys-list').innerHTML,/WRONG/);
});
test('late list acknowledgement cannot replace a newer list generation',async()=>{
 const held=defer();let calls=0;const f=fixture(async()=>++calls===1?held.promise:response(view(r2)));const old=f.load();f.get('key-provider').value='nvidia';await f.load();held.resolve(response({gemini:['...OLDG'],nvidia:['...OLDN'],revision:r1}));await old;assert.match(f.get('saved-keys-list').innerHTML,/N111/);assert.doesNotMatch(f.get('saved-keys-list').innerHTML,/OLDN/);
});
test('Add acknowledgement preserves a newer typed key and another provider view',async()=>{
 for(const switchProvider of [false,true]){const held=defer();const f=fixture(async url=>url.endsWith('/list')?response(view(r2)):held.promise);f.run('setupEventListeners()');await f.load();f.get('gemini-key-input').value='PUBLIC_CAPTURED_KEY';const pending=f.get('save-key-btn').listeners.click();f.get('gemini-key-input').value='PUBLIC_NEW_KEY_DRAFT';if(switchProvider){f.get('key-provider').value='nvidia';await f.load();}held.resolve(response({added:true,keys:['...ADDED'],revision:r2}));await pending;assert.equal(f.get('gemini-key-input').value,'PUBLIC_NEW_KEY_DRAFT');if(switchProvider){assert.match(f.get('saved-keys-list').innerHTML,/N111/);assert.doesNotMatch(f.get('saved-keys-list').innerHTML,/ADDED/);}assert.deepEqual(f.writes,[]);}
});
test('missing list revision fails closed and stale409 never retries old deletion',async()=>{
 const missing=fixture(async()=>response({gemini:['...G111'],nvidia:[]}));await missing.load();const before=missing.requests.length;await missing.click(missing.buttons()[0]);assert.equal(missing.requests.length,before);
 const f=fixture(async url=>url.endsWith('/list')?response(view()):response({error:'CHLOQ_KEY_VIEW_STALE'},409));await f.load();await f.click(f.buttons()[0]);assert.equal(f.requests.filter(x=>x.url.endsWith('/remove')).length,1);assert.match(f.get('key-status').textContent,/changed|reload/i);
});
