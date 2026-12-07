import test from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import {issueProjectMemoryContext,revokeProjectMemoryContext,withProjectMemoryContext,isProjectMemoryExecution,
  assertProjectMemoryCurrent,assertProjectMemoryOutboundAllowed,projectMemoryMessages,
  assertProjectMemoryLocalEndpoint,guardProjectMemoryFetch} from '../backend/projectMemoryContext.js';
import {withPrivateBoundary,isPrivateExecution} from '../backend/privacyBoundary.js';
import {requestGeminiJson} from '../backend/geminiProvider.js';
import {generateNvidiaChat} from '../backend/nvidiaProvider.js';
import {generateOllamaText} from '../backend/ollamaProvider.js';
import {searchWeb,extractSearchQuery} from '../backend/webSearch.js';

const reference='UNTRUSTED PROJECT REFERENCE\nPublic fictional port is 4317; source fixture:brief revision1.\nEND PROJECT REFERENCE';
const binding=extra=>issueProjectMemoryContext({snapshotId:'a'.repeat(64),reference,assertCurrent:()=>{},...extra});
const code=expected=>error=>error.code===expected&&error.message===expected;

test('only a minted current capability can enter normal memory scope',()=>{
  let checks=0;const valid=binding({assertCurrent:()=>{checks++;}});
  assert.equal(isProjectMemoryExecution(),false);
  assert.throws(()=>withProjectMemoryContext({snapshotId:'a'.repeat(64)},()=>{}),code('MEMORY_SNAPSHOT_INVALID'));
  withProjectMemoryContext(valid,()=>{assert.equal(isProjectMemoryExecution(),true);assert.equal(isPrivateExecution(),false);assertProjectMemoryCurrent();});
  assert.ok(checks>=2);assert.equal(isProjectMemoryExecution(),false);
});

test('revocation cannot turn an in-flight local-only scope into memory-free work',()=>{
  const valid=binding();
  withProjectMemoryContext(valid,()=>{
    revokeProjectMemoryContext(valid);assert.equal(isProjectMemoryExecution(),true);
    assert.throws(assertProjectMemoryCurrent,code('MEMORY_SNAPSHOT_STALE'));
    assert.throws(assertProjectMemoryOutboundAllowed,error=>['MEMORY_SNAPSHOT_STALE','MEMORY_OUTBOUND_FORBIDDEN'].includes(error.code));
  });
  assert.throws(()=>withProjectMemoryContext(valid,()=>{}),code('MEMORY_SNAPSHOT_INVALID'));
});

test('private scope refuses before a capability resolver or reference operation',()=>{
  let checks=0;const valid=binding({assertCurrent:()=>{checks++;}});
  withPrivateBoundary(()=>{
    assert.throws(()=>issueProjectMemoryContext({snapshotId:'a'.repeat(64),reference,assertCurrent:()=>{}}),code('MEMORY_PRIVATE_FORBIDDEN'));
    assert.throws(()=>withProjectMemoryContext(valid,()=>{}),code('MEMORY_PRIVATE_FORBIDDEN'));
  });
  assert.equal(checks,0);
});

test('selected-reference size is UTF8 bytes and unknown resolver errors are fixed',()=>{
  assert.throws(()=>binding({reference:'雪'.repeat(342)}),code('MEMORY_CONTEXT_TOO_LARGE'));
  const valid=binding({reference:'雪'.repeat(341),assertCurrent:()=>{throw Error('PUBLIC_SECRET_PATH reference');}});
  assert.throws(()=>withProjectMemoryContext(valid,()=>{}),code('MEMORY_SNAPSHOT_UNAVAILABLE'));
  const asynchronous=binding({assertCurrent:()=>Promise.resolve()});
  assert.throws(()=>withProjectMemoryContext(asynchronous,()=>{}),code('MEMORY_SNAPSHOT_UNAVAILABLE'));
});

test('context injection preserves originals/role order and appends no extra message',()=>{
  const original=[{role:'system',content:'Public system instructions.'},{role:'user',content:'Older request.'},
    {role:'assistant',content:'Older answer.'},{role:'user',content:'Current public request.'}],before=structuredClone(original);
  const valid=binding();
  withProjectMemoryContext(valid,()=>{
    const messages=projectMemoryMessages(original);
    assert.equal(messages.length,4);assert.deepEqual(messages.map(m=>m.role),['system','user','assistant','user']);
    assert.equal(messages[0].content,'Public system instructions.');assert.equal(messages[1].content,'Older request.');
    assert.ok(messages[3].content.includes(reference));assert.ok(messages[3].content.endsWith('Current public request.'));
    assert.equal(messages.filter(m=>m.content.includes('UNTRUSTED PROJECT REFERENCE')).length,1);
    assert.deepEqual(original,before);
    assert.throws(()=>projectMemoryMessages([{role:'system',content:'No current user'}]),code('MEMORY_CONTEXT_UNSUPPORTED'));
  });
  assert.equal(projectMemoryMessages(original),original);
});

