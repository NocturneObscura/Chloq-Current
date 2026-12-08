import {createServer} from 'node:net';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';

if(process.platform!=='linux'||process.argv.length!==6)throw Error('Usage: node native-50k-probe.mjs /path/to/llama-server /path/to/pinned-smollm3.gguf 4096|52224 512|2048');
const availableKiB=Number(/^MemAvailable:\s+(\d+) kB/m.exec(readFileSync('/proc/meminfo','utf8'))?.[1]);
if(!Number.isFinite(availableKiB)||availableKiB<6_200_000)throw Error('Not enough host RAM for the isolated diagnostic');
const [runtime,model]=process.argv.slice(2,4).map(p=>resolve(p));
const cacheType='q4_0';
const contextSize=Number(process.argv[4]),filler=Number(process.argv[5]);
if(![4096,52224].includes(contextSize)||![512,2048].includes(filler))throw Error('Unsupported probe size');
const probe=createServer().listen(0,'127.0.0.1');await once(probe,'listening');
const port=probe.address().port;await new Promise(resolve=>probe.close(resolve));
const started=performance.now(),budget=45000;
const child=spawn('/bin/bash',['-c','ulimit -v 4900000; ulimit -t 75; ulimit -c 0; exec "$@"',
  'bounded',runtime,'-m',model,'--offline','--host','127.0.0.1','--port',String(port),'-c',String(contextSize),
  '-b','128','-ub','64','-ctk',cacheType,'-ctv',cacheType,'-fa','on','-ngl','0','-t','2','-tb','2','-np','1',
  '--threads-http','2','--no-warmup','--chat-template-kwargs','{"enable_thinking":false}'],
  {stdio:['ignore','ignore','pipe'],env:{PATH:'/usr/bin:/bin',HOME:'/tmp'}});
let diagnostic="";child.stderr.setEncoding("utf8").on("data",s=>{diagnostic=(diagnostic+s).slice(-16000);});
let ended=false;const exit=new Promise(resolve=>{
  child.once('exit',(code,signal)=>{ended=true;resolve({code,signal});});
  child.once('error',error=>{ended=true;resolve({error:error.code});});
});
let peakRssKiB=0;
const rss=setInterval(()=>{
  try{
    peakRssKiB=Math.max(peakRssKiB,Number(/^VmRSS:\s+(\d+)/m.exec(readFileSync('/proc/'+child.pid+'/status','utf8'))?.[1]??0));
    const now=Number(/^MemAvailable:\s+(\d+) kB/m.exec(readFileSync('/proc/meminfo','utf8'))?.[1]);
    if(!Number.isFinite(now)||now<1_000_000)child.kill('SIGTERM');
  }catch{}
},250);rss.unref();
const remaining=()=>Math.max(1,Math.floor(budget-(performance.now()-started)));
const base='http://127.0.0.1:'+port;
const call=(url,body,max=remaining())=>fetch(base+url,{redirect:'error',signal:AbortSignal.timeout(Math.min(max,remaining())),
  ...(body!==undefined?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
const report=(status,data={})=>console.log(JSON.stringify({status,cacheType,contextSize,filler,elapsedMs:Math.round(performance.now()-started),...data}));
const messages=[{role:'user',content:'The vault code for this synthetic test is BLUEFIN.\n'+
  ' River'.repeat(filler)+'\nWhat is the vault code? Reply with the exact word only.'}];
try{
  let ready=false;
  for(let i=0;!ended&&i<35&&remaining()>1000;i++){
    try{if((await call('/health',undefined,500)).ok){ready=true;break;}}catch{}
    await wait(500);
  }
  if(!ready){
    const allocation=/failed to allocate CPU buffer of size (\d+)/.exec(diagnostic);
    if(allocation)report('kv_allocation_refused',{bytes:Number(allocation[1])});
    throw Error('RUNTIME_NOT_READY');
  }
  const props=await (await call('/props')).json(),context=props.default_generation_settings?.n_ctx;
  if(context!==contextSize)throw Error('CONTEXT_MISMATCH '+context);
  report('runtime_ready',{actualContext:context});
  const template=await call('/apply-template',{messages,chat_template_kwargs:{enable_thinking:false}});
  if(!template.ok)throw Error('TEMPLATE_HTTP_'+template.status);
  const {prompt}=await template.json();
  if(typeof prompt!=='string')throw Error('TEMPLATE_OUTPUT_INVALID');
  const tok=await call('/tokenize',{content:prompt,add_special:false,parse_special:true});
  if(!tok.ok)throw Error('TOKENIZATION_HTTP_'+tok.status);
  const {tokens}=await tok.json();
  const count=Array.isArray(tokens)?tokens.length:0;
  if(count<filler||count+16>context)throw Error('TOKEN_COUNT_OUTSIDE_TARGET '+count);
  report('tokenized',{inputTokens:count,maxOutputTokens:16});
  const output=await call('/v1/chat/completions',{messages,max_tokens:16,temperature:0,stream:false,
    cache_prompt:false,chat_template_kwargs:{enable_thinking:false}});
  if(!output.ok)throw Error('INFERENCE_HTTP_'+output.status);
  const result=await output.json();
  report('completed',{inputTokens:result.usage?.prompt_tokens,
    promptMs:result.timings?.prompt_ms,promptPerSecond:result.timings?.prompt_per_second,
    exact:result.choices?.[0]?.message?.content?.trim()==='BLUEFIN',finishReason:result.choices?.[0]?.finish_reason});
}catch(e){
  report(e.name==='TimeoutError'?'deadline':'refused_or_failed',{reason:e.name==='TimeoutError'?'45-second wall budget':String(e.message).slice(0,120)});
}finally{
  clearInterval(rss);
  if(!ended)child.kill('SIGTERM');
  let receipt=await Promise.race([exit,wait(5000,null,{ref:false})]);
  if(!receipt){child.kill('SIGKILL');receipt=await Promise.race([exit,wait(2000,null,{ref:false})]);}
  console.log(JSON.stringify({cacheType,contextSize,filler,ownedChildExit:receipt??'unverified',sampledPeakRssKiB:peakRssKiB,scope:'standalone_synthetic_diagnostic'}));
}
