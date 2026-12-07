// Synthetic environment only. Base fixture forbids native launches/signals to
// real processes. Keep actual server, gateway, native queue/ledger/context code.
import './provider-mocks.mjs';
import fs from 'node:fs';
const read=fs.readFileSync,baseFetch=globalThis.fetch;
const ids=['llama-3.2-1b-instruct','smollm3-3b','qwen3-4b','qwen2.5-7b-instruct',
  'ministral-3-8b-reasoning-2512','gemma-2-9b-it'];
fs.readFileSync=function(file,...args){
  const value=read.call(this,file,...args),name=String(file);
  if(name.endsWith('/backend/models.json')&&process.env.CHLOQ_UNSAFE_PROVIDER==='1'){
    const registry=JSON.parse(value);registry.runtime.provider='ollama';return JSON.stringify(registry);
  }
  if(name==='/proc/meminfo'&&process.env.CHLOQ_GATEWAY_LOW_RAM==='1')
    return 'MemTotal: 8388608 kB\nMemAvailable: 1024000 kB\nSwapTotal: 99999999 kB\nSwapFree: 99999999 kB\n';
  if(/\/temp\d+_input$/.test(name)&&process.env.CHLOQ_GATEWAY_HOT==='1')return '85000';
  return value;
};
for(const name of ['existsSync','lstatSync']){
 const original=fs[name];
 fs[name]=function(file,...args){
  if([`${process.env.CHLOQ_KEYSTORE_DIR}/keys.enc`,`${process.env.CHLOQ_KEYSTORE_DIR}/master.key`].includes(String(file)))
   fs.appendFileSync(`${process.env.CHLOQ_KEYSTORE_DIR}/request-audit.jsonl`,JSON.stringify({url:'CREDENTIAL_RESOLUTION_ATTEMPT'})+'\n');
  return original.call(this,file,...args);
 };
}
globalThis.fetch=async(url,options={})=>{
  const target=String(url);
  if(target.endsWith('/v1/models'))return new Response(JSON.stringify({data:ids.map(id=>({id}))}));
  if(target.endsWith('/v1/chat/completions')||target.endsWith('/api/generate')){
    const body=JSON.parse(options.body);
    if(body.keep_alive===0)return new Response('{}');
    options.signal?.throwIfAborted();
    fs.appendFileSync(`${process.env.CHLOQ_KEYSTORE_DIR}/request-audit.jsonl`,JSON.stringify({
      url:'FINAL_WORKER_GENERATE',model:body.model,maxTokens:body.max_tokens??body.options?.num_predict,
      checksRequirements:body.messages?.some(message=>message.role==='system'&&
        message.content.includes('Check each stated requirement before choosing an answer.'))??false
    })+'\n');
    if(body.model==='smollm3-3b'&&JSON.stringify(body).includes('FAIL_EXTRACTOR_PUBLIC'))return new Response('{}',{status:503});
    if(body.model==='qwen2.5-7b-instruct'&&JSON.stringify(body).includes('FAIL_SELECTED_WORKER_PUBLIC'))return new Response('{}',{status:503});
    if(target.endsWith('/api/generate'))return new Response(JSON.stringify({done:true,done_reason:'stop',response:'SYNTHETIC_PUBLIC_OUTPUT'}));
    return new Response(JSON.stringify({choices:[{message:{content:'SYNTHETIC_PUBLIC_OUTPUT'},finish_reason:'stop'}]}));
  }
  return baseFetch(url,options);
};
