import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeOutcome } from '../backend/outcomeLogger.js';
test('metrics cannot persist content through free-text fields or prompt fingerprints', () => {
  const secret='PRIVATE_CONTENT_SENTINEL';
  const safe=sanitizeOutcome({description:secret,taskId:secret,hub:secret,model:secret,reasoningType:secret,errorClass:secret,durationMs:0,complexity:10,success:true});
  assert.ok(!JSON.stringify(safe).includes(secret));
  assert.equal(safe.error_class,'EXECUTION_FAILED');
  assert.equal(safe.duration_ms,0);assert.equal(safe.task_hash,undefined);
});
