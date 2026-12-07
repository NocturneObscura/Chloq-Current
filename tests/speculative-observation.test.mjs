import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {speculativeObservation} from '../scripts/lib/speculative_observation.mjs';
test('speculative attempts stay unknown without observed counters',()=>{
  for(const text of ['',null,'--spec-type ngram-simple', 'a'.repeat(131073)])
    assert.equal(speculativeObservation(text).observed,false);
});
test('numeric speculative attempts do not become unique token or correctness evidence',()=>{
  const text='123 slot update_slots: id 0 | task 1 | accepted  2/ 4 draft tokens\n'+
    'slot update_slots: id 0 | task 1 | accepted  0/ 3 draft tokens (restore checkpoint)\n';
  const data=speculativeObservation(text);
  assert.equal(data.observed,true);assert.equal(data.verificationEvents,2);
  assert.equal(data.acceptedAttemptTokens,2);assert.equal(data.draftedAttemptTokens,7);
  assert.match(data.scope,/not unique emitted/);
  for(const invalid of ['5/4','1/0','9007199254740992/9007199254740992'])
    assert.equal(speculativeObservation(`slot update_slots: id 0 | task 1 | accepted ${invalid} draft tokens\n`).observed,false);
});
test('trace observations are restricted to opt-in disposable public speculative arm',()=>{
  const source=fs.readFileSync(new URL('../scripts/isolated_9b_trial.mjs',import.meta.url),'utf8');
  assert.match(source,/speculation\?\['--setenv','LLAMA_TRACE','1'\]:\[\]/);
  assert.match(source,/bytes>131072/);
  assert.match(source,/--clearenv/);
});
