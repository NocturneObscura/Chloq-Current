import test from 'node:test';
import assert from 'node:assert/strict';
import {createReceipt} from './node-job-bridge.mjs';

const ready='{"event":"ready","phase":"running","active":2}';
const clean='{"event":"clean","phase":"running","reason":"eof","active":0,"canary":true}';

test('cleanup is recognized only after ordered exact ready and clean records',()=>{
  const result=createReceipt('running','eof');
  assert.equal(result.accept(ready),'ready');
  assert.equal(result.accept(clean),'clean');
  assert.equal(result.finish(),true);
});

test('unknown active count, stale phase, wrong reason or lost canary cannot release the hold',()=>{
  for(const bad of [clean.replace('"active":0','"active":1'),clean.replace('running','suspended'),
    clean.replace('"eof"','"stop"'),clean.replace('true','false'),clean.replace('true','true,"canary":true')]){
    const result=createReceipt('running','eof');
    result.accept(ready);
    assert.throws(()=>result.accept(bad),{message:'INVALID_PROBE_RECEIPT'});
    assert.equal(result.finish(),false);
  }
});

test('missing, truncated, duplicate and out-of-order receipts refuse',()=>{
  const missing=createReceipt('running','eof');
  missing.accept(ready);assert.equal(missing.finish(),false);
  for(const lines of [[clean],[ready,ready],[ready,clean.slice(0,-1)],[ready,clean,clean]]){
    const result=createReceipt('running','eof');
    assert.throws(()=>lines.forEach(l=>result.accept(l)),{message:'INVALID_PROBE_RECEIPT'});
    assert.equal(result.finish(),false);
  }
});
