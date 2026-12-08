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
const deadline=setTimeout(()=>whole.abort(),150000);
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
  const rows=JSON.parse(await readFile(new URL('./cases.json',import.meta.url),'utf8'));
  let score=0;
  for(const row of rows){
    const startCase=performance.now(), bound=AbortSignal.timeout(45000);
    const turns=[{role:'user',content:row.rule},{role:'assistant',content:'I will use your current rules.'},
      {role:'user',content:'Approved inventory: '+row.note+' Which parcel qualifies? Reply with only its name, or CONFLICT if the current rules conflict.'}];
    let actual='', finish='not-dispatched', error=null;
    try {
      const context=await probeContext({messages:turns,maxTokens:48,template,headers,signal:bound});
      if(context.contextTokens!==4096||!context.fits)throw Error('CHLOQ_CONTEXT_CONTRACT_NOT_MET');
      const response=await fetch('http://127.0.0.1:'+port+'/v1/chat/completions',{method:'POST',redirect:'error',signal:AbortSignal.any([whole.signal,bound]),
        headers:{...headers,'content-type':'application/json'},
        body:JSON.stringify({model:'smollm3-3b',messages:turns,temperature:0,max_tokens:48,stream:false,chat_template_kwargs:template})});
      if(!response.ok)throw Error('CHLOQ_COMPLETION_HTTP_'+response.status);
      const packet=JSON.parse(await readBoundedText(response,2*1024*1024,{signal:bound}));
      finish=runtimeCompletion(packet).finishReason;
      actual=packet.choices?.[0]?.message?.content?.trim()??'';
      localResponseContent(packet);
    }catch(e){error=e.name+': '+e.message;}
    const exact=!error&&actual===row.answer;
    if(exact)score++;
    console.log(JSON.stringify({scope:'fixed-synthetic-standalone',case:row.id,expected:row.answer,actual,exact,finish,error,ms:Math.round(performance.now()-startCase)}));
    if(error?.startsWith('TimeoutError'))break;
  }
  console.log(JSON.stringify({scope:'fixed-synthetic-standalone-overall',score,planned:rows.length,productionQualification:false}));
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
