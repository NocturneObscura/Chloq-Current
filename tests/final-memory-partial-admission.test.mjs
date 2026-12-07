// Current exact-history contract; original frozen corpus remains unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { frontend, task, planFor } from './fixtures/final-memory-harness.mjs';

for (const [label, output] of [['markup-only', '<br>'], ['one-code-unit', '9']]) {
  test(`partial ${label}: literal canonical answer remains intact beside an incomplete warning`, { timeout: 5000 }, async () => {
    const f = frontend({ plan: planFor([task(1), task(2)]),
      responses: { 1: { output }, 2: { ok: false, output: 'Public fixture failure' } } });
    await f.send();
    assert.match(f.main(), /Incomplete response/);
    assert.equal(f.history()[0].content,'PUBLIC_REQUEST');
    assert.ok(f.history()[1].content.endsWith('\n\n'+output));
    assert.match(f.history()[1].content,/Incomplete response/);
  });
}
