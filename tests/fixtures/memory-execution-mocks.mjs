// Public synthetic transport only: actual HTTP server, gateway, ownership,
// template probe and interaction clocks. Never starts native/model processes.
import './invocation-mocks.mjs';
import fs from 'node:fs';
const base=globalThis.fetch;
globalThis.fetch=async(url,options={})=>{
  const target=String(url),body=options.body?JSON.parse(options.body):null;
  if(target.endsWith('/apply-template')||target.endsWith('/v1/chat/completions')) {
    fs.appendFileSync(`${process.env.CHLOQ_KEYSTORE_DIR}/memory-inputs.jsonl`,JSON.stringify({target,messages:body.messages})+'\n');
  }
  if(target.endsWith('/apply-template')&&JSON.stringify(body).includes('PUBLIC_PAUSE_PROBE')&&fs.existsSync(`${process.env.CHLOQ_KEYSTORE_DIR}/probe-arm`)) {
    fs.writeFileSync(`${process.env.CHLOQ_KEYSTORE_DIR}/probe-paused`,'public');
    while(!fs.existsSync(`${process.env.CHLOQ_KEYSTORE_DIR}/probe-release`)) {
      options.signal?.throwIfAborted();await new Promise(resolve=>setTimeout(resolve,10));
    }
  }
  if(target.endsWith('/v1/chat/completions')) {
    options.signal?.throwIfAborted();
    const system=body.messages?.find(message=>message.role==='system')?.content??'';
    const text=JSON.stringify(body.messages);
    let content='SYNTHETIC_PUBLIC_OUTPUT';
    if(system.includes('task decomposition validator'))content=JSON.stringify({valid:true,confidence:0.95,issues:[]});
    else if(system.includes('task decompos')) {
      const description=body.messages.at(-1).content.split('[USER PROMPT]\n').at(-1);
      content=text.includes('PUBLIC_BAD_PLAN')?'malformed':JSON.stringify({tasks:[{id:1,description,
        complexity:text.includes('PUBLIC_CLOUD_PLAN')?99:20,
        reasoning_type:text.includes('PUBLIC_CLOUD_PLAN')?'complex_reasoning':'extraction',
        needs_web:text.includes('PUBLIC_WEB_PLAN'),depends_on:[]}],decomposition_confidence:0.95});
    } else if(text.includes('PUBLIC_WORKER_FAILURE'))return new Response('{}',{status:503});
    return new Response(JSON.stringify({choices:[{message:{content},finish_reason:'stop'}]}));
  }
  return base(url,options);
};
