// Public synthetic fixtures only. Existing base forbids real native/unmatched transports.
import './invocation-mocks.mjs';
import fs from 'node:fs';
const base=globalThis.fetch,dir=process.env.CHLOQ_KEYSTORE_DIR;
const event=row=>fs.appendFileSync(dir+'/image-events.jsonl',JSON.stringify(row)+'\n');
globalThis.fetch=async(url,options={})=>{
 const target=String(url);
 if(target==='https://html.duckduckgo.com/html/'){event({stage:'search'});return new Response('<div class="result"><a class="result__a" href="https://example.org/public-image-policy">Public image brief</a><div class="result__snippet">PUBLIC_IMAGE_WEB_EVIDENCE value is seven.</div></div>');}
 if(target.endsWith('/v1/chat/completions')){
  const body=JSON.parse(options.body),system=body.messages?.[0]?.content??'';
  const stage=system.includes('task decomposition engine')?'planner':system.includes('task decomposition validator')?'validator':'worker';event({stage});
  if(stage!=='worker'){
   const tasks=[{id:1,description:'PUBLIC image description request',complexity:30,reasoning_type:'simple_qa',needs_web:false,depends_on:[]}];
   if(JSON.stringify(body).includes('PUBLIC_MULTICLOUD'))
    tasks.push({id:2,description:'PUBLIC second text task',complexity:30,reasoning_type:'simple_qa',needs_web:false,depends_on:[],hub_hint:'cloud'});
   const content=stage==='planner'?{tasks,decomposition_confidence:0.95}:{valid:true,confidence:0.95,issues:[]};
   return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify(content)}}]}));
  }
 }
 if(target.includes('generativelanguage.googleapis.com')){
  options.signal?.throwIfAborted();const body=JSON.parse(options.body);event({stage:'gemini',contents:body.contents});
  return new Response(JSON.stringify({modelVersion:'fixture-image-gemini',candidates:[{finishReason:'STOP',content:{parts:[{text:'PUBLIC_IMAGE_ANSWER'}]}}]}));
 }
 return base(url,options);
};
