import {randomUUID} from 'node:crypto';

const isHash = value => typeof value === 'string' &&
  value.length === 64 && /^[a-f0-9]{64}$/.test(value);
const isPid = value => Number.isInteger(value) && value > 0 && value <= 0xffffffff;
const isCreationTime = value => typeof value === 'string' && value.length <= 20 &&
  value.length > 0 && value[0] !== '0' && !/[^0-9]/.test(value) &&
  BigInt(value) <= 0xffffffffffffffffn;

// Validation contract only. Input must come from the current pinned helper
// over an exclusive private channel. Persisted reports, network responses
// and observations obtained by reopening a PID cannot establish ownership.
// Call finish() only after the transport validates clean end-of-stream and
// delivers all frames. Channel/framing errors and timeouts call lost().
export function createOwnershipEvidence(imageSha256) {
  if (!isHash(imageSha256)) throw new TypeError('Expected a pinned image digest');
  const lease = randomUUID();
  let state = 'unverified';
  let original;

  function lost() {
    if (state !== 'drained') state = 'lost';
    return state;
  }

  function reject() {
    state = 'lost';
    throw Error('Windows process ownership is unverified');
  }

  return Object.freeze({
    lease,
    status: () => state,
    lost,
    finish() {
      if (state !== 'drain-reported') return reject();
      state = 'drained';
      return state;
    },
    accept(event) {
      if (!event || event.lease !== lease) return reject();
      if (state === 'unverified' && event.event === 'owned' &&
          isPid(event.pid) && isCreationTime(event.creationTicks) &&
          event.imageSha256 === imageSha256 &&
          event.originalHandle === true && event.jobMember === true) {
        original = {pid: event.pid, creationTicks: event.creationTicks};
        state = 'owned';
        return state;
      }
      if (state === 'owned' && event.event === 'drained' &&
          event.pid === original.pid && event.creationTicks === original.creationTicks &&
          event.originalHandleSignaled === true && event.activeProcesses === 0) {
        state = 'drain-reported';
        return state;
      }
      return reject();
    },
  });
}
