// Public synthetic transport. Real HTTP/planning/gateway/cancellation; no native launches/live providers.
import './invocation-mocks.mjs';import fs from'node:fs';import http from'node:http';import{capacityLedger}from'../../backend/capacityLedger.js';
const dir=process.env.CHLOQ_KEYSTORE_DIR,record=(type,extra={})=>fs.appendFileSync(dir+'/stop-events.jsonl',JSON.stringify({type,...extra})+'\n');
const create=http.createServer;http.createServer=function(listener){return create.call(this,(req,res)=>{
 res.on('finish',()=>record('HTTP_FINISH',{path:req.url,status:res.statusCode,fixtureReservedRamMb:capacityLedger.reservedRamMb}));
 res.on('close',()=>{if(!res.writableEnded)record('HTTP_DISCONNECT',{path:req.url});});listener(req,res);
});};
function hold(signal,phase){signal?.throwIfAborted();record('HOLD',{phase});return new Promise((resolve,reject)=>{
 const abort=()=>{record('ABORT',{phase});reject(signal.reason??new Error('fixture cancelled'));};signal?.addEventListener('abort',abort,{once:true});
});}
const base=globalThis.fetch;
globalThis.fetch=async(url,options={})=>{
 const target=String(url);
 if(target==='https://html.duckduckgo.com/html/')return new Response('<div class="result"><a class="result__a" href="https://example.org/public-stop-source">Public stop brief</a><div class="result__snippet">PUBLIC_STOP_SOURCE value is seven.</div></div>');
 if(target.endsWith('/v1/chat/completions')){
  const body=JSON.parse(options.body),system=body.messages[0]?.content??'',text=body.messages.at(-1)?.content??'';
  const stage=system.includes('task decomposition engine')?'planner':system.includes('task decomposition validator')?'validator':'worker';record('DISPATCH',{stage});
  if(stage==='planner'){
   if(text.includes('PUBLIC_STOP_HOLD_PLAN'))return hold(options.signal,'planner');
   const gap=text.includes('PUBLIC_STOP_GAP'),source=text.includes('PUBLIC_STOP_A'),description=text.includes('PUBLIC_STOP_HOLD_WORKER')?'PUBLIC_STOP_HOLD_WORKER':gap?'PUBLIC_STOP_GAP_FIRST':source?'PUBLIC_STOP_A':'PUBLIC_STOP_COMPLETE';
   const tasks=[{id:1,description,complexity:20,reasoning_type:source||gap?'research_lookup':'extraction',needs_web:source||gap,depends_on:[]}];
   if(gap)tasks.push({id:2,description:'PUBLIC_STOP_GAP_SECOND',complexity:20,reasoning_type:'formatting',needs_web:false,depends_on:[1]});
   return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify({tasks,decomposition_confidence:0.95})}}]}));
  }
  if(stage==='validator')return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify({valid:true,confidence:0.95,issues:[]})}}]}));
  if(text.includes('PUBLIC_STOP_HOLD_WORKER'))return hold(options.signal,'worker');
  const output=text.includes('PUBLIC_STOP_A')?'PUBLIC_ANSWER_A':text.includes('PUBLIC_STOP_GAP_FIRST')?'PUBLIC_GAP_FIRST':text.includes('PUBLIC_STOP_GAP_SECOND')?'PUBLIC_GAP_SECOND':'PUBLIC_COMPLETE_ANSWER';
  return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:output}}]}));
 }
 return base(url,options);
};
