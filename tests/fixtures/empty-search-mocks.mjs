// Synthetic empty retrieval. Normal fixture also blocks native/provider network.
import './normal-history-mocks.mjs';
const base=globalThis.fetch;
globalThis.fetch=async(url,options={})=>{
 const query=String(url).includes('api.duckduckgo.com')?new URL(url).searchParams.get('q'):new URLSearchParams(options.body??'').get('q');
 if(String(url).includes('duckduckgo.com')&&query?.includes('PUBLIC_SEARCH_FAIL'))throw Error('Synthetic retrieval failure');
 if(String(url)==='https://html.duckduckgo.com/html/')return new Response(query?.includes('PUBLIC_BAD_SOURCE')
  ? '<div class="result"><a class="result__a" href="javascript:bad">Public invalid source</a><div class="result__snippet">Public synthetic unusable-source snippet.</div></div>' : '');
 if(String(url).startsWith('https://api.duckduckgo.com/'))return new Response('{}');
 return base(url,options);
};
