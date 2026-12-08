import test from 'node:test';
import assert from 'node:assert/strict';
import {frontend} from './fixtures/final-memory-harness.mjs';

function press(options={}) {
  const f=frontend();
  f.run('document.querySelectorAll=()=>[]; setupEventListeners();');
  const prompt=f.get('prompt-input');
  prompt.value='Synthetic keyboard draft';
  let prevented=0;
  prompt.listeners.keydown({key:'Enter',preventDefault(){prevented++;},...options});
  return {f,prompt,prevented};
}

for (const [name,source] of [
  ['composition flag',{isComposing:true}],
  ['legacy candidate confirmation',{isComposing:false,keyCode:229}]
]) {
  test(`Enter commits an IME candidate without sending: ${name}`,()=>{
    const {f,prompt,prevented}=press(source);
    assert.equal(f.requests.length,0);
    assert.equal(prevented,0);
    assert.equal(prompt.value,'Synthetic keyboard draft');
  });
}

test('holding Enter cannot repeat a submission',()=>{
  const {f,prevented}=press({repeat:true});
  assert.equal(f.requests.length,0);
  assert.equal(prevented,1);
});

test('plain Enter submits once and Shift+Enter is left to the textarea',()=>{
  const plain=press();
  assert.equal(plain.prevented,1);
  assert.deepEqual(plain.f.requests.map(r=>r.url),['/api/orchestrate']);
  const multiline=press({shiftKey:true});
  assert.equal(multiline.prevented,0);
  assert.equal(multiline.f.requests.length,0);
});
