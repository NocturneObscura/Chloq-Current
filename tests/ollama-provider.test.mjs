import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {generateOllamaText,ollamaResponseContent} from '../backend/ollamaProvider.js';

const options={endpoint:'http://127.0.0.1:1',model:'synthetic',prompt:'public fixture',timeoutMs:100};
test('Ollama final text requires explicit done and stop, never thought text',()=>{
  assert.equal(ollamaResponseContent({done:true,done_reason:'stop',response:'final',thinking:'hidden'}),'final');
  for(const data of [
    {done:false,done_reason:'stop',response:'partial'},
    {done:true,done_reason:'length',response:'partial'},
    {done:true,response:'partial'},
    {done:true,done_reason:'unload',response:'partial'},
    {done:true,done_reason:'stop',response:'partial',tool_calls:[{}]}
  ])assert.throws(()=>ollamaResponseContent(data),error=>error.code==='LOCAL_RESPONSE_INCOMPLETE');
  assert.throws(()=>ollamaResponseContent({done:true,done_reason:'stop',response:'',thinking:'not a final answer'}),/no final text/);
});
test('Ollama deadline interrupts stalled body and parent cancellation cleans up',async()=>{
  for(const parentAbort of [false,true]){
    const parent=new AbortController();let cancelled=false;
    const run=generateOllamaText({...options,timeoutMs:parentAbort?1000:30,signal:parent.signal,
      fetchImpl:async()=>new Response(new ReadableStream({start(s){s.enqueue(new TextEncoder().encode('{'));},cancel(){cancelled=true;}}))});
    // Keep the synthetic process alive while the production timer is unrefed.
    const keepAlive=setTimeout(()=>{},2000);
    if(parentAbort)setTimeout(()=>parent.abort(new Error('synthetic parent cancellation')),10);
    try{await assert.rejects(run,parentAbort?/synthetic parent cancellation/:/deadline exceeded/);assert.equal(cancelled,true);}
    finally{clearTimeout(keepAlive);}
  }
});
test('Ollama bounds options before request and accepts completed JSON',async()=>{
  for(const extra of [{numPredict:0},{numPredict:4097},{numPredict:1.5},{timeoutMs:180001},{timeoutMs:0}]){
    let called=false;
    await assert.rejects(generateOllamaText({...options,...extra,fetchImpl:async()=>{called=true;}}),/Invalid bounded Ollama/);
    assert.equal(called,false);
  }
  const parent=new AbortController();parent.abort(new Error('already cancelled'));
  await assert.rejects(generateOllamaText({...options,signal:parent.signal,fetchImpl:async()=>{throw Error('must not fetch');}}),/already cancelled/);
  const output=await generateOllamaText({...options,fetchImpl:async(url,request)=>{
    assert.equal(url,options.endpoint+'/api/generate');
    assert.equal(JSON.parse(request.body).stream,false);
    return new Response(JSON.stringify({done:true,done_reason:'stop',response:'final'}));
  }});
  assert.equal(output,'final');
});

test('real loopback Ollama transport rejects capped text and closes a stalled body',async()=>{
  let stalledClosed=false;
  const server=http.createServer((req,res)=>{
    let body='';req.on('data',chunk=>{body+=chunk;});
    req.on('end',()=>{
      const input=JSON.parse(body);res.writeHead(200,{'Content-Type':'application/json'});
      if(input.prompt==='stalled-public-fixture'){
        res.once('close',()=>{stalledClosed=true;});res.write('{');return;
      }
      res.end(JSON.stringify({done:true,done_reason:input.prompt==='capped-public-fixture'?'length':'stop',response:'fixture final'}));
    });
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const endpoint=`http://127.0.0.1:${server.address().port}`;
  try{
    assert.equal(await generateOllamaText({...options,endpoint,timeoutMs:1000}),'fixture final');
    await assert.rejects(generateOllamaText({...options,endpoint,prompt:'capped-public-fixture',timeoutMs:1000}),
      error=>error.code==='LOCAL_RESPONSE_INCOMPLETE');
    const started=performance.now();
    await assert.rejects(generateOllamaText({...options,endpoint,prompt:'stalled-public-fixture',timeoutMs:100}),/deadline exceeded/);
    assert.ok(performance.now()-started<1000);
    await new Promise(resolve=>setTimeout(resolve,30));assert.equal(stalledClosed,true);
  }finally{
    server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
  }
});
