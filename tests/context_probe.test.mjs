import test from 'node:test';
import assert from 'node:assert/strict';
import { probeContext } from '../backend/contextProbe.js';
test('caller cancellation propagates and stops subsequent metadata requests',async()=>{
  const controller=new AbortController();let calls=0;
  const fetchImpl=async(url,options)=>{
    calls++;
    if(calls===1) {
      controller.abort(new Error('synthetic cancellation'));
      return new Response(JSON.stringify({prompt:'x'}));
    }
    assert.equal(options.signal.aborted,true);
    options.signal.throwIfAborted();
    throw new Error('Cancelled request unexpectedly continued');
  };
  await assert.rejects(probeContext({messages:[{role:'user',content:'x'}],maxTokens:1,
    signal:controller.signal,fetchImpl}),/synthetic cancellation/);
  assert.equal(calls,1);
});
test('context metadata body cancellation does not wait for stalled source cleanup',async()=>{
  const controller=new AbortController();let calls=0,cancelled=false,stream;
  const fetchImpl=async(url,options)=>{
    calls++;
    if(calls>1)options.signal.throwIfAborted();
    return new Response(new ReadableStream({start(value){stream=value;},
      cancel(){cancelled=true;return new Promise(()=>{});}}));
  };
  const pending=probeContext({messages:[],maxTokens:1,signal:controller.signal,fetchImpl});
  let settled=false;
  const result=pending.then(()=>({ok:true}),error=>{settled=true;return {error};});
  await new Promise(resolve=>setTimeout(resolve,10));
  controller.abort(new Error('synthetic metadata cancellation'));
  await new Promise(resolve=>setTimeout(resolve,50));
  const bounded=settled;
  // Rescue the pre-fix reader so a deliberately failing regression leaks no job.
  if(!bounded){stream.enqueue(new TextEncoder().encode('{"prompt":"x"}'));stream.close();}
  const outcome=await result;
  assert.equal(bounded,true);assert.equal(cancelled,true);assert.equal(calls,1);
  assert.match(outcome.error.message,/synthetic metadata cancellation/);
});
test('metadata HTTP failure prevents all later endpoints',async()=>{
  let calls=0;
  await assert.rejects(probeContext({messages:[],maxTokens:1,fetchImpl:async()=>{
    calls++;return new Response('{}',{status:503});
  }}),/CONTEXT_PROBE_HTTP_FAILED/);
  assert.equal(calls,1);
});
test('context probe uses only loopback bounded metadata and rejects overflow without generation', async () => {
  const routes=[];
  const fetchImpl=async(url,options)=>{
    routes.push(url);assert.equal(options.redirect,'error');assert.ok(options.signal);
    const body=url.endsWith('apply-template')?{prompt:'synthetic'}:url.endsWith('tokenize')?{tokens:[1,2,3]}:{default_generation_settings:{n_ctx:4}};
    return new Response(JSON.stringify(body));
  };
  const r=await probeContext({messages:[{role:'user',content:'synthetic'}],maxTokens:2,fetchImpl});
  assert.equal(r.fits,false);assert.equal(r.promptTokens,3);
  assert.equal(routes.length,3);assert.ok(routes.every(url=>url.startsWith('http://127.0.0.1:8080/')));
  assert.ok(!routes.some(url=>url.includes('completions')));
});
test('missing runtime metadata fails closed',async()=>{
  await assert.rejects(probeContext({messages:[],maxTokens:1,fetchImpl:async()=>new Response('{}')}),/TEMPLATE_UNAVAILABLE/);
});
test('unsupported messages and oversized UTF-8 input never reach the runtime',async()=>{
  let calls=0;const fetchImpl=async()=>{calls++;throw Error('Unexpected network');};
  for (const message of [{role:'user',content:[{type:'text',text:'x'}]},
    {role:'tool',content:'x'}, {role:'user',content:'x',name:'extra'},
    {role:'user',content:'é'.repeat(32769)}]) {
    await assert.rejects(probeContext({messages:[message],maxTokens:1,fetchImpl}),/UNSUPPORTED_CONTEXT_MESSAGE|CONTEXT_INPUT_SIZE_LIMIT/);
  }
  assert.equal(calls,0);
});
test('malformed tokens, unavailable capacity and oversized responses fail closed',async()=>{
  const cases=[
    [{tokens:[-1]}, {default_generation_settings:{n_ctx:1024}}, /TOKENS_UNAVAILABLE/],
    [{tokens:[1]}, {}, /CAPACITY_UNAVAILABLE/],
    [{tokens:[1]}, {default_generation_settings:{n_ctx:1.5}}, /CAPACITY_UNAVAILABLE/]
  ];
  for (const [tokens,props,error] of cases) {
    const fetchImpl=async url=>new Response(JSON.stringify(url.endsWith('apply-template')?{prompt:'x'}:url.endsWith('tokenize')?tokens:props));
    await assert.rejects(probeContext({messages:[{role:'user',content:'x'}],maxTokens:1,fetchImpl}),error);
  }
  await assert.rejects(probeContext({messages:[],maxTokens:1,
    fetchImpl:async()=>new Response('x'.repeat(262145))}),/RESPONSE_SIZE_LIMIT/);
});
