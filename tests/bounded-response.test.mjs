import test from 'node:test';
import assert from 'node:assert/strict';
import { readBoundedText,readBoundedJson } from '../backend/boundedResponse.js';
test('decompressed response bytes are bounded independent of headers', async () => {
  assert.equal(await readBoundedText(new Response('hello'),5),'hello');
  await assert.rejects(readBoundedText(new Response('longer'),5),/RESPONSE_SIZE_LIMIT/);
  await assert.rejects(readBoundedText(new Response('hi',{headers:{'content-length':'100'}}),5),/RESPONSE_SIZE_LIMIT/);
  assert.equal(await readBoundedText(new Response(null),5),'');
  let buffered=false;
  await assert.rejects(readBoundedText({body:{},text:async()=>{buffered=true;return 'unbounded';}},5),/BOUNDED_RESPONSE_STREAM_UNAVAILABLE/);
  assert.equal(buffered,false);
});
test('bounded JSON never uses an unbounded json fallback or leaks invalid response text',async()=>{
  assert.deepEqual(await readBoundedJson(new Response('{"ok":true}')),{ok:true});
  await assert.rejects(readBoundedJson(new Response('x'.repeat(30)),20),/RESPONSE_SIZE_LIMIT/);
  await assert.rejects(readBoundedJson(new Response('PRIVATE_PARSE_SENTINEL')),error=>
    error.message==='INVALID_RESPONSE_JSON'&&!error.message.includes('SENTINEL'));
  let jsonCalled=false;
  await assert.rejects(readBoundedJson({body:{},json:()=>{jsonCalled=true;return {};}}),/STREAM_UNAVAILABLE/);
  assert.equal(jsonCalled,false);
});
test('parent cancellation releases a stalled response reader and does not wait for its source',async()=>{
  const controller=new AbortController();let cancelled=false;
  const response=new Response(new ReadableStream({
    start(stream){stream.enqueue(new TextEncoder().encode('{"unfinished":'));},
    cancel(){cancelled=true;return new Promise(()=>{});}
  }));
  const run=readBoundedJson(response,100,{signal:controller.signal});
  const rejection=assert.rejects(run,/public fixture cancelled/);
  controller.abort(new Error('public fixture cancelled'));await rejection;
  assert.equal(cancelled,true);assert.equal(response.body.locked,false);
});
test('size rejection also does not wait forever for cancellation cleanup',async()=>{
  for(const declared of [false,true]){
    let cancelled=false;
    const response=new Response(new ReadableStream({start(stream){stream.enqueue(new Uint8Array(11));},
      cancel(){cancelled=true;return new Promise(()=>{});}}),declared?{headers:{'content-length':'11'}}:{});
    await assert.rejects(readBoundedText(response,10),/RESPONSE_SIZE_LIMIT/);
    assert.equal(cancelled,true);assert.equal(response.body.locked,false);
  }
});
test('bounded buffer handles fragmented UTF8 without retaining per-chunk output',async()=>{
  const encoded=new TextEncoder().encode('aé😀z');
  const response=new Response(new ReadableStream({start(stream){for(const byte of encoded)stream.enqueue(Uint8Array.of(byte));stream.close();}}));
  assert.equal(await readBoundedText(response,encoded.length),'aé😀z');
});
test('caller cannot turn bounded reader into an arbitrary allocation',async()=>{
  for(const limit of [0,-1,Infinity,8*1024*1024+1,1.5]){
    const response=new Response('synthetic');await assert.rejects(readBoundedText(response,limit),/INVALID_RESPONSE_LIMIT/);
    assert.equal(response.body.locked,false);
  }
});
test('fragmented cancelled reads retire cancellation listeners after every chunk',async()=>{
  const controller=new AbortController(),signal=controller.signal;
  const add=signal.addEventListener.bind(signal),remove=signal.removeEventListener.bind(signal);
  let active=0,peak=0,retired=0;
  signal.addEventListener=(...args)=>{active++;peak=Math.max(peak,active);return add(...args);};
  signal.removeEventListener=(...args)=>{active--;retired++;return remove(...args);};
  let remaining=10000;
  const response=new Response(new ReadableStream({pull(stream){
    if(remaining-- > 0)stream.enqueue(Uint8Array.of(97));else stream.close();
  }}));
  assert.equal((await readBoundedText(response,10000,{signal})).length,10000);
  assert.equal(active,0);assert.equal(peak,1);assert.equal(retired,10001);
});
