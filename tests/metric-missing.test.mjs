import test from 'node:test';
import assert from 'node:assert/strict';
import { parseNumericReading } from '../backend/hardwareVector.js';
test('unavailable sensor output is not fabricated as zero', () => {
  for (const raw of [null, undefined, '', '   ', 'NaN', 'Infinity', 'unavailable']) assert.equal(parseNumericReading(raw), null);
  assert.equal(parseNumericReading('0'), 0);
  assert.equal(parseNumericReading('45000'), 45000);
});
