// Additional negative control; primary frozen fixture stays unchanged.
import './context-fidelity-mocks.mjs';
const base=globalThis.fetch;
globalThis.fetch=async(url,options)=>String(url).endsWith('/tokenize')
 ?new Response(JSON.stringify({tokens:Array(5000).fill(1)})):base(url,options);
