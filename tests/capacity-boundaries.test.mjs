import test from 'node:test';
import assert from 'node:assert/strict';
import { CapacityLedger } from '../backend/capacityLedger.js';

test('capacity reservations reject invalid budgets and cannot double spend headroom', () => {
  const ledger = new CapacityLedger();
  for (const ram of [NaN, Infinity, -1, 0, '600']) assert.equal(ledger.reserve('invalid', ram, 3000), false);
  for (const available of [NaN, Infinity, -1, '3000']) assert.equal(ledger.reserve('invalid', 600, available), false);
  assert.equal(ledger.reserve('invalid', 600, 3000, -1), false);
  for(const reserve of [0,100,899,899.99]) assert.equal(ledger.reserve('weakened',600,3000,reserve),false);
  assert.equal(ledger.reservedRamMb,0);
  assert.equal(ledger.reserve('a', 600, 2000), true);
  assert.equal(ledger.reserve('a', 600, 2000), false);
  assert.equal(ledger.reserve('b', 600, 2000), false);
  assert.equal(ledger.reservedRamMb, 600);
  assert.equal(ledger.release('a'), true);
  assert.equal(ledger.reserve('b', 600, 2000), true);
});
