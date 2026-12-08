import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {readFile, mkdtemp, rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {setTimeout as wait} from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const [bin, model] = process.argv.slice(2);
const status = await readFile('/proc/self/status','utf8');
for (const k of ['CapEff','CapBnd','CapAmb','CapPrm']) if(!new RegExp('^'+k+':\\s+0+$','m').test(status)) throw Error(k);
if (!/^NoNewPrivs:\s+1$/m.test(status)) throw Error('NoNewPrivs');
if ((await readFile('/proc/net/dev','utf8')).trim().split('\n').slice(2).map(l=>l.split(':')[0].trim()).join(',')!=='lo') throw Error('unexpected interfaces');
const fixtures = {A:'cases-a.json', B:'cases-b.json', smoke:'cases-smoke.json'};
if(!Object.hasOwn(fixtures,process.env.DIAG_CASES))throw Error('unknown case group');
const input = await readFile(new URL(fixtures[process.env.DIAG_CASES],import.meta.url));
const fixture = JSON.parse(input);
const fixtureSha256=createHash('sha256').update(input).digest('hex');
function matches(actual, expected) {
  if(expected && Object.hasOwn(expected,'answer')) return isDeepStrictEqual(actual,expected);
  if(!actual || !expected || Object.keys(actual).sort().join(',')!=='ids,status' ||
     !Array.isArray(actual.ids) || !actual.ids.every(id=>typeof id==='string')) return false;
  return isDeepStrictEqual({...actual,ids:[...actual.ids].sort()},{...expected,ids:[...expected.ids].sort()});
}
const home = await mkdtemp(join(tmpdir(),'chloq-diag-'));
const rows = [];
function log(x) {console.log(JSON.stringify(x));}
let child, ended, exit, port, pgid, timer, stopping=false, peakRssKiB=0;
const deadline=new AbortController();
function signalGroup(sig){if(!pgid)return;try{process.kill(-pgid,sig);}catch(e){if(e.code!=='ESRCH')throw e;}}
function stop(){stopping=true;deadline.abort();signalGroup('SIGTERM');}
async function rss(){try{const mem=await readFile('/proc/'+pgid+'/status','utf8');peakRssKiB=Math.max(peakRssKiB,Number(/^VmHWM:\s+(\d+)/m.exec(mem)?.[1]??0));}catch{}}
const absent = () => { try {process.kill(-pgid,0); return false;} catch(e){ if(e.code==='ESRCH') return true; throw e;} };
async function cleanup() {
  if (!pgid) return;
  signalGroup('SIGTERM');
  let info=await Promise.race([exit,wait(3000,null,{ref:false})]);
  if (!absent()) {signalGroup('SIGKILL'); info ??= await Promise.race([exit,wait(2000,null,{ref:false})]);}
  if (!info || !absent()) throw Error('owned group cleanup unverified');
  return info;
}
const api = (p,body,signal=AbortSignal.timeout(16000)) =>
  fetch('http://127.0.0.1:'+port+p,{redirect:'error',signal:AbortSignal.any([deadline.signal,signal]),...(body===undefined?{}:{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)})});
