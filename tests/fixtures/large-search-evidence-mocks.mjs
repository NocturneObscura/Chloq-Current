// Explicit public transport fixtures only; native processes are forbidden by base.
import './invocation-mocks.mjs';
import fs from 'node:fs';
import https from 'node:https';
import {syncBuiltinESMExports} from 'node:module';
const base=globalThis.fetch,dir=process.env.CHLOQ_KEYSTORE_DIR;
const audit=entry=>fs.appendFileSync(dir+'/request-audit.jsonl',JSON.stringify(entry)+'\n');
https.request=()=>{audit({url:'FORBIDDEN_NATIVE_HTTPS'});throw Error('Native HTTPS forbidden in evidence fixture');};
syncBuiltinESMExports();
globalThis.fetch=async(url,options={})=>{
 const target=String(url),query=new URLSearchParams(options.body??'').get('q')??'';
 if(target==='https://html.duckduckgo.com/html/'&&query.includes('PUBLIC_LARGE')){
  audit({url:'SEARCH_LARGE_FIXTURE'});
  if(query.includes('PUBLIC_LARGE_STALL'))return new Response(new ReadableStream({
   start(stream){stream.enqueue(new TextEncoder().encode('<div class="result">'));},
   cancel(){audit({url:'SEARCH_BODY_ABORTED'});}
  }));
  const snippet=query.includes('UNICODE')?'雪'.repeat(4100):'PUBLIC_HEAD_'+'x'.repeat(13000)+'_PUBLIC_TAIL';
  return new Response('<div class="result"><a class="result__a" href="https://example.org/public-large">Public source</a><div class="result__snippet">'+snippet+'</div></div>');
 }
 return base(url,options);
};
