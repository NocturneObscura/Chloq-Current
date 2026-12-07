// Public synthetic fixture only: base fixture forbids native launches and unmatched network.
import './provider-mocks.mjs';import fs from 'node:fs';
const base=globalThis.fetch;let nativeOverflow=false;
globalThis.fetch=async(url,options={})=>{
 const target=String(url);let body={};try{body=options.body?JSON.parse(options.body):{};}catch{}
 const gemini=target.includes('generativelanguage.googleapis.com'),nvidia=target.includes('integrate.api.nvidia.com');
 if(target.endsWith('/apply-template'))nativeOverflow=JSON.stringify(body).includes('PUBLIC_NATIVE_OVERFLOW');
 if(target.endsWith('/tokenize')&&nativeOverflow)return new Response(JSON.stringify({tokens:Array(10000).fill(1)}));
 if(gemini||nvidia||target.endsWith('/apply-template')||target.endsWith('/v1/chat/completions')){
  fs.appendFileSync(process.env.CHLOQ_KEYSTORE_DIR+'/worker-inputs.jsonl',JSON.stringify({provider:gemini?'gemini':nvidia?'nvidia':'local',stage:target.endsWith('/apply-template')?'template':'generation',messages:body.messages,contents:body.contents})+'\n');
 }
 if(gemini&&JSON.stringify(body).includes('GEMINI_OUTAGE'))return new Response(JSON.stringify({error:{message:'synthetic quota'}}),{status:429});
 if(nvidia)return JSON.stringify(body).includes('PROVIDER_OUTAGE')?new Response('{}',{status:429}):new Response(JSON.stringify({model:'synthetic-nvidia',choices:[{message:{content:'PUBLIC_NVIDIA_OK'},finish_reason:'stop'}]}));
 return base(url,options);
};
// NVIDIA uses native HTTPS, so intercept that transport explicitly as well.
import https from 'node:https';import {EventEmitter} from 'node:events';
https.request=(url,options,callback)=>{
 if(String(url)!=='https://integrate.api.nvidia.com/v1/chat/completions')throw Error('Unmocked native HTTPS forbidden');
 const req=new EventEmitter();req.destroy=()=>{};
 req.end=text=>queueMicrotask(()=>{
  const body=JSON.parse(text),res=new EventEmitter();
  fs.appendFileSync(process.env.CHLOQ_KEYSTORE_DIR+'/worker-inputs.jsonl',JSON.stringify({provider:'nvidia',stage:'generation',messages:body.messages})+'\n');
  res.statusCode=text.includes('PROVIDER_OUTAGE')?429:200;callback(res);
  res.emit('data',Buffer.from(JSON.stringify(res.statusCode===429?{error:{message:'synthetic quota'}}:{model:'synthetic-nvidia',choices:[{message:{content:'PUBLIC_NVIDIA_OK'},finish_reason:'stop'}]})));res.emit('end');
 });return req;
};
