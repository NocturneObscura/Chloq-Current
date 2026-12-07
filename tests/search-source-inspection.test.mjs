import test from 'node:test';import assert from 'node:assert/strict';
import * as evidence from '../backend/evidencePrompt.js';
const row={title:'Public source',url:'https://example.org/public',snippet:'PUBLIC_RAW_SOURCE seven, not the model answer.'};
const observation=()=>({results:[{...row}],acquisition:'duckduckgo_html',retrievedAt:'2026-11-08T02:00:00.000Z'});
test('inspection packet preserves exact admitted rows, task identity, method and retrieval time',()=>{
 assert.equal(typeof evidence.createSearchInspection,'function');
 const a=evidence.createSearchInspection(observation(),3),b=evidence.createSearchInspection(observation(),3);
 assert.equal(a.status,'available');assert.equal(a.packet.taskId,3);assert.match(a.packet.snapshotId,/^[a-f0-9-]{36}$/);
 assert.notEqual(a.packet.snapshotId,b.packet.snapshotId);assert.equal(a.packet.retrievedAt,observation().retrievedAt);
 assert.equal(a.packet.acquisition,'duckduckgo_html');assert.deepEqual(a.packet.results,[row]);
 assert.ok(Object.isFrozen(a.packet)&&Object.isFrozen(a.packet.results)&&Object.isFrozen(a.packet.results[0]));
});
test('inspection limits refuse whole without prefixing fields, while no evidence adds no packet',()=>{
 assert.equal(typeof evidence.createSearchInspection,'function');assert.equal(evidence.createSearchInspection({...observation(),results:[]},1),undefined);
 for(const [key,value]of [['title','x'.repeat(513)],['url','https://example.org/'+'x'.repeat(2048)],['snippet','雪'.repeat(1366)]]){
  const got=evidence.createSearchInspection({...observation(),results:[{...row,[key]:value}]},1);
  assert.deepEqual(got,{status:'unavailable',reason:'SOURCE_INSPECTION_LIMIT'});
 }
 const tooMany=Array.from({length:6},()=>({...row}));assert.equal(evidence.createSearchInspection({...observation(),results:tooMany},1).status,'unavailable');
});
test('inspection refuses hidden private assertions, unknown method, invalid timestamp and malformed source URL',()=>{
 assert.equal(typeof evidence.createSearchInspection,'function');
 for(const change of [{acquisition:'model_guess'},{retrievedAt:'yesterday'},{results:[{...row,snippet:'#private PUBLIC marker'}]},{results:[{...row,url:'http://user:secret@example.org/'}]}])
  assert.equal(evidence.createSearchInspection({...observation(),...change},1).status,'unavailable');
});
test('complete multibyte field boundaries fit without normalization or shortening',()=>{
 const source={title:'雪'.repeat(170)+'xx',url:'https://example.org/'+'x'.repeat(2048-'https://example.org/'.length),snippet:'雪'.repeat(1365)+'x'};
 const got=evidence.createSearchInspection({...observation(),results:[source]},1);assert.equal(got.status,'available');assert.deepEqual(got.packet.results,[source]);
});
