// Public synthetic transport only. Native launches and unmatched network forbidden by base.
import './invocation-mocks.mjs';import fs from 'node:fs';
const base=globalThis.fetch;
globalThis.fetch=async(url,options={})=>{
 if(String(url).endsWith('/v1/chat/completions')){
  const body=JSON.parse(options.body),system=body.messages[0]?.content??'';
  const stage=system.includes('task decomposition engine')?'planner':system.includes('task decomposition validator')?'validator':'worker';
  fs.appendFileSync(process.env.CHLOQ_KEYSTORE_DIR+'/context-events.jsonl',JSON.stringify({stage,history:body.messages.slice(1,-1),last:body.messages.at(-1)})+'\n');
  if(stage!=='worker')return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify(stage==='planner'
   ?{tasks:[{id:1,description:'PUBLIC derived task',complexity:30,reasoning_type:'simple_qa',needs_web:false,depends_on:[]}],decomposition_confidence:0.95}
   :{valid:true,confidence:0.95,issues:[]})}}]}));
 }
 return base(url,options);
};
