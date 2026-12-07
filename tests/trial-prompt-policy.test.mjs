import test from 'node:test';
import assert from 'node:assert/strict';
import {publicTrialPrompt,sourceOnlyInstruction} from '../scripts/lib/trial_prompt_policy.mjs';
import {trialProfile} from '../scripts/lib/trial_profile.mjs';
test('source policy is generic, opt-in and does not supply fixture answers',()=>{
  const prompt='A public fixture asks for a value.';
  assert.equal(publicTrialPrompt(prompt),prompt+' Give a concise final answer in at most two sentences.');
  assert.equal(publicTrialPrompt(prompt,{sourceOnly:true}),prompt+' '+sourceOnlyInstruction+'Give a concise final answer in at most two sentences.');
  assert.doesNotMatch(sourceOnlyInstruction,/gravity|tokens\/s|29\.4|8\.3|391|Bayes/i);
  for(const input of ['',null])assert.throws(()=>publicTrialPrompt(input));
  assert.throws(()=>publicTrialPrompt(prompt,{sourceOnly:'true'}));
});
test('policy arm cannot silently alter tiers, thinking settings or speculative flags',()=>{
  const args=['--run','QWEN17','--cap=1024','--case=43','--thinking=extended','--policy=source-only'];
  const profile=trialProfile(args);assert.equal(profile.sourceOnlyPolicy,true);
  assert.equal(profile.extendedThinking,true);assert.equal(profile.capMiB,1024);
  assert.equal(profile.requiredMiB,2180);assert.equal(profile.speculation,false);
  for(const bad of [args.map(x=>x==='--thinking=extended'?'--thinking=on':x),
    args.map(x=>x==='QWEN17'?'3B':x),[...args,'--spec=ngram-simple'],
    args.map(x=>x==='--policy=source-only'?'--policy=anything':x)])assert.throws(()=>trialProfile(bad));
});
