import {runtimeCompletion,hasUnsupportedToolPayload} from './runtimeCompletion.js';

// Natural termination only establishes a final text response, never correctness.
// Unknown/filtered/capped/tool-only output cannot silently become completed text.
export function cloudTextCompletion(data,provider){
  let content,completion,hasToolCall=false;
  if(provider==='gemini'){
    const candidate=data?.candidates?.[0];
    const reason=['STOP','MAX_TOKENS','SAFETY','RECITATION'].includes(candidate?.finishReason)?candidate.finishReason:'unknown';
    completion={finishReason:reason,outputCapped:reason==='MAX_TOKENS'?true:reason==='STOP'?false:null,verificationVerdict:'unverified'};
    const parts=Array.isArray(candidate?.content?.parts)?candidate.content.parts:[];
    hasToolCall=parts.some(part=>part?.functionCall);
    content=parts.filter(part=>part&&!part.thought&&typeof part.text==='string').map(part=>part.text).join('\n');
  }else if(provider==='nvidia'){
    completion=runtimeCompletion(data);
    const message=data?.choices?.[0]?.message;
    hasToolCall=hasUnsupportedToolPayload(message);
    content=message?.content;
  }else throw new Error('UNSUPPORTED_CLOUD_COMPLETION_PROVIDER');
  if(!['STOP','stop'].includes(completion.finishReason)||hasToolCall){
    const error=new Error('Cloud response incomplete: '+(hasToolCall?'tool_call':completion.finishReason));
    error.code='CLOUD_RESPONSE_INCOMPLETE';throw error;
  }
  if(typeof content!=='string'||!content.trim())throw new Error('Cloud provider returned no final text');
  return {content,completion};
}
