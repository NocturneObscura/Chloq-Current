import test from 'node:test';
import assert from 'node:assert/strict';
import {analyticalKvBytes} from '../backend/kvMemoryEstimate.js';
const qwen={'general.architecture':'qwen3','qwen3.block_count':36,'qwen3.embedding_length':2560,
  'qwen3.attention.head_count':32,'qwen3.attention.head_count_kv':8,
  'qwen3.attention.key_length':128,'qwen3.attention.value_length':128};
test('analytical KV uses explicit key dimensions rather than guessing from embedding size',()=>{
  assert.equal(analyticalKvBytes(qwen,4096).miB,576);
  assert.equal(analyticalKvBytes(qwen,1024).miB,144);
  assert.equal(analyticalKvBytes(qwen,4096,'q8_0').miB,306);
  for(const change of [{'qwen3.attention.head_count_kv':0},{'qwen3.attention.key_length':NaN},
    {'qwen3.attention.sliding_window':2048},{'general.architecture':'smollm3'}])
    assert.equal(analyticalKvBytes({...qwen,...change},1024).status,'unavailable');
  assert.equal(analyticalKvBytes(qwen,0).status,'unavailable');
  assert.equal(analyticalKvBytes(qwen,1024,'q4_0').status,'unavailable');
});
