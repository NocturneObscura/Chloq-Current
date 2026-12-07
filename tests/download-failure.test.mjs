import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {pinnedDownloadFailure} from '../scripts/lib/download_failure.mjs';
test('download diagnostics distinguish network, response metadata, integrity and host stops',()=>{
  assert.deepEqual(pinnedDownloadFailure({cause:{code:'UND_ERR_SOCKET'}}),{failureCategory:'network',transportCode:'UND_ERR_SOCKET'});
  assert.equal(pinnedDownloadFailure({code:'PINNED_RESPONSE_REJECTED'}).failureCategory,'response_metadata');
  assert.equal(pinnedDownloadFailure({code:'PINNED_INTEGRITY_REJECTED'}).failureCategory,'integrity');
  assert.equal(pinnedDownloadFailure(null,{abortReason:Error('Download deadline')}).failureCategory,'deadline');
  assert.equal(pinnedDownloadFailure(null,{abortReason:Error('Download host safety rejected')}).failureCategory,'host_safety');
});
test('arbitrary error codes, URLs and messages are not persisted',()=>{
  const marker='PRIVATE_FIXTURE_NEVER_PERSIST';
  const result=pinnedDownloadFailure({code:marker,message:marker,stack:marker,cause:{message:marker}});
  assert.equal(result.failureCategory,'transfer_or_storage');
  assert.ok(!JSON.stringify(result).includes(marker));
  assert.equal(pinnedDownloadFailure(null,{abortReason:Error(marker)}).failureCategory,'aborted');
});
test('failed pinned transfer aborts its request before cleanup, without relaxing verification',()=>{
  const source=fs.readFileSync(new URL('../scripts/download_qwen35.mjs',import.meta.url),'utf8');
  assert.match(source,/pinnedDownloadFailure\(error/);
  assert.match(source,/controller\.abort\(error\)/);
  assert.match(source,/received!==bytes\|\|hash\.digest\('hex'\)!==sha256/);
});
