// Synthetic HTTP flow only. Base fixture forbids real native subprocesses.
import './provider-mocks.mjs';
import fs from 'node:fs';
import https from 'node:https';
import {syncBuiltinESMExports} from 'node:module';
const dir=process.env.CHLOQ_KEYSTORE_DIR,read=fs.readFileSync,baseFetch=globalThis.fetch;
let bootSeconds=100;
const audit=entry=>fs.appendFileSync(dir+'/rotation-audit.jsonl',JSON.stringify(entry)+'\n');
fs.readFileSync=function(file,...args){
  if(String(file)==='/proc/uptime')return `${bootSeconds}.00 0.00`;
  return read.call(this,file,...args);
};
for(const name of ['existsSync','lstatSync']){
 const original=fs[name];fs[name]=function(file,...args){
  if([dir+'/keys.enc',dir+'/master.key'].includes(String(file)))audit({type:'CREDENTIAL'});
  return original.call(this,file,...args);
 };
}
// NVIDIA normally uses native HTTPS, which fetch mocks do not intercept.
https.request=()=>{audit({type:'NVIDIA_ATTEMPT'});throw Error('Synthetic native HTTPS disabled');};
syncBuiltinESMExports();
globalThis.fetch=async(url,options={})=>{
 if(String(url).includes('generativelanguage.googleapis.com')){
  options.signal?.throwIfAborted();
  const key=options.headers['x-goog-api-key'],body=JSON.parse(options.body);
  const tag=key==='fixture-key-first'?'first':key==='fixture-key-second'?'second':key==='fixture-key-env'?'env':key==='fixture-key-client'?'client':'unexpected';
  const text=JSON.stringify(body);
  audit({type:'GEMINI_ATTEMPT',tag,contents:body.contents});
  if(text.includes('EXPIRE_ROTATION'))bootSeconds+=181;
  if(tag==='first'&&text.includes('CANCEL_ROTATION'))return new Promise((resolve,reject)=>{
   const cancel=()=>{audit({type:'PROVIDER_ABORTED'});reject(options.signal.reason);};
   if(options.signal.aborted)cancel();else options.signal.addEventListener('abort',cancel,{once:true});
  });
  if(text.includes('ALL_KEYS_FAIL')||['first','client'].includes(tag)&&!text.includes('EMPTY_ROTATION')&&!text.includes('CAPPED_ROTATION'))
   return new Response(JSON.stringify({error:{message:'Synthetic rate limit; should not be logged'}}),{status:429});
  if(text.includes('ALL_EMPTY_ROTATION')||tag==='first'&&text.includes('EMPTY_ROTATION'))return new Response(JSON.stringify({candidates:[]}));
  const finishReason=tag==='first'&&text.includes('CAPPED_ROTATION')?'MAX_TOKENS':'STOP';
  return new Response(JSON.stringify({modelVersion:'fixture-gemini',candidates:[{finishReason,content:{parts:[{text:'PUBLIC_CLOUD_'+tag}]}}]}));
 }
 return baseFetch(url,options);
};
