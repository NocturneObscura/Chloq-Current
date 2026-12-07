import test from 'node:test';
import assert from 'node:assert/strict';
import {enumerationCases} from './fixtures/sufficiency-enumeration.mjs';
import {scoreEnumeration} from '../scripts/lib/enumeration_score.mjs';
import {trialProfile} from '../scripts/lib/trial_profile.mjs';
test('enumeration contrast preserves facts, gold and paired missing status',()=>{
  assert.equal(enumerationCases.length,40);
  for(const fixture of enumerationCases){
    const output=JSON.stringify({required:fixture.requiredGold});
    assert.equal(scoreEnumeration({completed:true,output},fixture).passed,true);
    assert.equal(scoreEnumeration({completed:false,output},fixture).passed,false);
    assert.equal(fixture.requiredGold.filter(x=>!x.stated).length,fixture.gold.length);
    assert.equal(scoreEnumeration({completed:true,output:'{"required":[]}'},fixture).passed,false);
  }
  for(const flag of ['--sufficiency-enumerate=40','--sufficiency-replica=40'])
    assert.equal(trialProfile(['--run','QWEN17','--cap=1024',flag]).outputTokens,128);
  for(const flag of ['--sufficiency-enumerate=41','--sufficiency-enumerate=0'])
    assert.throws(()=>trialProfile(['--run','QWEN17','--cap=1024',flag]));
});
test('enumeration rejects result naming, unsupported labels, duplicates and wrong stated flags',()=>{
  const fixture=enumerationCases[0];
  for(const required of [[{quantity:'weight',stated:false}],
    [{quantity:'mass',stated:true},{quantity:'gravity',stated:true}],
    [{quantity:'mass',stated:true},{quantity:'mass',stated:true}],
    [{quantity:'mass',stated:true},{quantity:'gravity',stated:false,extra:1}]])
    assert.equal(scoreEnumeration({completed:true,output:JSON.stringify({required})},fixture).passed,false);
});
