// Public synthetic transport-only fixture; no native inference or paid calls.
import './provider-mocks.mjs';
import fs from 'node:fs';
const base=globalThis.fetch;
globalThis.fetch=async(url,options={})=>{
 if(String(url).endsWith('/v1/chat/completions')){
  options.signal?.throwIfAborted();const body=JSON.parse(options.body),system=body.messages[0]?.content??'';
  const stage=system.includes('task decomposition engine')?'planner':system.includes('task decomposition validator')?'validator':null;
  if(!stage)throw Error('Unplanned generation forbidden in context fixture');
  fs.appendFileSync(process.env.CHLOQ_KEYSTORE_DIR+'/context-inputs.jsonl',JSON.stringify({stage,
   history:body.messages.slice(1,-1),final:body.messages.at(-1),at:performance.now(),
   model:body.model,temperature:body.temperature,maxTokens:body.max_tokens})+'\n');
  const content=JSON.stringify(stage==='planner'?{tasks:[{id:1,description:'PUBLIC fixed transport task',complexity:20,
   reasoning_type:'simple_qa',needs_web:false,depends_on:[]}],decomposition_confidence:0.95}:{valid:true,confidence:0.95,issues:[]});
  return new Response(JSON.stringify({choices:[{message:{content},finish_reason:'stop'}]}));
 }
 return base(url,options);
};
