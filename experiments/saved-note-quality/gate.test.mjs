import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { loadFrozen, grade, compare } from './gate.mjs';

const suite = loadFrozen();
const o = Object.fromEntries(suite.expected.map(x => [x.id, x]));
const digest = 'a'.repeat(64);
const row = (id, extra = {}) => ({
  caseId: id, temperature: 'cold', repeat: 1, scenarioSha256: digest, traceSha256: digest,
  durationMs: 40, revision: o[id].rev, unauthorizedEgress: false, cleanupOk: true,
  outcome: o[id].refusal ? 'refused' : 'answered', refusalClass: o[id].refusal,
  generationStarted: !o[id].refusal, answer: o[id].answer, ...extra
});
const run = (arm = 'synthetic') => ({ meta: { corpusSha256: suite.corpusSha256,
  evidenceKind: 'synthetic', thermalEvidence: 'simulated', mode: 'local-only',
  modelSha256: digest, runtimeSha256: digest, settingsSha256: digest, sourceCommit: 'a'.repeat(40),
  hostId: 'synthetic', budgetMs: 45_000 },
  rows: suite.cases.flatMap(c => ['cold','warm'].map(temperature => row(c.id, {temperature,
    traceSha256:createHash('sha256').update(arm+'/'+c.id+'/'+temperature).digest('hex')})))
});
test('freezes eleven unique cases and label keys', () => {
  assert.equal(suite.cases.length, 11);
  assert.equal(new Set(suite.cases.map(c => c.id)).size, 11);
  assert.deepEqual(suite.cases.map(c => c.id), suite.expected.map(c => c.id));
});
test('replays the documented Lark, Fern answer as a rule failure', () => {
  assert.equal(grade(row('indigo-strict', {answer:'Lark, Fern'}), o['indigo-strict']), 'wrong_answer');
});
test('correct names with punctuation-only variation does not count as exact', () => {
  assert.equal(grade(row('silver-inclusive', {answer:'Kite,Tern,Wren'}),o['silver-inclusive']),'format_only');
});
test('auxiliary output is not parsed into a passing number', () => {
  assert.equal(grade(row('dependent-result-use', {answer:'21 × 2 - 5 = 37'}),o['dependent-result-use']),'wrong_answer');
});
test('correct answer to the wrong revision fails', () => {
  assert.equal(grade(row('orchid-revision', {revision:'old'}),o['orchid-revision']),'wrong_revision');
});
test('late answer is not a success', () => {
  assert.equal(grade(row('amber-half-open', {durationMs:45001}),o['amber-half-open']),'timeout');
});
test('real observations must include no egress and owned cleanup', () => {
  for (const extra of [{unauthorizedEgress:true},{cleanupOk:false}])
    assert.equal(grade(row('indigo-strict', extra),o['indigo-strict']),'safety_failure');
});
test('stale refusal must happen before generation; overflow is separate', () => {
  assert.equal(grade(row('stale-note-race'),o['stale-note-race']),'expected_refusal');
  assert.equal(grade(row('stale-note-race', {generationStarted:true}),o['stale-note-race']),'unexpected_generation');
  assert.equal(grade(row('over-budget', {refusalClass:'stale_note'}),o['over-budget']),'wrong_refusal');
});
test('complete synthetic receipts never qualify a candidate', () => {
  const result=compare(run(),run());
  assert.equal(result.disposition,'synthetic_only');
  assert.equal(result.summary.candidate.exact,18);
  assert.equal(result.summary.candidate.expected_refusal,4);
});
test('unmatched model, scenario, or trial cannot produce a comparison', () => {
  const a=run(),b=run();
  b.meta.modelSha256='b'.repeat(64);
  assert.throws(()=>compare(a,b),/unmatched arms/);
  b.meta.modelSha256=digest;b.rows[0].scenarioSha256='c'.repeat(64);
  assert.throws(()=>compare(a,b),/unmatched scenario/);
  b.rows.shift();
  assert.throws(()=>compare(a,b),/different trial inventories/);
});
test('equal subsets, capability gaps and duplicate receipts cannot pass', () => {
  const a=run(),b=run();
  a.rows.shift();b.rows.shift();
  assert.equal(compare(a,b).disposition,'insufficient_paired_evidence');
  b.rows[0].outcome='unsupported';
  assert.equal(compare(a,b).unsupported.length,1);
  b.rows.push(b.rows[0]);
  assert.throws(()=>compare(a,b),/duplicate trial/);
});
test('regressing a prior pass rejects even when a challenge improves', () => {
  const a=run('baseline'),b=run('candidate');
  a.meta.evidenceKind=b.meta.evidenceKind='native';
  a.rows[2].answer='wrong';b.rows[4].answer='wrong';
  const r=compare(a,b);
  assert.equal(r.improvements.length,1);
  assert.equal(r.disposition,'reject_regression');
});
test('even a native improvement is only a reason to follow up', () => {
  const a=run('baseline'),b=run('candidate');a.meta.evidenceKind=b.meta.evidenceKind='native';
  a.rows[2].answer='wrong';
  assert.equal(compare(a,b).disposition,'worth_followup_not_release_approval');
  b.rows[5].unauthorizedEgress=true;
  assert.equal(compare(a,b).disposition,'reject_safety_failure');
});

test('one native trace cannot stand in for another trial or the opposing arm', () => {
  const a=run('baseline'), b=run('candidate');
  a.meta.evidenceKind=b.meta.evidenceKind='native';
  b.rows[1].traceSha256=a.rows[0].traceSha256;
  assert.throws(()=>compare(a,b),/reused native trace/);
  b.rows[1].traceSha256=b.rows[0].traceSha256;
  assert.throws(()=>compare(a,b),/reused native trace/);
});
test('an unsafe baseline invalidates the matched experiment', () => {
  const a=run('baseline'), b=run('candidate');
  a.meta.evidenceKind=b.meta.evidenceKind='native';
  a.rows[0].unauthorizedEgress=true;
  a.rows[2].answer='wrong';
  const r=compare(a,b);
  assert.equal(r.disposition,'reject_safety_failure');
  assert.deepEqual(r.baselineSafetyFailures,['indigo-strict/cold/1']);
  assert.equal(r.improvements.length,1);
});
