import { readBoundedText } from './boundedResponse.js';

// Caller must already hold the serialized runtime reservation and privacy guard.
export function validateContextInput(messages,maxTokens) {
  if (!Array.isArray(messages) || messages.length > 64 || !Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > 4096)
    throw new Error('INVALID_CONTEXT_PROBE');
  let inputBytes = 0;
  for (const message of messages) {
    if (!message || !['system','user','assistant'].includes(message.role) || typeof message.content !== 'string'
      || Object.keys(message).some(key => !['role','content'].includes(key))) throw new Error('UNSUPPORTED_CONTEXT_MESSAGE');
    inputBytes += Buffer.byteLength(message.content, 'utf8');
    if (inputBytes > 64 * 1024) throw new Error('CONTEXT_INPUT_SIZE_LIMIT');
  }
  return {inputBytes};
}
export async function probeContext({ messages, maxTokens, signal, template, fetchImpl = fetch,checkBudget,headers={} }) {
  if (template !== undefined && (!template || typeof template.enable_thinking !== 'boolean'
      || Object.keys(template).length !== 1)) throw new Error('INVALID_CONTEXT_TEMPLATE');
  validateContextInput(messages,maxTokens);
  const request = async (route, body) => {
    const requestSignal=signal ? AbortSignal.any([signal,AbortSignal.timeout(5000)]) : AbortSignal.timeout(5000);
    requestSignal.throwIfAborted();
    const target=`http://127.0.0.1:8080/${route}`;
    const options={method:body?'POST':'GET',redirect:'error',
      headers:{...headers,...(body?{'Content-Type':'application/json'}:{})},
      ...(body?{body:JSON.stringify(body)}:{}),signal:requestSignal};
    checkBudget?.();
    const response=await fetchImpl(target,options);
    if (!response.ok) throw new Error('CONTEXT_PROBE_HTTP_FAILED');
    return JSON.parse(await readBoundedText(response,256*1024,{signal:requestSignal}));
  };
  const formatted = await request('apply-template', { messages, ...(template ? { chat_template_kwargs: template } : {}) });
  if (typeof formatted.prompt !== 'string') throw new Error('CONTEXT_TEMPLATE_UNAVAILABLE');
  const tokenized = await request('tokenize', { content: formatted.prompt, add_special: true, parse_special: true, with_pieces: false });
  if (!Array.isArray(tokenized.tokens) || !tokenized.tokens.every(n => Number.isSafeInteger(n) && n >= 0))
    throw new Error('CONTEXT_TOKENS_UNAVAILABLE');
  const props = await request('props');
  const contextTokens = props.default_generation_settings?.n_ctx;
  if (!Number.isSafeInteger(contextTokens) || contextTokens < 1) throw new Error('CONTEXT_CAPACITY_UNAVAILABLE');
  return { promptTokens: tokenized.tokens.length, contextTokens, maxTokens,
    fits: tokenized.tokens.length + maxTokens <= contextTokens, verificationVerdict: 'unverified' };
}
