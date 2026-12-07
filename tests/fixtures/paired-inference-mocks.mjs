// Only external observations/transport are synthetic; actual gateway owns native admission.
import './invocation-mocks.mjs';import fs from 'node:fs';
import childProcess from 'node:child_process';import {syncBuiltinESMExports} from 'node:module';
let hold=false;const execute=childProcess.execFile;
childProcess.execFile=(file,args,options,callback)=>{
 if(hold&&file==='/usr/bin/python3'&&args.some(arg=>String(arg).endsWith('/stop_owned_runtime.py'))){queueMicrotask(()=>callback(Error('Synthetic unconfirmed stop'),'{\"confirmed\":false}','RUNTIME_TERMINATION_UNCONFIRMED'));return;}
 return execute(file,args,options,callback);
};syncBuiltinESMExports();
const base=globalThis.fetch;
globalThis.fetch=async(url,options={})=>{
 if(String(url).endsWith('/v1/chat/completions')){
  const body=JSON.parse(options.body),system=body.messages[0]?.content??'';
  const stage=system.includes('task decomposition engine')?'planner':system.includes('task decomposition validator')?'validator':'worker';
  fs.appendFileSync(process.env.CHLOQ_KEYSTORE_DIR+'/paired-calls.jsonl',JSON.stringify({stage,messages:body.messages,maxTokens:body.max_tokens})+'\n');
  if(stage===process.env.CHLOQ_PAIR_HOLD_STAGE){hold=true;throw Error('Synthetic planner transport failure');}
  if(stage!=='worker')return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify(stage==='planner'
   ?{tasks:[{id:1,description:'PUBLIC paired gateway task',complexity:20,reasoning_type:'simple_qa',needs_web:false,depends_on:[]}],decomposition_confidence:0.95}
   :{valid:true,confidence:0.95,issues:[]})}}]}));
 }
 return base(url,options);
};
