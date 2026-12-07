import test from 'node:test';
import assert from 'node:assert/strict';
import {searchWeb,formatSearchContext} from '../backend/webSearch.js';

const row={url:'https://example.org/public',title:'PUBLIC title',snippet:'PUBLIC synthetic snippet remains paired.'};
const html='<div class="result"><a class="result__a" href="'+row.url+'">'+row.title+'</a><div class="result__snippet">'+row.snippet+'</div></div>';
async function run(respond,{metadata=true,signal}={}) {
 const original=globalThis.fetch,calls=[];
 globalThis.fetch=async(url,options)=>{calls.push(String(url).includes('html.duckduckgo')?'html':'api');return respond(calls.at(-1),options);};
 try{return {value:await searchWeb('PUBLIC_QUERY_NOT_FOR_LOGS',5,{withMetadata:metadata,signal}),calls};}finally{globalThis.fetch=original;}
}
test('both failed acquisition branches differ from parsed empty responses without changing legacy arrays',async()=>{
 const failed=()=>{throw Error('PUBLIC_ERROR_NOT_FOR_LOGS');};
 const unavailable=await run(failed),empty=await run(kind=>new Response(kind==='html'?'':'{}'));
 assert.equal(unavailable.value.outcome,'acquisition_failed');assert.equal(empty.value.outcome,'no_supported_rows');
 for(const value of [unavailable.value,empty.value]){assert.deepEqual(value.results,[]);assert.equal(value.acquisition,null);assert.equal(value.retrievedAt,null);assert.ok(Object.isFrozen(value));}
 assert.deepEqual(unavailable.calls,['html','api']);assert.deepEqual(empty.calls,['html','api']);
 assert.deepEqual((await run(failed,{metadata:false})).value,[]);
 assert.deepEqual((await run(kind=>new Response(kind==='html'?'':'{}'),{metadata:false})).value,[]);
});
test('unsupported or challenge-looking HTML never certifies zero web results, including partial endpoint failure',async()=>{
 for(const [body,status,api] of [['',200,'{}'],['<form id="anomaly-form">human challenge</form>',202,'{}'],['<p>unknown layout</p>',200,null],['<div>'.repeat(20001),200,'{}']]) {
  const {value}=await run(kind=>{if(kind==='api'&&api===null)throw Error('PUBLIC failure');return new Response(kind==='html'?body:api,{status:kind==='html'?status:200});});
  assert.equal(value.outcome,'no_supported_rows');assert.equal(value.acquisition,null);assert.deepEqual(value.results,[]);
 }
});
test('HTML rows skip fallback; API rows after HTML failure retain actual acquisition and legacy values',async()=>{
 const direct=await run(()=>new Response(html));assert.equal(direct.value.outcome,'rows_returned');assert.deepEqual(direct.calls,['html']);
 assert.deepEqual(direct.value.results,[row]);assert.ok(Object.isFrozen(direct.value.results[0]));
 const respond=kind=>{if(kind==='html')throw Error('PUBLIC failure');return new Response(JSON.stringify({AbstractURL:row.url,Heading:row.title,AbstractText:row.snippet}));};
 const fallback=await run(respond);assert.equal(fallback.value.outcome,'rows_returned');assert.equal(fallback.value.acquisition,'duckduckgo_api');
 assert.deepEqual(fallback.value.results,[row]);assert.deepEqual((await run(respond,{metadata:false})).value,[row]);
 assert.equal(fallback.value.retrievedAt,new Date(fallback.value.retrievedAt).toISOString());
});
test('processing failures stay generic and do not disclose queries or raw exception text',async()=>{
 const logs=[],originals=[console.log,console.warn];console.log=(...x)=>logs.push(x.join(' '));console.warn=(...x)=>logs.push(x.join(' '));
 try {
  for(const respond of [kind=>new Response(kind==='html'?'':'}',{status:kind==='html'?503:200}),()=>{throw Error('PUBLIC_ERROR_NOT_FOR_LOGS');},()=>new Response('x',{headers:{'content-length':'2097153'}})]){
   const {value}=await run(respond);assert.equal(value.outcome,'acquisition_failed');assert.deepEqual(Object.keys(value).sort(),['acquisition','outcome','results','retrievedAt']);
  }
  assert.doesNotMatch(logs.join('\n'),/PUBLIC_QUERY_NOT_FOR_LOGS|PUBLIC_ERROR_NOT_FOR_LOGS/);
 }finally{[console.log,console.warn]=originals;}
});
test('parent abort is propagated without a classified outcome or second endpoint',async()=>{
 const controller=new AbortController();let count=0;
 await assert.rejects(run(()=>{count++;controller.abort(Error('PUBLIC parent cancelled'));return new Response('');},{signal:controller.signal}),/parent cancelled/);
 assert.equal(count,1);await assert.rejects(run(()=>{count++;return new Response('');},{signal:controller.signal}),/parent cancelled/);assert.equal(count,1);
});
test('empty legacy context abstains without claiming the web has no results',()=>{
 const context=formatSearchContext([],'PUBLIC query');assert.match(context,/could not be verified/);assert.doesNotMatch(context,/returned no results|no results found/i);
});
