// Public synthetic HTTP policy fixture; native processes/unmatched transport forbidden.
import './invocation-mocks.mjs';
import fs from 'node:fs';import https from 'node:https';import {syncBuiltinESMExports} from 'node:module';
const base=globalThis.fetch;
const event=row=>fs.appendFileSync(process.env.CHLOQ_KEYSTORE_DIR+'/direct-cloud-events.jsonl',JSON.stringify(row)+'\n');
https.request=()=>{event({stage:'forbidden-native-https'});throw Error('Unmatched HTTPS forbidden in direct-cloud fixture');};syncBuiltinESMExports();
globalThis.fetch=async(url,options={})=>{
 const target=String(url);
 if(target.endsWith('/v1/chat/completions')){
  const body=JSON.parse(options.body),system=body.messages?.[0]?.content??'';
  const stage=system.includes('task decomposition engine')?'planner':system.includes('task decomposition validator')?'validator':'local-worker';
  event({stage,messages:body.messages});options.signal?.throwIfAborted();
  if(stage==='planner'&&body.messages.at(-1).content.includes('PUBLIC_SEARCH_PLANNER_FAILURE'))
   return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'not a plan'}}]}));
  if(stage!=='local-worker'){
   const tasks=[{id:1,description:'PUBLIC derived standard task',complexity:30,reasoning_type:'simple_qa',needs_web:false,depends_on:[]}];
   if(body.messages.at(-1).content.includes('PUBLIC_MULTIPART_COMPOSITION'))
    tasks.push({id:2,description:'PUBLIC derived calculation without units',complexity:85,reasoning_type:'complex_math',needs_web:false,depends_on:[1,1]});
   if(body.messages.at(-1).content.includes('PUBLIC_WITH_RETRIEVAL'))
    tasks[0]={...tasks[0],description:'Find the requested public source',reasoning_type:'research_lookup',needs_web:true};
   const content=stage==='planner'?{tasks,decomposition_confidence:0.95}:{valid:true,confidence:0.95,issues:[]};
   return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify(content)}}]}));
  }
 }
 if(target==='https://html.duckduckgo.com/html/'){event({stage:'search'});return new Response('<div class="result"><a class="result__a" href="https://example.org/direct-cloud">Public cloud brief</a><div class="result__snippet">PUBLIC_DIRECT_CLOUD_EVIDENCE seven.</div></div>');}
 if(target.includes('generativelanguage.googleapis.com')){
  const body=JSON.parse(options.body);event({stage:'gemini',contents:body.contents});options.signal?.throwIfAborted();
  if(JSON.stringify(body).includes('PUBLIC_CLOUD_HOLD'))return new Promise((resolve,reject)=>{
   const abort=()=>{event({stage:'gemini-aborted'});reject(options.signal.reason);};if(options.signal.aborted)abort();else options.signal.addEventListener('abort',abort,{once:true});
  });
  if(JSON.stringify(body).includes('PUBLIC_CLOUD_OUTAGE'))return new Response(JSON.stringify({error:{message:'public synthetic quota'}}),{status:429});
  if(body.contents.at(-1).parts[0].text.includes('PUBLIC derived calculation without units'))
   return new Response(JSON.stringify({modelVersion:'fixture-direct-cloud',candidates:[{finishReason:'STOP',content:{parts:[{text:'391 🌱\n\nPUBLIC_CALCULATION'}]}}]}));
  return new Response(JSON.stringify({modelVersion:'fixture-direct-cloud',candidates:[{finishReason:'STOP',content:{parts:[{text:'PUBLIC_DIRECT_CLOUD_ANSWER'}]}}]}));
 }
 return base(url,options);
};
