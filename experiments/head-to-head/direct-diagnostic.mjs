import {createServer} from 'node:net';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';
import {readFileSync} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';
import {resolve} from 'node:path';

if(process.platform!=='linux'||process.argv.length!==4)throw Error('Usage: node direct-diagnostic.mjs /path/to/llama-server /path/to/model.gguf');
const [runtime,model]=process.argv.slice(2).map(p=>resolve(p));
const cases=JSON.parse(readFileSync(new URL('./cases.json',import.meta.url),'utf8'));
const socket=createServer().listen(0,'127.0.0.1');await once(socket,'listening');
const port=socket.address().port;await new Promise(resolve=>socket.close(resolve));
const started=performance.now();
const child=spawn('/bin/bash',['-c','ulimit -v 4600000; ulimit -t 155; ulimit -c 0; exec "$@"','bounded',
  runtime,'-m',model,'--offline','--host','127.0.0.1','--port',String(port),'-c','4096','-ngl','0','-t','2','-tb','2','-np','1',
  '--threads-http','2','--no-warmup','--log-disable','--chat-template-kwargs','{"enable_thinking":false}'],
  {stdio:'ignore',env:{PATH:'/usr/bin:/bin',HOME:'/tmp'}});
let ended=false;
const exit=new Promise(resolve=>{
  child.once('exit',(code,signal)=>{ended=true;resolve({code,signal});});
  child.once('error',error=>{ended=true;resolve({error:error.code});});
});
const request=(route,init={})=>fetch('http://127.0.0.1:'+port+route,{...init,redirect:'error'});
try{
  let ready=false;
  for(let i=0;!ended&&i<60;i++){
    try{if((await request('/health',{signal:AbortSignal.timeout(700)})).ok){ready=true;break;}}catch{}
    await wait(500);
  }
  if(!ready)throw Error('REFERENCE_RUNTIME_NOT_READY');
  const props=await (await request('/props',{signal:AbortSignal.timeout(4000)})).json();
  const actual=props.default_generation_settings?.n_ctx;
  if(actual!==4096)throw Error('REFERENCE_CONTEXT_MISMATCH '+actual);
  console.log(JSON.stringify({scope:'standalone_only_warm_diagnostic',context:actual,startupMs:Math.round(performance.now()-started)}));
  for(const c of cases){
    if(ended){console.log(JSON.stringify({id:c.id,status:'not_run'}));continue;}
    const messages=c.prior
      ?[{role:'user',content:c.prior},{role:'assistant',content:'Understood.'},
        {role:'user',content:'Approved project reference, current revision only:\n'+c.current+'\n\n'+c.prompt}]
      :[{role:'user',content:c.prompt}];
    const start=performance.now();
    try{
      const r=await request('/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({messages,temperature:0,seed:173,max_tokens:120,stream:false,cache_prompt:false}),
        signal:AbortSignal.timeout(15000)});
      if(!r.ok)throw Error('HTTP_'+r.status);
      const body=await r.json(),choice=body.choices?.[0],output=choice?.message?.content;
      let exact=false;
      try{exact=choice?.finish_reason==='stop'&&typeof output==='string'&&isDeepStrictEqual(JSON.parse(output),c.expected);}catch{}
      console.log(JSON.stringify({id:c.id,lane:c.lane,exact,output,finish:choice?.finish_reason,
        ms:Math.round(performance.now()-start),promptTokens:body.usage?.prompt_tokens}));
    }catch(e){console.log(JSON.stringify({id:c.id,lane:c.lane,status:e.name==='TimeoutError'?'timeout':'failed',ms:Math.round(performance.now()-start)}));}
  }
}finally{
  if(!ended)child.kill('SIGTERM');
  let result=await Promise.race([exit,wait(5000,null,{ref:false})]);
  if(!result){child.kill('SIGKILL');result=await Promise.race([exit,wait(2000,null,{ref:false})]);}
  console.log(JSON.stringify({ownedChildExit:result??'unverified'}));
}
