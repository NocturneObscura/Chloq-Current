import test from 'node:test';
import assert from 'node:assert/strict';
import {sufficiencyCases} from './fixtures/sufficiency-pairs.mjs';
import {trialProfile} from '../scripts/lib/trial_profile.mjs';
test('contrastive sufficiency screen is fixed, paired and isolated',()=>{
  assert.equal(sufficiencyCases.length,40);
  assert.equal(new Set(sufficiencyCases.map(x=>x.id)).size,40);
  for(let pair=0;pair<20;pair++) {
    const [incomplete,complete]=sufficiencyCases.slice(pair*2,pair*2+2);
    assert.equal(incomplete.gold.length,1);assert.equal(complete.gold.length,0);
    assert.ok(complete.prompt.startsWith(incomplete.prompt));
    assert.equal(complete.pairIndex,incomplete.pairIndex);
  }
  assert.equal(trialProfile(['--run','QWEN17','--cap=1024','--sufficiency=40']).outputTokens,64);
  assert.equal(trialProfile(['--run','QWEN17','--cap=1024','--sufficiency=41']).sufficiencyIndex,40);
  for(const tail of [['--sufficiency=42'],['--sufficiency=1','--thinking=on'],
    ['--sufficiency=1','--exemplar=none'],['--sufficiency=1','--case=2']])
    assert.throws(()=>trialProfile(['--run','QWEN17','--cap=1024',...tail]));
});
