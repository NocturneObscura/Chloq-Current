import test from 'node:test';
import assert from 'node:assert/strict';
import {trialProfile} from '../scripts/lib/trial_profile.mjs';
import {plannerCases} from './fixtures/planner-cases.mjs';
import {publicPlannerFixtureOutput} from '../scripts/lib/trial_answer.mjs';
import {plannerSchema} from '../scripts/lib/planner_schema.mjs';
test('schema arm is isolated to fixed no-repack 1536 planner cases',()=>{
  const args=['--run','QWEN17','--cap=1536','--planner-case=1','--repack=off','--schema=on'];
  assert.equal(trialProfile(args).plannerSchemaEnabled,true);
  assert.equal(trialProfile(args.map(x=>x==='--schema=on'?'--schema=grammar':x)).plannerGrammarEnabled,true);
  assert.equal(plannerSchema.properties.tasks.maxItems,3);
  for(const invalid of [args.filter(x=>x!=='--repack=off'),
    args.map(x=>x==='--cap=1536'?'--cap=1024':x),
    args.map(x=>x==='--planner-case=1'?'--case=1':x),
    [...args,'--schema=on']])assert.throws(()=>trialProfile(invalid));
});
test('planner pilot is a closed six-case public Qwen diagnostic',()=>{
  assert.equal(plannerCases.length,6);
  for(let i=1;i<=6;i++) {
    const p=trialProfile(['--run','QWEN17','--cap=1024',`--planner-case=${i}`]);
    assert.equal(p.plannerCaseIndex,i-1);assert.equal(p.outputTokens,256);
    assert.equal(p.requiredMiB,2180);assert.equal(p.caseIndex,null);
  }
  for(const args of [
    ['--run','3B','--cap=1024','--planner-case=1'],
    ['--run','QWEN17','--cap=768','--planner-case=1'],
    ['--run','QWEN17','--cap=1024','--planner-case=7'],
    ['--run','QWEN17','--cap=1024','--planner-case=1','--thinking=on']
  ]) assert.throws(()=>trialProfile(args));
  const p=trialProfile(['--run','QWEN17','--cap=1536','--planner-case=1','--repack=off']);
  assert.equal(p.requiredMiB,2692);assert.equal(p.repackDisabled,true);
});
test('planner output requires complete JSON and normal CLI completion',()=>{
  const prefix='> Plan the request; do not answer it. ... (truncated)\n';
  const body='{"tasks":[]}';
  const tail='\n[ Prompt: 12.0 t/s | Generation: 10.0 t/s ]\nExiting...\n';
  assert.equal(publicPlannerFixtureOutput(prefix+body+tail),body);
  for(const value of [prefix+body,prefix+'{'+tail,prefix+'{"answer":3}'+tail,prefix+prefix+body+tail])
    assert.equal(publicPlannerFixtureOutput(value),null);
});
