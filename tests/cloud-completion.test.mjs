import test from 'node:test';
import assert from 'node:assert/strict';
import {cloudTextCompletion} from '../backend/cloudCompletion.js';
import {generateNvidiaChat} from '../backend/nvidiaProvider.js';
import {requestGeminiJson} from '../backend/geminiProvider.js';
import {withPrivateBoundary} from '../backend/privacyBoundary.js';
import http from 'node:http';
test('Gemini final text excludes thought parts and requires natural completion',()=>{
  const response=reason=>({candidates:[{finishReason:reason,content:{parts:[{thought:true,text:'HIDDEN_SYNTHETIC'},{text:'final'}]}}]});
  assert.deepEqual(cloudTextCompletion(response('STOP'),'gemini'),{content:'final',completion:{finishReason:'STOP',outputCapped:false,verificationVerdict:'unverified'}});
  for(const reason of ['MAX_TOKENS','SAFETY','RECITATION',undefined,'PRIVATE_REASON_SENTINEL'])
    assert.throws(()=>cloudTextCompletion(response(reason),'gemini'),error=>error.code==='CLOUD_RESPONSE_INCOMPLETE'&&!error.message.includes('PRIVATE_REASON_SENTINEL'));
  assert.throws(()=>cloudTextCompletion({candidates:[{finishReason:'STOP',content:{parts:[{thought:true,text:'only thought'}]}}]},'gemini'),/no final text/);
  assert.throws(()=>cloudTextCompletion({candidates:[{finishReason:'STOP',content:{parts:[{text:'partial'},{functionCall:{name:'unexecuted'}}]}}]},'gemini'),/tool_call/);
});
test('NVIDIA transport cannot return capped or unknown text as completed',async()=>{
  for(const reason of ['stop','length',undefined,'tool_calls']){
    const run=generateNvidiaChat({apiKey:'synthetic-test-only',messages:[{role:'user',content:'synthetic'}],
      fetchImpl:async()=>new Response(JSON.stringify({choices:[{finish_reason:reason,message:{content:'public fixture'}}]}))});
    if(reason==='stop'){const result=await run;assert.equal(result.content,'public fixture');assert.equal(result.completion.verificationVerdict,'unverified');}
    else await assert.rejects(run,error=>error.code==='CLOUD_RESPONSE_INCOMPLETE');
  }
});
test('cloud output budgets stay bounded before any request',async()=>{
  for(const maxTokens of [0,4097,Infinity,1.5]){
    let called=false;
    await assert.rejects(generateNvidiaChat({apiKey:'synthetic',messages:[{role:'user',content:'synthetic'}],maxTokens,
      fetchImpl:async()=>{called=true;throw Error('must not request');}}),/bounded NVIDIA output budget/);
    assert.equal(called,false);
  }
});

test('NVIDIA own deadline bounds stalled success and error bodies without a parent signal',async()=>{
  for(const status of [200,429]){
    let cancelled=false;const keepAlive=setTimeout(()=>{},2000);
    try{
      await assert.rejects(generateNvidiaChat({apiKey:'synthetic',messages:[{role:'user',content:'public'}],timeoutMs:30,
        fetchImpl:async()=>new Response(new ReadableStream({start(s){s.enqueue(new TextEncoder().encode('{'));},cancel(){cancelled=true;}}),{status})}),
        error=>error.name==='TimeoutError');
      assert.equal(cancelled,true);
    }finally{clearTimeout(keepAlive);}
  }
  for(const timeoutMs of [0,-1,Infinity,180001,1.5]){
    let called=false;
    await assert.rejects(generateNvidiaChat({apiKey:'synthetic',messages:[{role:'user',content:'public'}],timeoutMs,
      fetchImpl:async()=>{called=true;}}),/Invalid bounded NVIDIA deadline/);
    assert.equal(called,false);
  }
});

test('Gemini deadline bounds success and error bodies and preserves parent cancellation',async()=>{
  for(const status of [200,429]){
    let cancelled=false;const keepAlive=setTimeout(()=>{},2000);
    try{
      await assert.rejects(requestGeminiJson({model:'synthetic',apiKey:'synthetic',contents:[],timeoutMs:30,
        fetchImpl:async()=>new Response(new ReadableStream({start(s){s.enqueue(new TextEncoder().encode('{'));},cancel(){cancelled=true;}}),{status})}),
        error=>error.name==='TimeoutError');
      assert.equal(cancelled,true);
    }finally{clearTimeout(keepAlive);}
  }
  const controller=new AbortController();let calls=0;
  controller.abort(new Error('synthetic parent cancelled'));
  await assert.rejects(requestGeminiJson({model:'synthetic',apiKey:'synthetic',contents:[],signal:controller.signal,
    fetchImpl:async()=>{calls++;}}),/synthetic parent cancelled/);
  for(const timeoutMs of [0,-1,Infinity,180001,1.5])
    await assert.rejects(requestGeminiJson({timeoutMs,fetchImpl:async()=>{calls++;}}),/Invalid bounded Gemini deadline/);
  assert.equal(calls,0);
  let options;
  const result=await requestGeminiJson({model:'synthetic',apiKey:'synthetic',contents:[],
    fetchImpl:async(url,args)=>{options=args;return new Response('{"candidates":[]}',{status:200});}});
  assert.equal(result.ok,true);assert.deepEqual(result.data,{candidates:[]});
  assert.equal(JSON.parse(options.body).generationConfig.maxOutputTokens,4096);
  assert.equal(options.redirect,'error');
  await withPrivateBoundary(async()=>{
    await assert.rejects(requestGeminiJson({model:'synthetic',apiKey:'synthetic',contents:[],
      fetchImpl:async()=>{calls++;}}),/disabled in private mode/);
  });
  assert.equal(calls,0);
});
test('injected NVIDIA transport refuses redirects carrying credentials',async()=>{
  let options;
  await generateNvidiaChat({apiKey:'synthetic',messages:[{role:'user',content:'public'}],
    fetchImpl:async(url,args)=>{options=args;return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'final'}}]}));}});
  assert.equal(options.redirect,'error');
});
test('loopback provider redirect fixture never reaches its destination',async()=>{
  let sourceRequests=0,destinationRequests=0;
  const server=http.createServer((req,res)=>{
    req.resume();
    if(req.url==='/redirect'){sourceRequests++;res.writeHead(302,{Location:'/destination'});res.end();}
    else {destinationRequests++;res.writeHead(200);res.end('{}');}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const fetchImpl=(url,args)=>fetch(`http://127.0.0.1:${server.address().port}/redirect`,args);
  try{
    await assert.rejects(requestGeminiJson({model:'synthetic',apiKey:'synthetic',contents:[],fetchImpl}),TypeError);
    await assert.rejects(generateNvidiaChat({apiKey:'synthetic',messages:[{role:'user',content:'public'}],fetchImpl}),TypeError);
    assert.equal(sourceRequests,2);assert.equal(destinationRequests,0);
  }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
