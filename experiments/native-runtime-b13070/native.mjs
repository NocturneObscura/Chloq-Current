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
const deadline=setTimeout(()=>whole.abort(),65000);
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>whole.abort());
function group(signal){if(!child?.pid)return true;try{process.kill(-child.pid,signal);return false;}catch(e){if(e.code==='ESRCH')return true;throw e;}}
try {
  const socket=createServer().listen(0,'127.0.0.1');await once(socket,'listening');const port=socket.address().port;
  await new Promise((ok,fail)=>socket.close(e=>e?fail(e):ok()));
  const secret=randomBytes(32).toString('hex'),auth=join(home,'local-test-key');
  await writeFile(auth,secret+'\n',{mode:0o600,flag:'wx'});
  const start=performance.now();
  child=spawn('/usr/bin/python3',[fileURLToPath(new URL('./exec_owned.py',import.meta.url)),String(process.pid),
    bin,'serve','--model',model,'--host','127.0.0.1','--port',String(port),'--api-key-file',auth,'--cors-origins','localhost',
    '--no-webui','--threads','2','--threads-batch','2','--ctx-size','4096','--batch-size','128','--ubatch-size','64',
    '--parallel','1','--cache-type-k','f16','--cache-type-v','f16','--no-slots','--log-disable','--n-gpu-layers','0','--offline','--no-warmup'],
    {cwd:home,env:{PATH:'/usr/bin:/bin',HOME:home},stdio:'ignore',detached:true});
  exit=new Promise(ok=>{child.once('exit',(code,signal)=>{ended=true;ok({code,signal});});child.once('error',e=>{ended=true;ok({error:e.code});});});
  const api=(p,data,{authorize=true,ms=12000}={})=>fetch('http://127.0.0.1:'+port+p,{signal:AbortSignal.any([whole.signal,AbortSignal.timeout(ms)]),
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
  const rendered=await json('/apply-template',{messages});
  if(typeof rendered.prompt!=='string'||!rendered.prompt.includes(messages[0].content))throw Error('TEMPLATE_NOT_OBSERVED');
  const tokens=await json('/tokenize',{content:rendered.prompt});
  if(!Array.isArray(tokens.tokens)||!tokens.tokens.length)throw Error('TOKENIZATION_NOT_OBSERVED');
  const generation=performance.now();
  const reply=await json('/v1/chat/completions',{messages,temperature:0,seed:173,max_tokens:16,stream:false,chat_template_kwargs:{enable_thinking:false}});
  const out=reply.choices?.[0]?.message?.content;
  if(typeof out!=='string'||!out.trim())throw Error('GENERATION_NOT_OBSERVED');
  console.log(JSON.stringify({scope:'isolated-native-runtime-protocol-only',startupMs,unauthenticatedModelsStatus:denied.status,authenticatedInventory:true,
    templatePreservedSyntheticPrompt:true,tokenCount:tokens.tokens.length,generationMs:Math.round(performance.now()-generation),
    generatedText:true,exactOkay:out.trim()==='OK',finish:reply.choices[0].finish_reason,productionQualification:false}));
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
