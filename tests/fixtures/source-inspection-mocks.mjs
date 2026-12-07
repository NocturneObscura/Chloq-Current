// Public evidence inspection fixtures only. All native/provider transport is mocked.
import './large-search-evidence-mocks.mjs';
import fs from 'node:fs';
const base=globalThis.fetch,dir=process.env.CHLOQ_KEYSTORE_DIR;
const audit=entry=>fs.appendFileSync(dir+'/inspection-audit.jsonl',JSON.stringify(entry)+'\n');
globalThis.fetch=async(url,options={})=>{
 const target=String(url),query=target.startsWith('https://api.duckduckgo.com/')?new URL(target).searchParams.get('q')??'':new URLSearchParams(options.body??'').get('q')??'';
 if(target==='https://html.duckduckgo.com/html/'||target.startsWith('https://api.duckduckgo.com/')){
  audit({event:'SEARCH',method:target.includes('api.duckduckgo')?'api':'html'});
  if(query.includes('PUBLIC_INSPECT_API'))return target.includes('html.duckduckgo')?new Response(''):
   new Response(JSON.stringify({Heading:'PUBLIC_API_TITLE',AbstractURL:'https://example.org/api-only',AbstractText:'PUBLIC_API_SNIPPET exactly seven.'}));
  if(query.includes('PUBLIC_INSPECT_LONG'))return new Response('<div class="result"><a class="result__a" href="https://example.org/long">'+'x'.repeat(513)+'</a><div class="result__snippet">PUBLIC_LONG_TITLE_SOURCE still fits generation.</div></div>');
 }
 const provider=target.includes('generativelanguage.googleapis.com'),native=target.endsWith('/v1/chat/completions')||target.endsWith('/api/generate');
 if(provider||native){
  const content=String(options.body??'');audit({event:'GENERATION',kind:provider?'cloud':'local',content});
  if(content.includes('PUBLIC_INSPECT_UNAVAILABLE')||(content.includes('PUBLIC_INSPECT_LOCAL_FAIL')&&native)||(content.includes('PUBLIC_INSPECT_CLOUD_FAIL')&&provider))
   return new Response('{}',{status:503});
 }
 return base(url,options);
};
