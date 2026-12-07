import test from 'node:test';
import assert from 'node:assert/strict';
import {procedureVariants as cases} from './fixtures/procedure-variants.mjs';
import {createHash} from 'node:crypto';
import {trialProfile} from '../scripts/lib/trial_profile.mjs';
test('procedure variants include equal-time, missing-input and dimensional controls',()=>{
  assert.equal(cases.length,12);assert.equal(new Set(cases.map(x=>x.id)).size,12);
  assert.equal(cases.find(x=>x.id==='equal-time').gold,48);
  assert.equal(cases.find(x=>x.id==='unequal-distance').gold,168/3);
  assert.ok(Math.abs(cases.at(-1).gold-0.04/(0.04+0.095))<1e-12);
  assert.equal(cases.filter(x=>x.gold===null).length,3);
  assert.ok(cases.every(x=>x.dataScope==='fixed_public_synthetic'));
  assert.equal(createHash('sha256').update(JSON.stringify(cases)).digest('hex').length,64);
  assert.throws(()=>trialProfile(['--run','QWEN17','--cap=1024','--variant=1','--thinking=extended']));
});