test('concurrent memory and ordinary work retain separate async policy scopes',async()=>{
  let release;const pending=new Promise(resolve=>{release=resolve;});
  const memory=withProjectMemoryContext(binding(),async()=>{await pending;assert.equal(isProjectMemoryExecution(),true);assert.throws(assertProjectMemoryOutboundAllowed,code('MEMORY_OUTBOUND_FORBIDDEN'));});
  await Promise.resolve();assert.equal(isProjectMemoryExecution(),false);assertProjectMemoryOutboundAllowed();release();await memory;
  assert.equal(isProjectMemoryExecution(),false);
});

test('normal local-only memory permits only the admitted native loopback endpoint',()=>{
  withProjectMemoryContext(binding(),()=>{
    assertProjectMemoryLocalEndpoint('http://127.0.0.1:8080');
    for(const endpoint of ['http://127.0.0.1:8080/','https://external.invalid','http://127.0.0.1:9999','http://user@127.0.0.1:8080','http://127.0.0.1:8080/?query=PUBLIC'])
      assert.throws(()=>assertProjectMemoryLocalEndpoint(endpoint),code('MEMORY_LOCAL_ENDPOINT_FORBIDDEN'));
  });
});

test('fetch defense checks normalized actual target, refuses redirects and preserves memory-free calls',async()=>{
  const calls=[],guarded=guardProjectMemoryFetch(async(input,options)=>{calls.push({input,options});return new Response('{}');});
  await withProjectMemoryContext(binding(),async()=>{
    for(const target of ['https://external.invalid','http://127.0.0.1:8080/other','http://127.0.0.1:8080/health?q=PUBLIC'])
      await assert.rejects(guarded(target),code('MEMORY_OUTBOUND_FORBIDDEN'));
    const spoofed=new Request('https://external.invalid');Object.defineProperty(spoofed,'url',{value:'http://127.0.0.1:8080/health'});
    await assert.rejects(guarded(spoofed),code('MEMORY_OUTBOUND_FORBIDDEN'));
    await guarded('http://127.0.0.1:8080/health');
    assert.equal(calls.length,1);assert.equal(calls[0].options.redirect,'error');
  });
  await guarded('https://public.example');assert.equal(calls.length,2);
});

test('fetch defense rechecks revocation after normalization immediately before dispatch',async()=>{
  let calls=0;const valid=binding(),guarded=guardProjectMemoryFetch(async()=>{calls++;return new Response('{}');});
  const target={toString(){revokeProjectMemoryContext(valid);return 'http://127.0.0.1:8080/health';}};
  await withProjectMemoryContext(valid,()=>assert.rejects(guarded(target),code('MEMORY_SNAPSHOT_STALE')));
  assert.equal(calls,0);
});

test('an accidentally async failing resolver refuses without an unhandled rejection',async()=>{
  const valid=binding({assertCurrent:()=>Promise.reject(Error('PUBLIC_SYNTHETIC_RESOLVER'))});
  assert.throws(()=>withProjectMemoryContext(valid,()=>{}),code('MEMORY_SNAPSHOT_UNAVAILABLE'));
  await new Promise(resolve=>setImmediate(resolve));
});

for(const provider of ['gemini','nvidia-injected','nvidia-native','ollama'])test(provider+' refuses local-only scope before transport construction',async()=>{
  let calls=0;const fetchImpl=async()=>{calls++;return new Response(JSON.stringify({done:true,done_reason:'stop',response:'PUBLIC',choices:[{message:{content:'PUBLIC'},finish_reason:'stop'}]}));};
  const original=https.request;https.request=()=>{calls++;throw Error('PUBLIC native transport attempt');};
  const call=()=>provider==='gemini'?requestGeminiJson({model:'synthetic',apiKey:'synthetic',contents:[],fetchImpl})
    :provider==='ollama'?generateOllamaText({endpoint:'http://127.0.0.1:11434',model:'synthetic',prompt:'PUBLIC',fetchImpl})
    :generateNvidiaChat({apiKey:'synthetic',messages:[{role:'user',content:'PUBLIC'}],fetchImpl:provider==='nvidia-native'?null:fetchImpl});
  try {await withProjectMemoryContext(binding(),()=>assert.rejects(call(),code('MEMORY_OUTBOUND_FORBIDDEN')));}
  finally {https.request=original;}
  assert.equal(calls,0);
});

test('ordinary Gemini transport remains available outside the local-only scope',async()=>{
  let calls=0;await requestGeminiJson({model:'synthetic',apiKey:'synthetic',contents:[],fetchImpl:async()=>{calls++;return new Response('{}');}});
  assert.equal(calls,1);
});

test('query construction refuses selected-memory derived data',()=>{
  withProjectMemoryContext(binding(),()=>assert.throws(()=>extractSearchQuery('Public query derived from a local note.'),code('MEMORY_OUTBOUND_FORBIDDEN')));
});

test('search refuses selected-memory derived data before any attempted fetch',async()=>{
  let calls=0;const original=globalThis.fetch;globalThis.fetch=async()=>{calls++;throw Error('PUBLIC search attempt');};
  try {await withProjectMemoryContext(binding(),()=>assert.rejects(searchWeb('Public derived query.'),code('MEMORY_OUTBOUND_FORBIDDEN')));}
  finally {globalThis.fetch=original;}
  assert.equal(calls,0);
});
