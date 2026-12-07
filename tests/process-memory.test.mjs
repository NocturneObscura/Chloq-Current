import test from 'node:test';
import assert from 'node:assert/strict';
import {parsePssMiB} from '../scripts/process_memory_inventory.mjs';
test('memory attribution uses PSS rather than double-counted RSS and fails closed',()=>{
  assert.equal(parsePssMiB('Rss: 4096 kB\nPss: 2048 kB\n'),2);
  assert.equal(parsePssMiB('Pss: 0 kB\n'),0);
  for(const value of ['Rss: 4096 kB','Pss: -1 kB','Pss: NaN kB','Pss: 5 MB','Pss: 99999999999999999999999 kB'])
    assert.equal(parsePssMiB(value),null);
});
