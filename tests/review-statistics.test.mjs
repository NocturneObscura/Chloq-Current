import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewerAgreement,pairedAdequacy} from '../scripts/lib/review_statistics.mjs';
test('review agreement rejects unknown scores and degenerate kappa',()=>{
  assert.throws(()=>reviewerAgreement(['completed'],['adequate']));
  assert.throws(()=>reviewerAgreement([],[]));
  assert.equal(reviewerAgreement(['adequate'],['adequate']).kappa,null);
  const labels=['adequate','partial','failed'];
  assert.equal(reviewerAgreement(labels,labels).kappa,1);
  assert.equal(reviewerAgreement(labels,labels).gate,false);
  assert.equal(reviewerAgreement(Array(7).fill(labels).flat(),Array(7).fill(labels).flat()).gate,true);
  assert.equal(reviewerAgreement(labels,[...labels].reverse()).gate,false);
});
test('paired exact test uses discordant pairs not marginal interval overlap',()=>{
  const a=Array(10).fill('adequate');
  const b=Array(9).fill('failed').concat('adequate');
  a[9]='failed';
  assert.equal(pairedAdequacy(a,b).exactTwoSidedP,0.021484375);
  a[8]='failed';b[8]='adequate';
  assert.equal(pairedAdequacy(a,b).exactTwoSidedP,0.109375);
  assert.equal(pairedAdequacy(['adequate'],['adequate']).exactTwoSidedP,1);
  assert.throws(()=>pairedAdequacy(['adequate'],[]));
});
