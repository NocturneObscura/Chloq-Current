// Public synthetic HTTP fixture. Change only this temporary store's settings view.
import './direct-cloud-policy-mocks.mjs';
import fs from 'node:fs';
import path from 'node:path';
const read=fs.readFileSync;
const override=path.join(process.env.CHLOQ_KEYSTORE_DIR,'config-fixture.json');
fs.readFileSync=function(file,...args){
 if(String(file).endsWith('/backend/config.json')&&fs.existsSync(override))return read.call(this,override,'utf8');
 return read.call(this,file,...args);
};
const baseFetch=globalThis.fetch;
globalThis.fetch=async(url,options={})=>{
 const response=await baseFetch(url,options);
 if(String(url).endsWith('/v1/chat/completions')&&String(options.body??'').includes('PUBLIC_LOCAL_FAIL')){
  const system=JSON.parse(options.body).messages?.[0]?.content??'';
  if(!system.includes('task decomposition'))return new Response('{}',{status:503});
 }
 return response;
};
