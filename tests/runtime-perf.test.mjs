import test from 'node:test';
import assert from 'node:assert/strict';
import {parseRuntimePerf} from '../scripts/lib/runtime_perf.mjs';
const prompt='llama_perf_context_print: prompt eval time = 100.00 ms / 10 tokens (10.00 ms per token, 100.00 tokens per second)';
const decode='llama_perf_context_print: eval time = 2000.00 ms / 10 runs (200.00 ms per token, 5.00 tokens per second)';
test('owned timing-wrapper RSS is separate from cgroup memory and model speed',()=>{
  assert.equal(parseRuntimePerf('CHLOQ_MAX_RSS_KIB=12345\n').maxRssKiB,12345);
  for(const log of ['CHLOQ_MAX_RSS_KIB=0','CHLOQ_MAX_RSS_KIB=-1','CHLOQ_MAX_RSS_KIB=9007199254740992',
    'CHLOQ_MAX_RSS_KIB=123\nCHLOQ_MAX_RSS_KIB=123'])assert.equal(parseRuntimePerf(log).maxRssKiB,null);
});
test('separates prefill from decode and preserves reported counter units',()=>{
  const result=parseRuntimePerf('0.10 I llama_perf_context_print: load time = 123.00 ms\n'+prompt+'\n'+decode);
  assert.equal(result.loadMs,123);
  assert.equal(result.promptEval.tokensPerSecond,100);
  assert.equal(result.decode.tokensPerSecond,5);
  assert.equal(result.decode.countUnit,'runs');
});
test('missing, ambiguous, malformed and inconsistent counters remain unknown',()=>{
  for(const log of ['',null,'x'.repeat(131073),decode+'\n'+decode,
    decode.replace('5.00 tokens','500.00 tokens'),decode.replace('/ 10 runs','/ 0 runs'),
    decode.replace('2000.00 ms','nan ms')])assert.equal(parseRuntimePerf(log).decode,null);
  assert.equal(parseRuntimePerf('first stdout after 1ms').loadMs,null);
  assert.equal(JSON.stringify(parseRuntimePerf('private secret')),JSON.stringify(parseRuntimePerf('')));
});
test('actual installed server-slot output remains separate from context counters',()=>{
  const prefix='0.03.377.512 I slot print_timing: id  0 | task 0 | ';
  const line=prefix+'       eval time = 58.76 ms / 2 tokens (58.76 ms per token, 17.02 tokens per second)';
  const value=parseRuntimePerf(line);
  assert.equal(value.decode,null);
  assert.equal(value.slotDecode.tokensPerSecond,17.02);
  assert.equal(value.slotDecode.count,2);
  assert.equal(parseRuntimePerf(line+'\n'+line).slotDecode,null);
  assert.equal(parseRuntimePerf(line.replace('17.02 tokens','170.2 tokens')).slotDecode,null);
  const slow=prefix+'eval time = 34349.19 ms / 4 tokens (11449.73 ms per token, 0.09 tokens per second)';
  assert.equal(parseRuntimePerf(slow).slotDecode.tokensPerSecond,.09);
  const padded=prefix+'prompt eval time = 51206.15 ms / 23 tokens ( 2226.35 ms per token, 0.45 tokens per second)';
  assert.equal(parseRuntimePerf(padded).slotPromptEval.count,23);
});
