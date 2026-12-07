// Numeric metadata only. Never returns prompts, outputs or raw logs.
// Pinned llama.cpp 81bc6b83f llama_perf_context_print format.
export function parseRuntimePerf(log) {
  const result = {loadMs:null,maxRssKiB:null,promptEval:null,decode:null,slotPromptEval:null,slotDecode:null,
    scope:'Runtime-reported context counters; not end-to-end generated-output speed'};
  if(typeof log !== 'string' || Buffer.byteLength(log)>131072)return result;
  const number='(\\d+(?:\\.\\d+)?)';
  function one(pattern) {
    const matches=[...log.matchAll(pattern)];
    // Multiple contexts (for example target + draft) are ambiguous.
    return matches.length===1?matches[0]:null;
  }
  const rss=one(/^CHLOQ_MAX_RSS_KIB=(\d+)\s*$/gm);
  if(rss&&Number.isSafeInteger(Number(rss[1]))&&Number(rss[1])>0)result.maxRssKiB=Number(rss[1]);
  const load=one(new RegExp('llama_perf_context_print:\\s+load time =\\s*'+number+' ms\\s*$','gm'));
  if(load && Number.isFinite(Number(load[1])))result.loadMs=Number(load[1]);
  for(const [key,label,unit] of [['promptEval','prompt eval','tokens'],['decode','eval','runs']]) {
    const match=one(new RegExp('llama_perf_context_print:\\s+'+label+' time =\\s*'+number+
      ' ms /\\s*(\\d+) '+unit+'\\s+\\(\\s*'+number+' ms per token,\\s*'+number+' tokens per second\\)\\s*$','gm'));
    if(!match)continue;
    const [ms,count,perToken,tokensPerSecond]=match.slice(1).map(Number);
    if(![ms,count,perToken,tokensPerSecond].every(Number.isFinite)||ms<=0||
      !Number.isSafeInteger(count)||count<=0||tokensPerSecond<=0)continue;
    const computed=1000*count/ms;
    if(Math.abs(computed-tokensPerSecond)>Math.max(.02,computed*.01))continue;
    result[key]={ms,count,countUnit:unit,tokensPerSecond};
  }
  // New CLI delegates to server slots. Those rates use server stats semantics;
  // do not recompute decode TPS from displayed token count (first-token timing
  // is handled separately by the runtime). Keep distinct from context counters.
  for(const [key,label] of [['slotPromptEval','prompt eval'],['slotDecode','eval']]) {
    const match=one(new RegExp('slot print_timing: id\\s+\\d+ \\| task \\d+ \\|\\s+'+label+
      ' time =\\s*'+number+' ms /\\s*(\\d+) tokens\\s+\\(\\s*'+number+
      ' ms per token,\\s*'+number+' tokens per second\\)\\s*$','gm'));
    if(!match)continue;
    const [ms,count,perToken,tokensPerSecond]=match.slice(1).map(Number);
    if(![ms,count,perToken,tokensPerSecond].every(Number.isFinite)||ms<=0||perToken<=0||
      !Number.isSafeInteger(count)||count<=0||tokensPerSecond<=0)continue;
    // Printed values are rounded to two decimals. A fixed relative tolerance
    // wrongly discards slow valid rates,whose rounding error is proportionally large.
    const lower=Math.max(0,perToken-.005)*Math.max(0,tokensPerSecond-.005);
    const upper=(perToken+.005)*(tokensPerSecond+.005);
    if(lower>1000||upper<1000)continue;
    result[key]={ms,count,countUnit:'runtime_slot_tokens',tokensPerSecond,
      rateScope:'Runtime-reported slot rate, not sustained final-answer throughput'};
  }
  return result;
}
