import test from 'node:test';
import assert from 'node:assert/strict';
import {laptopReasoningCases,caseSetStatus} from './fixtures/laptop-reasoning-cases.mjs';
test('candidate includes fifty unique public prompts across ten balanced categories',()=>{
  assert.equal(laptopReasoningCases.length,50);
  assert.equal(new Set(laptopReasoningCases.map(x=>x.id)).size,50);
  assert.equal(new Set(laptopReasoningCases.map(x=>x.prompt)).size,50);
  const counts={};for(const row of laptopReasoningCases){
    counts[row.category]=(counts[row.category]??0)+1;
    assert.ok(row.prompt.length>0&&row.rubric.length>0);
    assert.equal(row.scoring,'human_review');
    assert.equal(row.status,'candidate_exploratory');
  }
  assert.equal(Object.keys(counts).length,10);
  assert.ok(Object.values(counts).every(n=>n===5));
  assert.equal(caseSetStatus.executed,null);assert.equal(caseSetStatus.frozen,false);
  assert.match(caseSetStatus.executionEvidence,/qwen17-exploratory-50/);
});
