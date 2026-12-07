import test from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import { EventEmitter } from 'node:events';
import { generateNvidiaChat } from '../backend/nvidiaProvider.js';

test('native NVIDIA transport bounds stalled, oversized and interrupted responses', async () => {
  const original = https.request;
  try {
    for (const scenario of ['deadline', 'oversized', 'interrupted', 'empty', 'success']) {
      https.request = (url, options, callback) => {
        assert.equal(options.family, 4);
        assert.ok(options.timeout > 0);
        const request = new EventEmitter();
        request.destroy = error => { queueMicrotask(() => request.emit('error', error)); };
        request.end = () => queueMicrotask(() => {
          if (scenario === 'deadline') return;
          const response = new EventEmitter();
          response.statusCode = 200;
          response.setEncoding = () => {};
          callback(response);
          if (scenario === 'interrupted') { response.emit('aborted'); return; }
          if (scenario === 'oversized') { response.emit('data', 'x'.repeat(8 * 1024 * 1024 + 1)); return; }
          response.emit('data', JSON.stringify({ choices: [{ finish_reason:'stop',message: { content: scenario === 'empty' ? '' : 'ok' } }] }));
          response.emit('end');
        });
        return request;
      };
      const run = generateNvidiaChat({ apiKey: 'test-only', messages: [{ role: 'user', content: 'test' }], timeoutMs: 30 });
      if (scenario === 'success') assert.equal((await run).content, 'ok');
      else await assert.rejects(run, new RegExp({ deadline: 'deadline exceeded', oversized: 'size limit', interrupted: 'interrupted', empty: 'no assistant content' }[scenario]));
    }
  } finally { https.request = original; }
});
test('native byte buffer preserves one-byte fragmented UTF8 without repeated string accumulation',async()=>{
  const original=https.request;
  const content='public é😀 '+ 'a'.repeat(10000);
  try{
    https.request=(url,options,callback)=>{
      const request=new EventEmitter();
      request.destroy=error=>queueMicrotask(()=>request.emit('error',error));
      request.end=()=>queueMicrotask(()=>{
        const response=new EventEmitter();response.statusCode=200;
        // Native data remain bytes; decoding occurs only after the complete body.
        response.setEncoding=()=>{throw Error('Unexpected per-chunk text decoder');};
        callback(response);
        const bytes=Buffer.from(JSON.stringify({choices:[{finish_reason:'stop',message:{content}}]}));
        for(const byte of bytes)response.emit('data',Uint8Array.of(byte));
        response.emit('end');
      });return request;
    };
    const result=await generateNvidiaChat({apiKey:'test-only',messages:[{role:'user',content:'fixed public fixture'}],timeoutMs:1000});
    assert.equal(result.content,content);
  }finally{https.request=original;}
});
test('oversized trailing bytes cannot race end and accept a valid response prefix',async()=>{
  const original=https.request;
  try{
    https.request=(url,options,callback)=>{
      const request=new EventEmitter();
      request.destroy=error=>queueMicrotask(()=>request.emit('error',error));
      request.end=()=>queueMicrotask(()=>{
        const response=new EventEmitter();response.statusCode=200;callback(response);
        response.emit('data',Buffer.from(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'prefix-only'}}]})));
        response.emit('data',Buffer.alloc(8*1024*1024,32));
        response.emit('end');
      });return request;
    };
    await assert.rejects(generateNvidiaChat({apiKey:'test-only',messages:[{role:'user',content:'public fixture'}],timeoutMs:1000}),/size limit/);
  }finally{https.request=original;}
});
test('deadline and arbitrary-reason abort settle even without a transport error event',async()=>{
  const original=https.request;
  try{
    for(const scenario of ['deadline','abort']){
      const controller=new AbortController();let destroyed=0;
      https.request=()=>{
        const request=new EventEmitter();
        request.destroy=error=>{assert.ok(error instanceof Error);destroyed++;};
        request.end=()=>{if(scenario==='abort')queueMicrotask(()=>controller.abort('public cancellation'));};
        return request;
      };
      await assert.rejects(generateNvidiaChat({apiKey:'test-only',messages:[{role:'user',content:'public fixture'}],timeoutMs:20,
        signal:controller.signal}),scenario==='deadline'?/deadline exceeded/:/cancelled/);
      assert.equal(destroyed,1);
    }
  }finally{https.request=original;}
});
