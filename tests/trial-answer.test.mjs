import test from 'node:test';
import assert from 'node:assert/strict';
import {fixedTrialAnswer,trialOutputCap,publicFixtureOutput,publicThinkingFinal} from '../scripts/lib/trial_answer.mjs';
const prompt='> Calculate 17 times 23. Output only the integer.';
const end='[ Prompt: 41.8 t/s | Generation: 17.6 t/s ]\n\nExiting...';
test('fixed fixture accepts only exact plain or known wrapped answer',()=>{
  assert.equal(fixedTrialAnswer('\n391\n'),'391');
  assert.equal(fixedTrialAnswer('CLI banner\n'+prompt+'\n391\n'+end),'391');
  for(const answer of ['3919','391 is incorrect','390','391\n392',''])
    assert.equal(fixedTrialAnswer(prompt+'\n'+answer+'\n'+end),null);
  for(const output of [null,'banner391',prompt+'\n391',prompt+prompt+'\n391\n'+end,
    prompt+'\n391\n'+end+'\nextra'])assert.equal(fixedTrialAnswer(output),null);
});
test('thinking UI requires distinct closed reasoning and nonempty final output',()=>{
  assert.equal(publicThinkingFinal('[Start thinking]\npublic trace\n[End thinking]\n40 km/h'),'40 km/h');
  for(const text of [null,'40 km/h','[Start thinking]trace','[Start thinking]trace[End thinking]',
    '[Start thinking]trace[End thinking][End thinking]40','prefix[Start thinking]trace[End thinking]40'])
    assert.equal(publicThinkingFinal(text),null);
  assert.equal(publicThinkingFinal('[Start thinking]trace[End thinking]40 or45'),'40 or45');
  for(const final of ['9%.\n</think>\n9%.','<think>more trace</think>40','</THINK>40'])
    assert.equal(publicThinkingFinal('[Start thinking]trace[End thinking]'+final),null);
});
test('public fixture wrapper does not grade or discard contradictory answer text',()=>{
  assert.equal(publicFixtureOutput(prompt+'\n391 or maybe390\n'+end,prompt.slice(2)),'391 or maybe390');
  assert.equal(publicFixtureOutput(prompt+'\n391\n'+end+'extra',prompt.slice(2)),null);
  assert.equal(publicFixtureOutput(prompt+prompt+'\n391\n'+end,prompt.slice(2)),null);
  assert.equal(publicFixtureOutput(prompt+'\n\n'+end,prompt.slice(2)),null);
});
test('thinking final rejects truncated and noncanonical model-side delimiters',()=>{
  for(const final of ['<think','</think','<think\ntrace','</think extra>40','<THINK attr="x">40'])
    assert.equal(publicThinkingFinal('[Start thinking]trace[End thinking]'+final),null);
  assert.equal(publicThinkingFinal('[Start thinking]trace[End thinking]A thinker can answer.'),'A thinker can answer.');
});
test('generation cap and context truncation are distinct; absent timing is unknown',()=>{
  assert.equal(trialOutputCap({slotDecode:{count:16}},16),true);
  assert.equal(trialOutputCap({slotDecode:{count:17}},16),true);
  assert.equal(trialOutputCap({slotDecode:{count:2}},16),false);
  for(const perf of [null,{}, {slotDecode:null},{slotDecode:{count:0}},{slotDecode:{count:NaN}}])
    assert.equal(trialOutputCap(perf,16),null);
});
