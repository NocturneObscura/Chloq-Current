import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {qwen35Profile,qwen35Sampler,qwen35Artifact} from '../scripts/lib/qwen35_profile.mjs';
import * as candidate from '../scripts/lib/qwen35_profile.mjs';
test('developmental pilot admits only the frozen category cases in the explicit extended SSD arm',()=>{
  const cases=[2,7,15,16,24,28,35,39,42,48];
  const args=n=>['--run','QWEN35','--cap=1536',`--case=${n}`,'--thinking=extended','--storage=ssd','--runtime=official-b11200-qwen35-pilot'];
  for(let n=1;n<=50;n++){
    if(!cases.includes(n)){assert.throws(()=>qwen35Profile(args(n)));continue;}
    const profile=qwen35Profile(args(n));
    assert.equal(profile.caseIndex,n-1);assert.equal(profile.officialPilot,true);
    assert.equal(profile.officialDiagnostic,true);assert.equal(profile.extendedThinking,true);
    assert.equal(profile.storage,'SSD');assert.equal(profile.requiredMiB,2692);
  }
  for(const invalid of [args(2).map(x=>x==='--thinking=extended'?'--thinking=bounded':x),
    args(2).filter(x=>x!=='--storage=ssd'),args(2).map(x=>x==='--cap=1536'?'--cap=1024':x)])
    assert.throws(()=>qwen35Profile(invalid));
  const budget=candidate.qwen35PilotBudget(170000);
  assert.equal(budget.maxTokens,512);assert.equal(budget.estimateFits,true);
  assert.ok(budget.timeoutMs>=134900&&budget.timeoutMs<=135000);
  assert.equal(candidate.qwen35PilotBudget(130000).estimateFits,false);
});
test('deeper thinking remains one explicit SSD diagnostic with a finite larger output budget',()=>{
  const args=['--run','QWEN35','--cap=1536','--case=1','--thinking=extended','--storage=ssd','--runtime=official-b11200'];
  const profile=qwen35Profile(args);
  assert.equal(profile.extendedThinking,true);assert.equal(profile.thinking,true);assert.equal(profile.storage,'SSD');
  assert.equal(profile.capMiB,1536);assert.equal(profile.contextTokens,1024);
  const sampler=candidate.qwen35ExtendedThinkingSampler;
  assert.equal(sampler[sampler.indexOf('--reasoning-budget')+1],'256');
  const budget=candidate.qwen35ThinkingBudget(170000,{extended:true});
  assert.equal(budget.maxTokens,512);assert.equal(budget.estimateFits,true);
  assert.ok(budget.timeoutMs<=170000);
  assert.equal(candidate.qwen35ThinkingBudget(100000,{extended:true}).estimateFits,false);
  for(const invalid of [args.filter(x=>x!=='--storage=ssd'),args.map(x=>x==='--case=1'?'--case=2':x),
    args.map(x=>x==='--thinking=extended'?'--thinking=unbounded':x)])assert.throws(()=>qwen35Profile(invalid));
});
test('SSD thinking arm is explicit and never silently replaces the frozen USB arm',()=>{
  const args=['--run','QWEN35','--cap=1536','--case=1','--thinking=bounded','--storage=ssd','--runtime=official-b11200'];
  const profile=qwen35Profile(args);
  assert.equal(profile.storage,'SSD');assert.equal(profile.thinking,true);assert.equal(profile.officialDiagnostic,true);
  assert.equal(profile.requiredMiB,2692);assert.equal(profile.contextTokens,1024);
  assert.equal(qwen35Profile(args.filter(x=>x!=='--storage=ssd')).storage,'USB');
  assert.equal(candidate.qwen35SsdPath,'/home/nocturneobscura/Chloq/models/experimental/qwen3.5-2b-q4-k-m.gguf');
  for(const invalid of [args.map(x=>x==='--storage=ssd'?'--storage=arbitrary':x),
    args.map(x=>x==='--case=1'?'--case=2':x),args.filter(x=>x!=='--thinking=bounded')])
    assert.throws(()=>qwen35Profile(invalid));
});
test('new hybrid-attention candidate is pinned, capped and not arbitrary model input',()=>{
  const p=qwen35Profile(['--run','QWEN35','--cap=1536','--case=1']);
  assert.equal(p.capMiB,1536);assert.equal(p.requiredMiB,2692);assert.equal(p.marginMiB,256);
  assert.equal(p.caseIndex,0);assert.equal(p.outputTokens,256);assert.equal(p.thinking,false);
  assert.equal(p.threads,2);assert.equal(p.speculation,false);
  assert.equal(qwen35Profile(['--check','QWEN35','--cap=1536','--case=50']).caseIndex,49);
  assert.equal(qwen35Artifact.bytes,1396198496);assert.match(qwen35Artifact.sha256,/^[a-f0-9]{64}$/);
  assert.ok(qwen35Sampler.includes('--presence-penalty'));
  for(const args of [[],['--run','QWEN35'],['--run','QWEN35','--cap=1024','--case=1'],
    ['--run','QWEN35','--cap=1536','--case=0'],['--run','QWEN35','--cap=1536','--case=51'],
    ['--run','QWEN35','--cap=1536','--case=1','--thinking=on'],
    ['--run','QWEN35','--cap=1536','--case=1','--threads=4'],
    ['--run','QWEN35','--cap=1536','arbitrary prompt']])assert.throws(()=>qwen35Profile(args));
});
test('bounded thinking is a separate closed arm with an evidence-labelled finite budget',()=>{
  const p=qwen35Profile(['--run','QWEN35','--cap=1536','--case=1','--thinking=bounded','--runtime=official-b11200']);
  assert.equal(p.thinking,true);assert.equal(p.officialDiagnostic,true);
  assert.equal(p.contextTokens,1024);assert.equal(p.capMiB,1536);
  assert.equal(typeof candidate.qwen35ThinkingBudget,'function');
  const budget=candidate.qwen35ThinkingBudget(170000);
  assert.equal(budget.estimateFits,true);assert.ok(budget.timeoutMs<=170000);
  assert.equal(candidate.qwen35ThinkingBudget(20000).estimateFits,false);
  assert.deepEqual(candidate.qwen35ThinkingSampler,['--jinja','--chat-template-kwargs','{"enable_thinking":true}',
    '--reasoning','on','--reasoning-budget','128','--temp','1','--top-p','0.95',
    '--top-k','20','--min-p','0','--presence-penalty','1.5','--repeat-penalty','1']);
  for(const args of [
    ['--run','QWEN35','--cap=1536','--case=2','--thinking=bounded','--runtime=official-b11200'],
    ['--run','QWEN35','--cap=1536','--case=1','--thinking=on','--runtime=official-b11200'],
    ['--run','QWEN35','--cap=1536','--case=1','--thinking=bounded']
  ])assert.throws(()=>qwen35Profile(args));
});
test('candidate check reports the real isolated configuration without launching tensors',()=>{
  const child=spawnSync(process.execPath,['scripts/isolated_9b_trial.mjs','--check','QWEN35',
    '--cap=1536','--case=1','--runtime=official-b11200'],
    {cwd:new URL('../',import.meta.url),encoding:'utf8',timeout:10000,maxBuffer:16384});
  assert.equal(child.error,undefined);
  assert.ok([0,2].includes(child.status));
  const rows=child.stdout.trim().split('\n').map(line=>JSON.parse(line));
  assert.equal(rows.length,1);
  const row=rows[0];
  assert.equal(row.phase,'preflight');assert.equal(row.tier,'QWEN35');
  assert.equal(row.officialDiagnostic,true);assert.equal(row.modelStorage,'USB');
  assert.equal(row.contextTokens,1024);assert.equal(row.maxTokens,256);
  assert.equal(row.capMiB,1536);assert.equal(row.swapCapMiB,0);
  assert.equal(row.requiredMiB,2692);assert.equal(row.seed,17);
  assert.deepEqual(row.sampler,['--jinja','--chat-template-kwargs','{"enable_thinking":false}',
    '--reasoning','off','--temp','1','--top-p','1','--top-k','20','--min-p','0',
    '--presence-penalty','2','--repeat-penalty','1']);
});
test('official candidate diagnostic admits only the first frozen compatibility case',()=>{
  const p=qwen35Profile(['--check','QWEN35','--cap=1536','--case=1','--runtime=official-b11200']);
  assert.equal(p.officialDiagnostic,true);
  assert.equal(p.officialPilot,false);
  assert.equal(p.contextTokens,1024);
  assert.equal(p.requiredMiB,2692);
  for(const args of [
    ['--run','QWEN35','--cap=1536','--case=2','--runtime=official-b11200'],
    ['--run','QWEN35','--cap=1536','--case=1','--runtime=official-b11200-pilot'],
    ['--run','QWEN35','--cap=1024','--case=1','--runtime=official-b11200'],
    ['--run','QWEN35','--cap=1536','--case=1','--runtime=official-b11200','--thinking=on']
  ])assert.throws(()=>qwen35Profile(args));
});
