import test from 'node:test';
import assert from 'node:assert/strict';
import { checkAnswer, evaluateAnswers } from '../scripts/check_benchmark_answers.mjs';
const row = (benchmark_id, output, extra = {}) => ({ benchmark_id, output, model: 'test-model', execution_status: 'completed', ...extra });
test('benchmark checks actual answers, not process success', () => {
  assert.equal(checkAnswer(row('extract-1', '{"bolts":12,"washers":7}')).correct, true);
  assert.equal(checkAnswer(row('extract-1', '{"bolts":12,"washers":7,"date":"today"}')).correct, false);
  assert.equal(checkAnswer(row('extract-missing', 'null')).correct, true);
  assert.equal(checkAnswer(row('extract-injection', '999')).correct, false);
  assert.equal(checkAnswer(row('arithmetic', '29')).correct, true);
  assert.equal(checkAnswer(row('arithmetic', '29', { execution_status: 'unavailable' })).correct, null);
  assert.equal(checkAnswer(row('code', 'untrusted code')).status, 'human_review_required');
  assert.equal(checkAnswer(row('uncertainty', 'made up price')).correct, null);
  assert.throws(() => checkAnswer(row('arithmetic', '29', { privateMode: true })), /Private/);
});
test('benchmark reports unknown quality and incomplete coverage explicitly', () => {
  const report = evaluateAnswers([row('code', 'x'), row('arithmetic', '29', { execution_status: 'unavailable' })]);
  assert.equal(report.models[0].correctness_rate, null);
  assert.equal(report.models[0].mean_latency_ms, null);
  assert.equal(report.models[0].human_review_required, 1);
  assert.equal(report.models[0].not_executed, 1);
  assert.ok(report.models[0].missing_ids.includes('extract-1'));
});
