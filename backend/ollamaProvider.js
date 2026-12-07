import {readBoundedJson} from './boundedResponse.js';
import {isPrivateExecution} from './privacyBoundary.js';
import {assertProjectMemoryOutboundAllowed} from './projectMemoryContext.js';

// Generation completion is separate from correctness. Do not return thinking,
// a partial response or an unload acknowledgement as a final text answer.
export function ollamaResponseContent(data){
  if(data?.done!==true||data?.done_reason!=='stop'||data?.tool_calls?.length){
    const error=new Error('Ollama response incomplete');
    error.code='LOCAL_RESPONSE_INCOMPLETE';throw error;
  }
  if(typeof data.response!=='string'||!data.response.trim())throw new Error('Ollama returned no final text');
  return data.response;
}

export async function generateOllamaText({endpoint,model,prompt,system,temperature=0.5,
  numPredict=1024,timeoutMs=120000,signal,fetchImpl=globalThis.fetch}){
  assertProjectMemoryOutboundAllowed();
  if(isPrivateExecution())throw new Error('Ollama execution is disabled in private mode');
  if(!Number.isInteger(numPredict)||numPredict<1||numPredict>4096)throw new Error('Invalid bounded Ollama output budget');
  if(!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>180000)throw new Error('Invalid bounded Ollama deadline');
  signal?.throwIfAborted();
  const controller=new AbortController();
  const abort=()=>controller.abort(signal.reason);
  signal?.addEventListener('abort',abort,{once:true});
  const timer=setTimeout(()=>controller.abort(new Error('Ollama request deadline exceeded')),timeoutMs);
  timer.unref?.();
  try{
    const response=await fetchImpl(`${endpoint}/api/generate`,{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({model,prompt,system,options:{temperature,num_predict:numPredict},stream:false}),
      signal:controller.signal
    });
    controller.signal.throwIfAborted();
    if(!response.ok)throw new Error(`Ollama status ${response.status}`);
    const data=await readBoundedJson(response,undefined,{signal:controller.signal});
    controller.signal.throwIfAborted();
    return ollamaResponseContent(data);
  }finally{
    clearTimeout(timer);signal?.removeEventListener('abort',abort);
  }
}
