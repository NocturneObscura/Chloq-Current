import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {trialProfile,smolProbeArtifact,smolProbeBudget} from '../scripts/lib/trial_profile.mjs';
import * as profiles from '../scripts/lib/trial_profile.mjs';
test('SmolLM3 developmental screen permits only its ten frozen cases without grammar or tuning',()=>{
  for(const n of [2,7,15,16,24,28,35,39,42,48]){
    const p=trialProfile(['--run','3B','--cap=3072',`--case=${n}`,'--runtime=official-b11200-smollm3-pilot']);
    assert.equal(p.smolPilot,true);assert.equal(p.caseIndex,n-1);
    assert.equal(p.outputGrammar,undefined);assert.equal(p.maxTokensOverride,128);
    assert.equal(p.requiredMiB,4228);assert.equal(p.contextTokens,512);
  }
  const base=['--run','3B','--cap=3072','--case=2','--runtime=official-b11200-smollm3-pilot'];
  const b=profiles.smolPilotBudget(175000);
  assert.equal(b.estimatedMs,94838);assert.equal(b.maxTokens,128);
  assert.equal(b.estimateFits,true);assert.equal(profiles.smolPilotBudget(94000).estimateFits,false);
  for(const args of [base.concat('--thinking=on'),base.concat('--grammar=391'),
    base.map(x=>x==='--case=2'?'--case=1':x),base.map(x=>x==='3B'?'9B':x)])assert.throws(()=>trialProfile(args));
});
test('SmolLM3 integer grammar is a separate closed control, never an answer whitelist',()=>{
  const args=['--run','3B','--cap=3072','--runtime=official-b11200-smollm3-integer-control'];
  const p=trialProfile(args);
  assert.equal(p.integerGrammarControl,true);
  assert.equal(p.outputGrammar,'root ::= "-"? [0-9]+');
  assert.equal(p.maxTokensOverride,64);assert.equal(p.requiredMiB,4228);
  assert.equal(p.caseIndex,null);assert.equal(p.officialDiagnostic,true);
  const old=trialProfile(['--run','3B','--cap=3072','--runtime=official-b11200-smollm3-output-control']);
  assert.equal(old.outputGrammar,undefined);
  for(const extra of ['--case=2','--grammar=391','--thinking=on','--threads=4'])
    assert.throws(()=>trialProfile(args.concat(extra)));
  for(const mutated of [args.map(x=>x==='3B'?'9B':x),args.map(x=>x==='--cap=3072'?'--cap=1536':x)])
    assert.throws(()=>trialProfile(mutated));
});
test('SmolLM3 output-cap control is closed and uses the frozen measured fixture rates',()=>{
  const args=['--run','3B','--cap=3072','--runtime=official-b11200-smollm3-output-control'];
  const p=trialProfile(args);
  assert.equal(p.smolOutputControl,true);assert.equal(p.maxTokensOverride,64);
  assert.equal(p.contextTokens,512);assert.equal(p.capMiB,3072);
  const b=profiles.smolOutputControlBudget(175000);
  assert.equal(b.measurementStatus,'measured_speed');assert.equal(b.maxTokens,64);
  assert.equal(b.estimatedMs,52248);assert.equal(b.estimateFits,true);
  assert.equal(profiles.smolOutputControlBudget(50000).estimateFits,false);
  for(const extra of ['--case=2','--no-repack','--thinking'])assert.throws(()=>trialProfile(args.concat(extra)));
});
test('installed SmolLM3 compatibility is one closed larger-cap official-runtime arm',()=>{
  const args=['--run','3B','--cap=3072','--runtime=official-b11200-smollm3-probe'];
  const profile=trialProfile(args);
  assert.equal(profile.smolProbe,true);assert.equal(profile.officialDiagnostic,true);
  assert.equal(profile.caseIndex,null);assert.equal(profile.contextTokens,512);
  assert.equal(profile.capMiB,3072);assert.equal(profile.highMiB,3008);
  assert.equal(profile.requiredMiB,4228);assert.equal(profile.marginMiB,256);
  assert.equal(smolProbeArtifact.bytes,1915305312);
  const budget=smolProbeBudget(175000);assert.equal(budget.maxTokens,16);
  assert.equal(budget.timeoutMs,120000);assert.equal(budget.measurementStatus,'conservative_unmeasured');
  assert.equal(smolProbeBudget(119000).estimateFits,false);
  const runner=fs.readFileSync(new URL('../scripts/isolated_9b_trial.mjs',import.meta.url),'utf8');
  assert.equal(/tier==='GRANITEMOE'\|\|selectedProfile\.smolProbe/.test(runner),true);
  for(const invalid of [args.concat('--case=1'),args.map(x=>x==='3B'?'9B':x),
    args.map(x=>x==='--cap=3072'?'--cap=1024':x),args.slice(0,3)])assert.throws(()=>trialProfile(invalid));
});
test('official runtime probe is a closed fixed arithmetic diagnostic, not a generic bypass',()=>{
  assert.equal(trialProfile(['--run','QWEN17','--cap=1024','--case=1','--runtime=official-b11200']).officialDiagnostic,true);
  for(const args of [
    ['--run','QWEN17','--cap=1024','--case=2','--runtime=official-b11200'],
    ['--run','QWEN17','--cap=1024','--case=1','--thinking=on','--runtime=official-b11200'],
    ['--run','9B','--cap=1024','--case=1','--runtime=official-b11200'],
    ['--run','QWEN17','--cap=1024','--case=1','--runtime=/tmp/other']])assert.throws(()=>trialProfile(args));
});
test('official developmental pilot only permits its frozen ten cases without tuning flags',()=>{
  for(const n of [2,7,15,16,24,28,35,39,42,48])assert.equal(
    trialProfile(['--run','QWEN17','--cap=1024',`--case=${n}`,'--runtime=official-b11200-pilot']).officialPilot,true);
  for(const args of [
    ['--run','QWEN17','--cap=1024','--case=1','--runtime=official-b11200-pilot'],
    ['--run','QWEN17','--cap=1024','--case=50','--runtime=official-b11200-pilot'],
    ['--run','QWEN17','--cap=1024','--case=2','--thinking=on','--runtime=official-b11200-pilot']])
    assert.throws(()=>trialProfile(args));
});
test('small MoE baseline is closed and retains physical admission',()=>{
  const profile=trialProfile(['--run','GRANITEMOE','--cap=1024','--case=2']);
  assert.equal(profile.requiredMiB,2180);assert.equal(profile.threads,2);assert.equal(profile.outputTokens,128);
  assert.equal(trialProfile(['--run','GRANITEMOE','--cap=1024','--case=12','--repack=off']).repackDisabled,true);
  assert.throws(()=>trialProfile(['--run','QWEN17','--cap=1024','--case=12','--repack=off']));
  assert.throws(()=>trialProfile(['--run','GRANITEMOE','--cap=1024','--case=12','--repack=anything']));
  for(const args of [['--run','GRANITEMOE'],['--run','GRANITEMOE','--cap=768','--case=2'],
    ['--run','GRANITEMOE','--cap=1024','--case=2','--thinking=on'],
    ['--run','GRANITEMOE','--cap=1024','--case=2','--threads=4'],
    ['--run','GRANITEMOE','--cap=1024','--case=2','--spec=ngram-simple']])assert.throws(()=>trialProfile(args));
});
test('larger capped experiment increases admission and preserves floor and margin',()=>{
  const standard=trialProfile(['--run','1B']);
  const larger=trialProfile(['--check','1B','--cap=1024']);
  assert.equal(standard.requiredMiB,1668);
  assert.equal(larger.requiredMiB,2180);
  assert.equal(larger.highMiB,960);
  assert.equal(larger.marginMiB,256);
  assert.equal(trialProfile(['--run','1B','--cap=768']).requiredMiB,1924);
  assert.equal(trialProfile(['--run','1B','--cap=768']).highMiB,704);
  assert.equal(trialProfile(['--run','9B','--cap=1536']).requiredMiB,2692);
  assert.equal(trialProfile(['--run','9B','--cap=1536']).highMiB,1472);
  assert.equal(trialProfile(['--check','--cap=1024']).tier,'9B');
  assert.equal(trialProfile(['--run','QWEN17','--cap=1536']).requiredMiB,2692);
  assert.equal(trialProfile(['--run','QWEN17','--cap=1024','--case=50']).caseIndex,49);
  assert.equal(trialProfile(['--run','QWEN17','--case=1']).caseIndex,0);
  assert.equal(trialProfile(['--run','QWEN17','--cap=1024','--case=2','--thinking=on']).thinking,true);
  const control=trialProfile(['--run','QWEN17','--cap=1024','--case=2','--thinking=control']);
  assert.equal(control.thinking,false);
  assert.equal(control.thinkingControl,true);
  const extended=trialProfile(['--run','QWEN17','--cap=1024','--case=24','--thinking=extended']);
  assert.equal(extended.thinking,true);assert.equal(extended.extendedThinking,true);
  assert.throws(()=>trialProfile(['--run','3B','--case=24','--thinking=extended']));
  assert.equal(trialProfile(['--run','3B','--cap=1536','--case=2']).caseIndex,1);
  assert.equal(trialProfile(['--run','3B','--cap=1536','--case=2']).requiredMiB,4000);
  assert.equal(trialProfile(['--run','QWEN17','--cap=1024','--case=2','--thinking=on','--spec=ngram-simple']).speculation,true);
  assert.equal(trialProfile(['--run','QWEN17','--case=2','--spec=ngram-simple']).speculation,true);
  assert.equal(trialProfile(['--run','QWEN17','--cap=1024','--case=12','--threads=4']).threads,4);
  assert.equal(trialProfile(['--run','QWEN17','--cap=1024','--case=12']).threads,2);
});
test('candidate remains pinned and non-thinking without production registration',()=>{
  const source=fs.readFileSync(new URL('../scripts/isolated_9b_trial.mjs',import.meta.url),'utf8');
  assert.match(source,/d2387ca2dbfee2ffabce7120d3770dadca0b293052bc2f0e138fdc940d9bc7b5/);
  assert.match(source,/"enable_thinking":false/);
  assert.match(source,/'--reasoning','off'/);
  assert.match(source,/'--top-p','0.8','--top-k','20','--min-p','0'/);
});
test('profiles reject uncontrolled caps, duplicate flags and arbitrary input',()=>{
  for(const args of [[],['--run','2B'],['--run','--cap=256'],['--run','--cap=2048'],
    ['--run','1B','prompt'],['--run','--cap=1024','1B'],['--run','1B','--cap=1024','extra'],
    ['--run','1B','--case=1'],['--run','QWEN17','--case=0'],['--run','QWEN17','--case=51'],
    ['--run','QWEN17','--case=1','--cap=1024'],['--run','9B','--thinking=on'],
    ['--run','QWEN17','--thinking=on'],['--run','QWEN17','--case=1','--thinking=unbounded'],
    ['--run','3B','--case=2','--thinking=on'],['--run','3B','--case=2','--spec=ngram-simple'],
    ['--run','QWEN17','--case=2','--spec=ngram-mod'],['--run','QWEN17','--spec=ngram-simple'],
    ['--run','QWEN17','--cap=1024','--case=12','--threads=8'],
    ['--run','QWEN17','--case=12','--threads=4'],
    ['--run','3B','--cap=1536','--case=12','--threads=4'],
    ['--run','QWEN17','--cap=1024','--case=12','--thinking=on','--threads=4'],
    ['--run','QWEN17','--cap=1024','--case=12','--spec=ngram-simple','--threads=4']])
    assert.throws(()=>trialProfile(args),/Use --check or --run/);
});
test('public trial explicitly enables info logs but cannot log arbitrary prompts',()=>{
  const source=fs.readFileSync(new URL('../scripts/isolated_9b_trial.mjs',import.meta.url),'utf8');
  assert.match(source,/'--log-verbosity','3'/);
  assert.match(source,/bytes>131072/);
  assert.match(source,/'--no-display-prompt'/);
  assert.match(source,/phase:'launch_recheck'/);
  assert.match(source,/PHYSICAL_HEADROOM_REJECTED/);
  assert.doesNotMatch(source,/'--verbose-prompt'/);
});
test('bounded public output comparison cannot alter other experiment families',()=>{
  const expanded=trialProfile(['--run','QWEN17','--cap=1024','--case=13','--output=256','--threads=4']);
  assert.equal(expanded.outputTokens,256);assert.equal(expanded.requiredMiB,2180);
  assert.equal(trialProfile(['--run','QWEN17','--cap=1024','--case=13','--threads=4']).outputTokens,128);
  for(const args of [
    ['--run','QWEN17','--case=13','--output=256'],
    ['--run','1B','--cap=1024','--output=256'],
    ['--run','3B','--cap=1536','--case=13','--output=256'],
    ['--run','QWEN17','--cap=1024','--case=13','--thinking=on','--output=256'],
    ['--run','QWEN17','--cap=1024','--case=13','--output=512'],
    ['--run','QWEN17','--cap=1024','--case=13','--output=256','--output=256']])assert.throws(()=>trialProfile(args));
});
