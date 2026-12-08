import {pathToFileURL} from 'node:url';

// Metadata read from the two exact pinned GGUF headers. These full-attention
// f16 payload estimates exclude padding, allocator, prefill and OS overhead.
export const models=Object.freeze({
  'smollm3-3b':Object.freeze({ggufContext:65536,layers:36,kvHeads:4,keyDim:128,valueDim:128,
    weightsBytes:1915305312,sha256:'8334b850b7bd46238c16b0c550df2138f0889bf433809008cc17a8b05761863e'}),
  'qwen3-4b':Object.freeze({ggufContext:40960,layers:36,kvHeads:8,keyDim:128,valueDim:128,
    weightsBytes:2497280640,sha256:'ab27b9bfa375a178d6cba48f3ad892b94b7739659dcc7aae8058ce0ffed6b328'})
});
export function estimate({model,input,overhead}) {
  const m=Object.hasOwn(models,model)?models[model]:null;
  if(!m||![input,overhead].every(v=>Number.isSafeInteger(v)&&v>0))throw Error('Pinned model and positive integer token budgets required');
  const requiredContext=input+overhead,cacheBytes=requiredContext*m.layers*m.kvHeads*(m.keyDim+m.valueDim)*2;
  if(!Number.isSafeInteger(cacheBytes))throw Error('Token budget too large to estimate safely');
  return {model,input,overhead,requiredContext,ggufContext:m.ggufContext,withinGgufContext:requiredContext<=m.ggufContext,
    cacheBytes,weightsFileBytes:m.weightsBytes,nativeQualified:false};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  if(process.argv.length!==5)throw Error('Usage: node capacity.mjs model inputTokens overheadTokens');
  console.log(JSON.stringify(estimate({model:process.argv[2],input:Number(process.argv[3]),overhead:Number(process.argv[4])}),null,2));
}
