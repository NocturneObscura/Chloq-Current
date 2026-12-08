import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createOwnershipEvidence} from './owned-process-evidence.mjs';

const image = 'a'.repeat(64);
const attached = lease => ({
  event: 'owned', lease, pid: 1500, creationTicks: '134110738871234567',
  imageSha256: image, originalHandle: true, jobMember: true,
});
const drained = lease => ({
  event: 'drained', lease, pid: 1500, creationTicks: '134110738871234567',
  originalHandleSignaled: true, activeProcesses: 0,
});

test('only the active lease may become owned and prove exact job drain', () => {
  const e = createOwnershipEvidence(image);
  assert.equal(e.status(), 'unverified');
  assert.equal(e.accept(attached(e.lease)), 'owned');
  assert.equal(e.accept(drained(e.lease)), 'drain-reported');
  assert.equal(e.status(), 'drain-reported');
  assert.equal(e.finish(), 'drained');
  assert.equal(e.status(), 'drained');
});

test('a different launch cannot reuse ownership or cleanup evidence', () => {
  const prior = createOwnershipEvidence(image);
  const next = createOwnershipEvidence(image);
  assert.notEqual(prior.lease, next.lease);
  assert.throws(() => next.accept(attached(prior.lease)), /unverified/);
  assert.equal(next.status(), 'lost');
});

for (const [field, wrong] of [
  ['creationTicks', '134110738871234568'], ['pid', 1501],
  ['originalHandleSignaled', false], ['activeProcesses', 1],
]) {
  test('drain fails closed for mismatched ' + field, () => {
    const e = createOwnershipEvidence(image);
    e.accept(attached(e.lease));
    assert.throws(() => e.accept({...drained(e.lease), [field]: wrong}), /unverified/);
    assert.equal(e.status(), 'lost');
    assert.throws(() => e.accept(drained(e.lease)), /unverified/);
  });
}

for (const [field, wrong] of [
  ['creationTicks', 134110738871234567], ['creationTicks', '18446744073709551616'],
  ['pid', 0], ['imageSha256', 'b'.repeat(64)], ['originalHandle', false], ['jobMember', false],
]) {
  test('ownership fails closed for invalid ' + field, () => {
    const e = createOwnershipEvidence(image);
    assert.throws(() => e.accept({...attached(e.lease), [field]: wrong}), /unverified/);
    assert.equal(e.status(), 'lost');
  });
}

test('loss without job drain is unknown, and cannot resurrect later', () => {
  const e = createOwnershipEvidence(image);
  e.accept(attached(e.lease));
  assert.equal(e.lost(), 'lost');
  assert.throws(() => e.accept(drained(e.lease)), /unverified/);
});

test('out-of-order drain and duplicate ownership cannot qualify', () => {
  const before = createOwnershipEvidence(image);
  assert.throws(() => before.accept(drained(before.lease)), /unverified/);
  const duplicate = createOwnershipEvidence(image);
  duplicate.accept(attached(duplicate.lease));
  assert.throws(() => duplicate.accept(attached(duplicate.lease)), /unverified/);
  assert.equal(duplicate.status(), 'lost');
});

test('requires a pinned executable hash', () => {
  assert.throws(() => createOwnershipEvidence(undefined), TypeError);
  assert.throws(() => createOwnershipEvidence('a'.repeat(63)), TypeError);
  assert.throws(() => createOwnershipEvidence(image + '\n'), TypeError);
});

test('ownership rejects a creation token with trailing non-ASCII whitespace', () => {
  const e = createOwnershipEvidence(image);
  assert.throws(() => e.accept({...attached(e.lease), creationTicks: '134110738871234567\u2028'}), /unverified/);
});

test('no terminal drain until clean completion after all frames', () => {
  const e = createOwnershipEvidence(image);
  e.accept(attached(e.lease));
  assert.equal(e.accept(drained(e.lease)), 'drain-reported');
  assert.throws(() => e.accept(drained(e.lease)), /unverified/);
  assert.throws(() => e.finish(), /unverified/);
  assert.equal(e.status(), 'lost');
});

test('EOF without a drain receipt never confirms cleanup', () => {
  const e = createOwnershipEvidence(image);
  e.accept(attached(e.lease));
  assert.throws(() => e.finish(), /unverified/);
  assert.equal(e.status(), 'lost');
});

test('transport failure after a candidate receipt never confirms cleanup', () => {
  const e = createOwnershipEvidence(image);
  e.accept(attached(e.lease));
  e.accept(drained(e.lease));
  assert.equal(e.lost(), 'lost');
  assert.throws(() => e.finish(), /unverified/);
});
