import test from 'node:test';
import assert from 'node:assert/strict';
import { runtimeCompletion,localResponseContent } from '../backend/runtimeCompletion.js';

test('output cap is separate from verification', () => {
  assert.deepEqual(runtimeCompletion({ choices: [{ finish_reason: 'length' }] }),
    { finishReason: 'length', outputCapped: true, verificationVerdict: 'unverified' });
  assert.equal(runtimeCompletion({ choices: [{ finish_reason: 'stop' }] }).outputCapped, false);
  assert.equal(runtimeCompletion({ choices: [{ finish_reason: 'stop' }] }).verificationVerdict, 'unverified');
});
test('plain response cannot hide capped, filtered, tool or unknown termination',()=>{
  const response=reason=>({choices:[{message:{content:'fixed partial fixture'},finish_reason:reason}]});
  assert.equal(localResponseContent(response('stop')),'fixed partial fixture');
  for(const reason of ['length','content_filter','tool_calls',undefined,'private arbitrary detail']){
    assert.throws(()=>localResponseContent(response(reason)),error=>
      error.code==='LOCAL_RESPONSE_INCOMPLETE'&&!error.message.includes('fixed partial fixture')
      &&!error.message.includes('private arbitrary detail'));
    assert.equal(localResponseContent(response(reason),{metadata:true}),'fixed partial fixture');
  }
  assert.throws(()=>localResponseContent({choices:[{message:{content:'  '},finish_reason:'stop'}]}),/no answer/);
});
test('missing and arbitrary response reasons remain unknown without forwarding content', () => {
  for (const data of [null, {}, { choices: [] }, { choices: [{ finish_reason: 'private-text' }] }]) {
    assert.deepEqual(runtimeCompletion(data), { finishReason: 'unknown', outputCapped: null, verificationVerdict: 'unverified' });
  }
});
