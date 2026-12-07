import test from 'node:test';
import assert from 'node:assert/strict';
import { parseStartTime, processIdentity, sameProcess } from '../backend/processIdentity.js';
test('ownership includes start time and boot identity, not PID alone', () => {
  const identity = processIdentity(process.pid);
  assert.equal(sameProcess(identity, processIdentity(process.pid)), true);
  assert.equal(sameProcess(identity, { ...identity, startTime: '0' }), false);
  assert.equal(sameProcess(identity, { ...identity, bootId: 'other' }), false);
  assert.equal(sameProcess(null, identity), false);
  for(const malformed of [{},{pid:1,startTime:'1',bootId:identity.bootId},
    {pid:process.pid,startTime:undefined,bootId:identity.bootId},
    {...identity,bootId:''}])
    assert.equal(sameProcess(malformed,malformed),false);
  const fields = ['S', ...Array(18).fill('0'), '123'];
  assert.equal(parseStartTime(`123 (name with ) parentheses) ${fields.join(' ')}`), '123');
  assert.throws(() => parseStartTime('invalid'));
});
