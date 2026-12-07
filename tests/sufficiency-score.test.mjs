import test from 'node:test';
import assert from 'node:assert/strict';
import {scoreQuantityLabel,quantityAliases} from '../scripts/lib/sufficiency_score.mjs';
import {sufficiencyCases} from './fixtures/sufficiency-pairs.mjs';
test('quantity labels require completion and exact predeclared alternatives',()=>{
  const item=missing=>({completed:true,output:JSON.stringify({missing})});
  for(const c of sufficiencyCases) {
    assert.equal(scoreQuantityLabel(item(c.gold),c).passed,true);
    if(c.gold.length)assert.ok(quantityAliases[c.gold[0]].includes(c.gold[0]));
  }
  const c=sufficiencyCases[0];
  assert.equal(scoreQuantityLabel(item(['gravity','mass']),c).passed,false);
  assert.equal(scoreQuantityLabel(item(['not_gravity']),c).passed,false);
  assert.equal(scoreQuantityLabel({completed:false,output:item(['gravity']).output},c).passed,false);
  assert.equal(scoreQuantityLabel({completed:true,output:'{"missing":["gravity"],"verified":true}'},c).passed,false);
});
