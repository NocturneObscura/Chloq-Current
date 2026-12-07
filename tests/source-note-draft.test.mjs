import test from 'node:test';import assert from 'node:assert/strict';import * as memory from '../frontend/projectMemory.js';
const candidate={title:'Public brief',url:'https://example.org/brief',snippet:'PUBLIC source says seven.',acquisition:'duckduckgo_html',retrievedAt:'2026-11-08T03:00:00.000Z'};
test('source projection keeps complete source strings with method/time, without approval or invented hash',()=>{
 assert.equal(typeof memory.prepareSearchSourceDraft,'function');
 assert.deepEqual(memory.prepareSearchSourceDraft(candidate),{ok:true,source:{label:'DDG snippet · 2026-11-08T03:00:00.000Z · Public brief',reference:'https://example.org/brief',excerpt:'PUBLIC source says seven.'}});
 const api=memory.prepareSearchSourceDraft({...candidate,acquisition:'duckduckgo_api'});assert.equal(api.source.label,'DDG instant answer · 2026-11-08T03:00:00.000Z · Public brief');
});
test('oversized label,reference,excerpt or escaped whole record refuses without shortening',()=>{
 assert.equal(typeof memory.prepareSearchSourceDraft,'function');
 for(const patch of [{title:'雪'.repeat(40)},{url:'https://example.org/'+'x'.repeat(250)},{snippet:'雪'.repeat(342)},{snippet:'\u0000'.repeat(350)}]){
  const actual=memory.prepareSearchSourceDraft({...candidate,...patch});assert.equal(actual.ok,false);assert.equal(actual.source,undefined);assert.match(actual.message,/bytes|byte/);
 }
 const fit=memory.prepareSearchSourceDraft({...candidate,snippet:'雪'.repeat(341)+'x'});assert.equal(fit.ok,true);assert.equal(fit.source.excerpt,'雪'.repeat(341)+'x');
});
test('private or fabricated source metadata cannot become a normal note draft',()=>{
 assert.equal(typeof memory.prepareSearchSourceDraft,'function');
 for(const patch of [{snippet:'#private PUBLIC secret'},{privateMode:true},{acquisition:'model_guess'},{retrievedAt:'yesterday'},{url:'javascript:BAD()'},{url:'http://user:secret@example.org/'},{url:'https://example.org/\n'}])
  assert.equal(memory.prepareSearchSourceDraft({...candidate,...patch}).ok,false);
});
test('curated note plus complete source uses bounded field and conservative whole-record checks',()=>{
 assert.equal(typeof memory.projectNoteSizeIssue,'function');
 const source={label:'Public',reference:'https://example.org',excerpt:'x'.repeat(1024)};
 assert.equal(memory.projectNoteSizeIssue({text:'A short note',source}),null);
 assert.match(memory.projectNoteSizeIssue({text:'y'.repeat(1024),source}),/2048/);
 assert.match(memory.projectNoteSizeIssue({text:'雪'.repeat(342),source}),/1024/);
 assert.match(memory.projectNoteSizeIssue({text:'x',source:{...source,excerpt:'\u0000'.repeat(350)}}),/2048/);
});
