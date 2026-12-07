// Frozen synthetic external observations/transport. No native launches or real
// providers. Actual HTTP, planning, validation, gateway, queue and ledger run.
import './provider-mocks.mjs';
import fs from 'node:fs';
import http from 'node:http';
import {capacityLedger} from '../../backend/capacityLedger.js';
const timer=globalThis.setTimeout;
globalThis.setTimeout=(fn,ms,...args)=>timer(fn,ms===350&&new Error().stack.includes('/backend/hardwareVector.js')?0:ms,...args);
const audit=process.env.CHLOQ_KEYSTORE_DIR+'/budget-events.jsonl';
const record=(type,extra={})=>fs.appendFileSync(audit,JSON.stringify({type,at:performance.timeOrigin+performance.now(),...extra})+'\n');
for(const name of ['reserve','release']){
 const original=capacityLedger[name];capacityLedger[name]=function(...args){
  const result=original.apply(this,args);record('LEDGER_'+name.toUpperCase(),{reservedRamMb:this.reservedRamMb,accepted:result});return result;
 };
}
const create=http.createServer;
http.createServer=function(listener){return create.call(this,(req,res)=>{
 record('HTTP_ADMIT',{path:req.url});res.on('finish',()=>record('HTTP_RESPONSE',{path:req.url,status:res.statusCode,reservedRamMb:capacityLedger.reservedRamMb}));
 res.on('close',()=>{if(!res.writableEnded)record('HTTP_DISCONNECT',{path:req.url});});listener(req,res);
});};
const kill=process.kill;
process.kill=(pid,signal)=>{const value=kill(pid,signal);record('SYNTHETIC_NATIVE_EXIT',{signal});return value;};
const base=globalThis.fetch;
const arm=process.env.CHLOQ_BUDGET_ARM??'positive';
const delay=arm==='positive'?100:200;
const cloudHint=process.env.CHLOQ_BUDGET_FIXTURE_CLOUD==='1'?{hub_hint:'cloud'}:{};
async function work(phase,ms,signal){
 signal?.throwIfAborted();record('DISPATCH',{phase});
 try{await new Promise((resolve,reject)=>{
  const abort=()=>{clearTimeout(t);record('ABORT',{phase});reject(signal.reason);};
  const t=timer(()=>{signal?.removeEventListener('abort',abort);resolve();},ms);
  signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
 });}finally{record('SYNTHETIC_QUIESCENT',{phase});}
}
globalThis.fetch=async(url,options={})=>{
 const target=String(url),body=options.body?JSON.parse(options.body):{},text=JSON.stringify(body);
 if(target.endsWith('/v1/chat/completions')){
  const planner=text.includes('[SYSTEM STATE]')&&text.includes('[USER PROMPT]');
  const validator=text.includes('Validate this task decomposition:');
  const phase=planner?'planner':validator?'validator':text.includes('PUBLIC_HOLD')?'hold':text.includes('PUBLIC_BUDGET_TASK_2')?'fallback':'local';
  await work(phase,planner||validator?delay/2:phase==='hold'?450:arm==='queue'?100:delay,options.signal);
  const content=planner?JSON.stringify({tasks:[
   {id:1,description:'PUBLIC_BUDGET_TASK_1',complexity:20,reasoning_type:'extraction',needs_web:false,depends_on:[],...cloudHint},
   {id:2,description:'PUBLIC_BUDGET_TASK_2',complexity:20,reasoning_type:'extraction',needs_web:false,depends_on:[1],...cloudHint}
  ],decomposition_confidence:0.95}):validator?JSON.stringify({valid:true,confidence:0.95,issues:[]}):'PUBLIC_OUTPUT';
  return new Response(JSON.stringify({choices:[{message:{content},finish_reason:'stop'}]}));
 }
 if(target.includes('generativelanguage.googleapis.com')){
  const phase=text.includes('PUBLIC_BUDGET_TASK_2')?'final':'wave';
  await work(phase,delay,options.signal);
  if(arm==='fallback'&&phase==='final')return new Response(JSON.stringify({error:{message:'quota public fixture'}}),{status:429});
  return new Response(JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:[{text:'PUBLIC_OUTPUT'}]}}]}));
 }
 return base(url,options);
};
