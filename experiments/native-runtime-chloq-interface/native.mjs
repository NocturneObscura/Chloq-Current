import {probeContext} from '../../backend/contextProbe.js';
import {readBoundedText} from '../../backend/boundedResponse.js';
import {localResponseContent,runtimeCompletion} from '../../backend/runtimeCompletion.js';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {readFile,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';
const [bin,model]=process.argv.slice(2);
const status=await readFile('/proc/self/status','utf8');
for(const key of ['CapEff','CapBnd','CapAmb','CapPrm'])if(!new RegExp('^'+key+':\\s+0+$','m').test(status))throw Error(key);
if(!/^NoNewPrivs:\s+1$/m.test(status))throw Error('NoNewPrivs');
const home=await mkdtemp(join(tmpdir(),'chloq-runtime-candidate-'));
let child,exit,ended=false;
const whole=new AbortController();
const deadline=setTimeout(()=>whole.abort(),100000);
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>whole.abort());
function group(signal){if(!child?.pid)return true;try{process.kill(-child.pid,signal);return false;}catch(e){if(e.code==='ESRCH')return true;throw e;}}
try {
  const socket=createServer().listen(8080,'127.0.0.1');await once(socket,'listening');const port=socket.address().port;
  await new Promise((ok,fail)=>socket.close(e=>e?fail(e):ok()));
  const secret=randomBytes(32).toString('hex'),auth=join(home,'local-test-key');
  await writeFile(auth,secret+'\n',{mode:0o600,flag:'wx'});
  const start=performance.now();
  child=spawn('/usr/bin/python3',[fileURLToPath(new URL('./exec_owned.py',import.meta.url)),String(process.pid),
    bin,'serve','--model',model,'--host','127.0.0.1','--port',String(port),'--api-key-file',auth,'--cors-origins','localhost',
    '--no-webui','--threads','6','--ctx-size','4096','--batch-size','2048','--ubatch-size','512',
    '--parallel','1','--cache-type-k','f16','--cache-type-v','f16','--no-slots','--log-disable','--n-gpu-layers','0'],
    {cwd:home,env:{PATH:'/usr/bin:/bin',HOME:home},stdio:'ignore',detached:true});
  exit=new Promise(ok=>{child.once('exit',(code,signal)=>{ended=true;ok({code,signal});});child.once('error',e=>{ended=true;ok({error:e.code});});});
  const api=(p,data,{authorize=true,ms=25000}={})=>fetch('http://127.0.0.1:'+port+p,{signal:AbortSignal.any([whole.signal,AbortSignal.timeout(ms)]),
    redirect:'error',headers:{...(authorize?{authorization:'Bearer '+secret}:{}),...(data?{'content-type':'application/json'}:{})},
    ...(data?{method:'POST',body:JSON.stringify(data)}:{})});
  let ready=false;
  while(!ended&&!whole.signal.aborted&&performance.now()-start<30000){try{if((await api('/health',undefined,{ms:600})).ok){ready=true;break;}}catch{}await sleep(150);}
  if(!ready){console.log(JSON.stringify({ready:false,workerExit:ended?await exit:null}));throw Error('NATIVE_READY_NOT_OBSERVED');}
  const startupMs=Math.round(performance.now()-start);
  const denied=await api('/v1/models',undefined,{authorize:false});
  if(![401,403].includes(denied.status))throw Error('UNAUTHENTICATED_MODELS_NOT_DENIED_'+denied.status);
  async function json(p,data){const r=await api(p,data);if(!r.ok)throw Error('PROTOCOL_'+p+'_'+r.status);return r.json();}
  const models=await json('/v1/models');if(!models.data?.length)throw Error('MODEL_NOT_ENUMERATED');
  const messages=[{role:'user',content:'Answer with only the word OK.'}];
  const template={enable_thinking:false}, headers={authorization:'Bearer '+secret};
  const options={maxTokens:16,template,headers,signal:whole.signal};
  const short=await probeContext({messages,...options});
  const long=await probeContext({messages:[{role:'user',content:' zebra'.repeat(4300)}],...options});
  if(short.contextTokens!==4096||long.contextTokens!==4096||!short.fits||long.fits)throw Error('CHLOQ_CONTEXT_CONTRACT_NOT_MET');
  console.log(JSON.stringify({scope:'unmodified-chloq-context-probe',fitsPromptTokens:short.promptTokens,overflowPromptTokens:long.promptTokens,contextTokens:short.contextTokens,overflowAccepted:long.fits}));
  const streamAbort = new AbortController();
  const streamStart=performance.now();
  const streamed=await fetch('http://127.0.0.1:'+port+'/v1/chat/completions',{method:'POST',redirect:'error',
    signal:AbortSignal.any([whole.signal,streamAbort.signal,AbortSignal.timeout(25000)]),
    headers:{authorization:'Bearer '+secret,'content-type':'application/json'},
    body:JSON.stringify({messages:[{role:'user',content:'List the integers from 1 to 1000, one per line, without stopping early.'}],
      temperature:0,seed:173,max_tokens:512,stream:true,chat_template_kwargs:{enable_thinking:false}})});
  if(!streamed.ok||!streamed.headers.get('content-type')?.includes('text/event-stream'))throw Error('STREAM_NOT_ESTABLISHED');
  const reader=streamed.body.getReader(), decoder=new TextDecoder();
  let buffer='', sawContent=false, sawDone=false;
  while(!sawContent&&!sawDone){
    const data=await reader.read();
    if(data.done)break;
    buffer+=decoder.decode(data.value,{stream:true});
    let end;
    while((end=buffer.indexOf('\n'))>=0){
      const line=buffer.slice(0,end).trim();buffer=buffer.slice(end+1);
      if(!line.startsWith('data: '))continue;
      const payload=line.slice(6);
      if(payload==='[DONE]'){sawDone=true;break;}
      const value=JSON.parse(payload);
      if(value.choices?.[0]?.finish_reason)sawDone=true;
      if(value.choices?.[0]?.delta?.content?.trim())sawContent=true;
    }
  }
  if(!sawContent||sawDone)throw Error('ABORT_DURING_STREAM_NOT_OBSERVED');
  const firstContentMs=Math.round(performance.now()-streamStart);
  streamAbort.abort();
  let abortObserved=false;
  try{while(!(await reader.read()).done){}}catch(e){if(e.name!=='AbortError')throw e;abortObserved=true;}
  if(!abortObserved)throw Error('CLIENT_ABORT_NOT_OBSERVED');
  console.log(JSON.stringify({scope:'standalone-native-stream',firstContentMs,abortObserved,notCompletedBeforeAbort:true}));
  const generation=performance.now();
  const response=await api('/v1/chat/completions',{model:'smollm3-3b',messages,temperature:0,max_tokens:16,stream:false,chat_template_kwargs:template});
  if(!response.ok)throw Error('CHLOQ_COMPLETION_HTTP_'+response.status);
  const packet=JSON.parse(await readBoundedText(response,2*1024*1024,{signal:whole.signal}));
  const out=localResponseContent(packet), completion=runtimeCompletion(packet);
  console.log(JSON.stringify({scope:'standalone-default-arguments-with-chloq-client-helpers',startupMs,unauthenticatedModelsStatus:denied.status,
    authenticatedInventory:true,generationMs:Math.round(performance.now()-generation),exactOkay:out.trim()==='OK',finish:completion.finishReason,
    productionQualification:false}));
  if(out.trim()!=='OK')throw Error('POST_ABORT_SMOKE_FAILED');
}finally{
  clearTimeout(deadline);
  if(child?.pid){
    group('SIGTERM');
    let result=await Promise.race([exit,sleep(2500,null,{ref:false})]);
    if(!group(0)){group('SIGKILL');result??=await Promise.race([exit,sleep(2000,null,{ref:false})]);}
    if(!result||!group(0))throw Error('OWNED_GROUP_CLEANUP_UNCONFIRMED');
    console.log(JSON.stringify({ownedGroupExit:result,remainingGroup:false}));
  }
  await rm(home,{recursive:true,force:true});
}
