import test from 'node:test';
import assert from 'node:assert/strict';
import {procedureExemplar} from '../scripts/lib/procedure_exemplar.mjs';
import {trialProfile} from '../scripts/lib/trial_profile.mjs';
test('procedural probes are closed arms and cannot expand runtime admission',()=>{
  for(const arm of ['none','generic','matched','irrelevant']) {
    const profile=trialProfile(['--run','QWEN17','--cap=1024','--case=2',`--exemplar=${arm}`]);
    assert.equal(profile.requiredMiB,2180);assert.equal(profile.exemplarArm,arm);
    assert.equal(profile.outputTokens,128);
    assert.equal(procedureExemplar(arm).includes('40 km/h'),false);
  }
  assert.throws(()=>procedureExemplar('arbitrary'));
  for(let i=1;i<=12;i++) {
    assert.equal(trialProfile(['--run','QWEN17','--cap=1024',`--variant=${i}`,'--exemplar=generic']).variantIndex,i-1);
    assert.equal(trialProfile(['--run','QWEN17','--cap=1024',`--variant=${i}`,'--thinking=on']).thinking,true);
  }
  for(const args of [
    ['--run','QWEN17','--cap=1024','--case=1','--exemplar=matched'],
    ['--run','QWEN17','--cap=1024','--case=2','--thinking=on','--exemplar=matched'],
    ['--run','QWEN17','--cap=1536','--case=2','--exemplar=matched'],
    ['--run','QWEN17','--cap=1024','--case=2','--exemplar=secret']
    ,['--run','QWEN17','--cap=1024','--variant=13','--exemplar=generic']
    ,['--run','QWEN17','--cap=1024','--variant=1','--case=2']
  ])assert.throws(()=>trialProfile(args));
});
