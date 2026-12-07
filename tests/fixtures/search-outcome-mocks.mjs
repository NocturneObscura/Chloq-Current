// Public synthetic search only; the base forbids native processes and unmatched network.
import './large-search-evidence-mocks.mjs';
import fs from 'node:fs';
const base=globalThis.fetch,dir=process.env.CHLOQ_KEYSTORE_DIR;
globalThis.fetch=async(url,options={})=>{
 const target=String(url),isHtml=target==='https://html.duckduckgo.com/html/',isApi=target.startsWith('https://api.duckduckgo.com/');
 const query=isApi?new URL(target).searchParams.get('q')??'':new URLSearchParams(options.body??'').get('q')??'';
 if((isHtml||isApi)&&query.includes('PUBLIC_OUTCOME_')){
  fs.appendFileSync(dir+'/request-audit.jsonl',JSON.stringify({url:'SEARCH_OUTCOME_'+(isHtml?'HTML':'API')})+'\n');
  if(query.includes('PUBLIC_OUTCOME_FAIL'))throw Error('PUBLIC_RAW_FAILURE_MUST_NOT_ESCAPE');
  if(query.includes('PUBLIC_OUTCOME_MIXED')&&isApi)throw Error('PUBLIC_RAW_FAILURE_MUST_NOT_ESCAPE');
  if(isHtml)return new Response(query.includes('CHALLENGE')?'<form id="anomaly-form">human challenge</form>':'',{status:query.includes('CHALLENGE')?202:200});
  return new Response(query.includes('BAD_SOURCE')?JSON.stringify({AbstractURL:'javascript:PUBLIC_BAD',Heading:'PUBLIC bad',AbstractText:'PUBLIC unusable synthetic snippet.'}):'{}');
 }
 if(target.endsWith('/v1/chat/completions')&&String(options.body).includes('PUBLIC_LOCAL_UNAVAILABLE'))return new Response('{}',{status:503});
 return base(url,options);
};