async function answer(messages) {
  const start=performance.now();
  const res=await api('/v1/chat/completions',{messages,temperature:0,seed:173,max_tokens:64,stream:false,cache_prompt:false,response_format:{type:'json_object'}});
  if(!res.ok) throw Error('HTTP '+res.status);
  const j=await res.json(), c=j.choices?.[0]; let value;
  try {value=JSON.parse(c.message.content);} catch {}
  await rss();
  return {value, format:value===undefined?'invalid-json':'json', ms: Math.round(performance.now()-start), finish: c?.finish_reason, promptTokens:j.usage?.prompt_tokens};
}
try {
  const socket=createServer().listen(0,'127.0.0.1'); await once(socket,'listening');
  port=socket.address().port;
  await new Promise((resolve,reject)=>socket.close(err=>err?reject(err):resolve()));
  const start=performance.now();
  child=spawn('/usr/bin/python3',[fileURLToPath(new URL('./exec_owned.py',import.meta.url)),String(process.pid),
    bin,'-m',model,'--offline','--host','127.0.0.1','--port',String(port),'-c','4096','-b','128','-ub','64','-ctk','q4_0','-ctv','q4_0','-fa','on','-ngl','0','-t','2','-tb','2','-np','1',
    '--threads-http','2','--no-warmup','--log-disable','--chat-template-kwargs','{"enable_thinking":false}'],
    {stdio:'ignore', detached:true, cwd:home, env:{PATH:'/usr/bin:/bin',HOME:home}});
  pgid=child.pid;
  exit=new Promise(resolve=>{child.once('exit',(code,signal)=>{ended=true;resolve({code,signal});}); child.once('error',e=>{ended=true; resolve({error:e.code});});});
  timer=setTimeout(stop,180000);
  for(const signal of ['SIGINT','SIGTERM']) process.once(signal,stop);
  let ready=false;
  while(!ended && !stopping && performance.now()-start<22000) {
    try { if ((await api('/health',undefined,AbortSignal.timeout(500))).ok){ready=true;break;} } catch {}
    await wait(150);
  }
  if(!ready) throw Error('native unavailable');
  const props=await (await api('/props')).json();
  const context=props.default_generation_settings?.n_ctx;
  if(context!==4096)throw Error('wrong context: '+context);
  log({scope:'isolated_standalone_native_diagnostic',thermalValidation:false,appAcceptance:false,startupMs:Math.round(performance.now()-start),context,fixtureSha256,intendedPairs:fixture.length,outputFormat:'json_object',cache:'q4_0'});
  const message = (c, revised) => [
    ...(c.prior?[{role:'user',content:c.prior},{role:'assistant',content:'Understood.'}]:[]),
    {role:'user',content:[c.current,c.prompt,...(revised?['Before answering, apply every stated bound literally, including equality, and apply explicit exclusions. Use current approved revisions only, retaining still-applicable earlier rules. If equally authoritative current instructions conflict, report the conflict rather than guessing. Output only the requested JSON.']:[])].filter(Boolean).join('\n\n')}
  ];
  const started=performance.now();
  const ctrl=new AbortController(), abortTimer=setTimeout(()=>ctrl.abort(),12000);
  let reader, generated='';
  try {
    const res=await api('/v1/chat/completions',{messages:[{role:'user',content:'Write a detailed 200-word story about walking through a quiet forest. Start with a complete sentence.'}],temperature:0,seed:173,max_tokens:256,ignore_eos:true,stream:true,cache_prompt:false},ctrl.signal);
    if(!res.ok||!res.body)throw Error('stream unavailable');
    reader=res.body.getReader(); const dec=new TextDecoder();
    while (!/"content":"[^"]+"/.test(generated)) {
      const next=await reader.read(); if(next.done)break;
      generated+=dec.decode(next.value,{stream:true});
      if(generated.includes('[DONE]'))throw Error('stream already finished');
      if(!/"content":"[^"]+"/.test(generated)) { if(generated.length>128000)throw Error('no content'); continue; }
      break;
    }
    if(!/"content":"[^"]+"/.test(generated))throw Error('no emitted tokens');
    async function state() {
      const r=await api('/slots',undefined,AbortSignal.timeout(500));
      if(!r.ok) return null;
      const slots=await r.json();
      return Array.isArray(slots)&&slots.length===1&&typeof slots[0].is_processing==='boolean'?slots[0].is_processing:null;
    }
    const firstTokenMs=Math.round(performance.now()-started);
    const active=await state().catch(()=>null);
    const at=performance.now(); ctrl.abort(); await reader.cancel().catch(()=>{});
    let idleMs=null;
    if(active===true) for(let i=0;i<20;i++){
      if(await state().catch(()=>null)===false){idleMs=Math.round(performance.now()-at);break;}
      await wait(100);
    }
    const after=await answer([{role:'user',content:'Respond only with this JSON object: {"ok":true}'}]);
    if(after.value?.ok!==true||after.finish!=='stop') throw Error('post-cancel inference failed');
    log({diagnosticCancellation:{generatedTokenSeen:true,clientAborted:true,followupSucceeded:true,followupMs:after.ms,firstTokenMs,observedActiveBeforeAbort:active,observedIdleAfterAbortMs:idleMs,nativeWorkerStopTimeNotMeasured:true}});
  }finally{clearTimeout(abortTimer); await reader?.cancel().catch(()=>{});}
  for (const [i,c] of fixture.entries()) {
    if(ended||stopping) break;
    const pair={id:c.id};
    const arms=i%2===0?['direct','checklist']:['checklist','direct'];
    for(const arm of arms) try {
      if(ended||stopping)throw Error('stopped');
      const result=await answer(message(c,arm==='checklist'));
      pair[arm]={...result,exact:result.finish==='stop'&&matches(result.value,c.expected)};
    } catch(e){pair[arm]={error:e.name};}
    rows.push(pair); log(pair);
  }
  log({intendedPairs:fixture.length,pairedCount:rows.length,sampledPeakRssKiB:peakRssKiB,directExact:rows.filter(r=>r.direct.exact).length,checklistExact:rows.filter(r=>r.checklist.exact).length});
} finally {clearTimeout(timer); try{log({ownedGroupExit:await cleanup(),remainingGroup:false});}finally{await rm(home,{recursive:true,force:true});}}
