import {assertOutboundAllowed} from './outboundPolicy.js';
import {readBoundedJson} from './boundedResponse.js';
import {isPrivateExecution} from './privacyBoundary.js';
import {assertProjectMemoryOutboundAllowed} from './projectMemoryContext.js';

// One deadline spans connection, headers and body, including error responses.
export async function requestGeminiJson({model,apiKey,contents,signal,timeoutMs=120000,fetchImpl=fetch,checkBudget}) {
  assertOutboundAllowed('cloud');
  assertProjectMemoryOutboundAllowed();
  if(isPrivateExecution())throw new Error('Cloud execution is disabled in private mode');
  if(!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>180000)
    throw new RangeError('Invalid bounded Gemini deadline');
  signal?.throwIfAborted();
  const deadline=AbortSignal.timeout(timeoutMs);
  const requestSignal=signal?AbortSignal.any([signal,deadline]):deadline;
  const target=`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const options={method:'POST',redirect:'error',headers:{'Content-Type':'application/json','x-goog-api-key':apiKey},
    body:JSON.stringify({contents,generationConfig:{maxOutputTokens:4096}}),signal:requestSignal};
  checkBudget?.();
  assertOutboundAllowed('cloud');
  const response=await fetchImpl(target,options);
  let data;
  try {data=await readBoundedJson(response,undefined,{signal:requestSignal});}
  catch(error) {requestSignal.throwIfAborted();if(response.ok)throw error;data={};}
  requestSignal.throwIfAborted();
  return {ok:response.ok,status:response.status,data};
}
