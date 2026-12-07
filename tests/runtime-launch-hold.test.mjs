import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {runtimeLaunchHold} from '../scripts/lib/trial_runtime_gate.mjs';
test('known crashed and diagnostic-only identities cannot launch production models',()=>{
  assert.equal(runtimeLaunchHold('0b0c55d6ee4e6a7511b90f75deee67e9838f7bc05c0d4e814325dcfabccc3779'),'NATIVE_LOAD_CRASH_UNRESOLVED');
  assert.equal(runtimeLaunchHold('03ca7cf8c26a7c1ea28f2430c12a8d55f10ca228751513eb7a217db663be4c43'),'DIAGNOSTIC_RUNTIME_NOT_PRODUCTION_QUALIFIED');
  for(const value of [null,'unknown','f'.repeat(63)])assert.equal(runtimeLaunchHold(value),'RUNTIME_IDENTITY_UNAVAILABLE');
  assert.equal(runtimeLaunchHold('f'.repeat(64)),null); // Not a positive qualification.
});
test('launch hold precedes filesystem writes and any owned-runtime stop or native launch',()=>{
  const text=fs.readFileSync(new URL('../scripts/start_model_server.sh',import.meta.url),'utf8');
  const position=text.indexOf('const hold=runtimeLaunchHold');
  assert.ok(position>0);
  for(const marker of ['mkdir -p','kill -0','nohup'])assert.ok(position<text.indexOf(marker));
});
