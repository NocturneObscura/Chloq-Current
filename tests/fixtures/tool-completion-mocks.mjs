// Public synthetic transport only. The base fixture forbids real native launch
// and unknown outbound requests; keep actual gateway/runtime/ledger behavior.
import './provider-mocks.mjs';
import fs from 'node:fs';
const base=globalThis.fetch;
globalThis.fetch=async(url,options={})=>{
  if(String(url).endsWith('/v1/chat/completions')){
    const body=JSON.parse(options.body),text=JSON.stringify(body);
    fs.appendFileSync(`${process.env.CHLOQ_KEYSTORE_DIR}/request-audit.jsonl`,JSON.stringify({url:String(url),kind:'tool-completion-fixture'})+'\n');
    const message={content:'PUBLIC_FINAL_SENTINEL'};
    if(text.includes('PUBLIC_TOOL_CALL')){
      message.content='PUBLIC_PARTIAL_SENTINEL';
      message.tool_calls=[{type:'function',function:{name:'PUBLIC_UNEXECUTED_TOOL',arguments:'PUBLIC_UNEXECUTED_ARGUMENT'}}];
    }
    if(text.includes('PUBLIC_LEGACY_CALL')){
      message.content='PUBLIC_PARTIAL_SENTINEL';
      message.function_call={name:'PUBLIC_UNEXECUTED_TOOL',arguments:'PUBLIC_UNEXECUTED_ARGUMENT'};
    }
    return new Response(JSON.stringify({choices:[{finish_reason:'stop',message}]}));
  }
  return base(url,options);
};
