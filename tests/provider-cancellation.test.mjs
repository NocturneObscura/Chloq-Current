import test from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import {EventEmitter} from 'node:events';
import {generateNvidiaChat} from '../backend/nvidiaProvider.js';
import {searchWeb} from '../backend/webSearch.js';
import {executePowerTool} from '../backend/exactTools.js';
import {orchestrate} from '../backend/executionOrchestrator.js';
import {decomposeTask} from '../backend/taskDecomposer.js';
import {validateDecomposition} from '../backend/decompositionValidator.js';

test('cancelled planning does not return a heuristic or structural fallback',async()=>{
  const controller=new AbortController();controller.abort(new Error('planning cancelled'));
  await assert.rejects(orchestrate('synthetic',{mockMode:true,signal:controller.signal}),/planning cancelled/);
  await assert.rejects(decomposeTask('synthetic',{},true,{signal:controller.signal}),/planning cancelled/);
  await assert.rejects(validateDecomposition({tasks:[]},'synthetic',true,{signal:controller.signal}),/planning cancelled/);
});

test('NVIDIA native request stops on parent abort without waiting for provider timeout',async()=>{
  const original=https.request;const controller=new AbortController();let destroyed=0;
  try{
    https.request=()=>{const request=new EventEmitter();request.end=()=>{};
      request.destroy=error=>{destroyed++;queueMicrotask(()=>request.emit('error',error));};return request;};
    const run=generateNvidiaChat({apiKey:'synthetic-test-key',messages:[{role:'user',content:'synthetic'}],signal:controller.signal});
    controller.abort(new Error('parent cancelled'));await assert.rejects(run,/parent cancelled/);
    assert.equal(destroyed,1);
  }finally{https.request=original;}
});
test('NVIDIA fetch transport inherits cancellation and pre-abort starts no request',async()=>{
  const controller=new AbortController();let calls=0;
  const fetchImpl=async(url,{signal})=>{calls++;return new Promise((resolve,reject)=>{
    signal.addEventListener('abort',()=>reject(signal.reason),{once:true});});};
  const args={apiKey:'synthetic-test-key',messages:[{role:'user',content:'synthetic'}],fetchImpl,signal:controller.signal};
  const run=generateNvidiaChat(args);controller.abort(new Error('parent cancelled'));
  await assert.rejects(run,/parent cancelled/);await assert.rejects(generateNvidiaChat(args),/parent cancelled/);
  assert.equal(calls,1);
});
test('search abort does not start its second strategy and power tool propagates parent signal',async()=>{
  const original=globalThis.fetch;const controller=new AbortController();let calls=0;
  try{
    globalThis.fetch=async(url,{signal})=>{calls++;return new Promise((resolve,reject)=>{
      signal.addEventListener('abort',()=>reject(signal.reason),{once:true});});};
    const run=executePowerTool('x=ALPHA y=BETA x^2+y^2=z','synthetic',undefined,{signal:controller.signal});
    controller.abort(new Error('parent cancelled'));await assert.rejects(run,/parent cancelled/);
    await assert.rejects(searchWeb('synthetic',5,{signal:controller.signal}),/parent cancelled/);
    assert.equal(calls,1);
  }finally{globalThis.fetch=original;}
});
test('search strategy deadlines cancel stalled bodies without a parent signal',async()=>{
  const originalFetch=globalThis.fetch,originalTimeout=AbortSignal.timeout;
  let calls=0,cancelled=0;const keepAlive=setTimeout(()=>{},2000);
  try{
    AbortSignal.timeout=()=>originalTimeout(30);
    globalThis.fetch=async()=>{calls++;return new Response(new ReadableStream({
      start(stream){stream.enqueue(new TextEncoder().encode('{'));},cancel(){cancelled++;}}));};
    assert.deepEqual(await searchWeb('fixed public timeout fixture'),[]);
    assert.equal(calls,2);assert.equal(cancelled,2);
  }finally{globalThis.fetch=originalFetch;AbortSignal.timeout=originalTimeout;clearTimeout(keepAlive);}
});
