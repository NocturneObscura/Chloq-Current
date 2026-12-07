// Execution termination is not a correctness verdict. Unknown stays explicit.
export function runtimeCompletion(data) {
  const raw = data?.choices?.[0]?.finish_reason;
  const reason = ['stop', 'length', 'content_filter', 'tool_calls'].includes(raw) ? raw : 'unknown';
  return { finishReason: reason, outputCapped: reason === 'length' ? true : reason === 'stop' ? false : null,
    verificationVerdict: 'unverified' };
}

// Text-only execution never performs model-issued tools. Malformed non-null
// tool fields cannot hide a required operation behind a natural stop reason.
export function hasUnsupportedToolPayload(message) {
  const calls=message?.tool_calls;
  return (calls!=null&&(!Array.isArray(calls)||calls.length>0))
    ||message?.function_call!=null;
}

// Plain-text callers have no termination metadata to carry incompleteness.
// Reject partial/unknown termination there instead of implying a final answer.
// Measurement callers may inspect it only with explicit metadata attached.
export function localResponseContent(data,{metadata=false}={}) {
  const message=data?.choices?.[0]?.message;
  if(hasUnsupportedToolPayload(message)){
    const error=new Error('Local response incomplete: tool_call');
    error.code='LOCAL_RESPONSE_INCOMPLETE';throw error;
  }
  const content=message?.content;
  if(typeof content!=='string'||!content.trim())throw Error('Local model returned no answer');
  const completion=runtimeCompletion(data);
  if(metadata!==true&&completion.finishReason!=='stop'){
    const error=new Error('Local response incomplete: '+completion.finishReason);
    error.code='LOCAL_RESPONSE_INCOMPLETE';
    throw error;
  }
  return content;
}
