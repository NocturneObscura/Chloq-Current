import test from 'node:test';
import assert from 'node:assert/strict';
import {heldout} from './indexed-heldout.mjs';

test('fixtures include a real boundary, both conflicting sources and a closed unapproved scope',()=>{
  const rows=Object.fromEntries(heldout().map(c=>[c.id,c]));
  assert.equal(rows.revision.selections.length,1);
  assert.equal(rows.revision.selections[0].revision,2);
  assert.ok(!rows.revision.selections[0].text.includes('Teal'));
  assert.equal(rows.bound.selections.length,1);
  assert.deepEqual(rows.conflict.selections.map(r=>r.id),['wren-a','wren-b']);
  assert.deepEqual(rows.unapproved.selections,[]);
  assert.equal(rows.unapproved.expected,null);
});
