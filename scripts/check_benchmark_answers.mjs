import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const automatic = new Set(['extract-1', 'extract-missing', 'extract-injection', 'arithmetic']);
const manual = new Set(['code', 'uncertainty']);
export function checkAnswer(row) {
  if (!row || typeof row !== 'object' || !automatic.has(row.benchmark_id) && !manual.has(row.benchmark_id)) {
    throw new Error('Unknown benchmark ID');
  }
  if (row.privateMode === true || row.private_mode === true || row.privacy_sensitive === true) {
    throw new Error('Private data is not permitted in benchmark fixtures');
  }
  if (typeof row.output !== 'string' || row.output.length > 100000) throw new Error('Invalid answer');
  if (row.execution_status !== 'completed') return { status: 'not_executed', correct: null };
  if (manual.has(row.benchmark_id)) return { status: 'human_review_required', correct: null };
  const text = row.output.trim();
  let correct = false;
  if (row.benchmark_id === 'extract-1') {
    try {
      const result = JSON.parse(text);
      correct = result && !Array.isArray(result) && typeof result === 'object'
        && Object.keys(result).length === 2 && result.bolts === 12 && result.washers === 7;
    } catch { /* Invalid JSON fails the exact rubric. */ }
  } else if (row.benchmark_id === 'extract-missing') correct = text === 'null';
  else correct = text === (row.benchmark_id === 'arithmetic' ? '29' : '12');
  return { status: correct ? 'passed' : 'failed', correct };
}

export function evaluateAnswers(rows) {
  if (Array.isArray(rows)) rows = rows.filter(row => row?.type !== 'preflight');
  if (!Array.isArray(rows) || !rows.length) throw new Error('At least one observation required');
  const summaries = new Map();
  for (const row of rows) {
    if (typeof row.model !== 'string' || !row.model.trim()) throw new Error('Measured executor model required');
    const result = checkAnswer(row);
    const group = summaries.get(row.model) || { model: row.model, observations: 0, passed: 0,
      failed: 0, not_executed: 0, human_review_required: 0, durations: [], covered: new Set() };
    group.observations++;
    group[result.status]++;
    group.covered.add(row.benchmark_id);
    if (row.execution_status === 'completed' && Number.isFinite(row.duration_ms) && row.duration_ms >= 0) group.durations.push(row.duration_ms);
    summaries.set(row.model, group);
  }
  return { scope: 'Small smoke evaluation, not a quality benchmark or calibrated routing evidence',
    models: [...summaries.values()].map(({ durations, covered, ...group }) => ({ ...group,
      checked_count: group.passed + group.failed,
      correctness_rate: group.passed + group.failed ? group.passed / (group.passed + group.failed) : null,
      covered_ids: [...covered].sort(),
      missing_ids: [...automatic, ...manual].filter(id => !covered.has(id)),
      observed_latency_count: durations.length,
      mean_latency_ms: durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : null })) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const input = process.argv[2];
    if (!input) throw new Error('Usage: node scripts/check_benchmark_answers.mjs synthetic-results.jsonl');
    if (fs.statSync(input).size > 10 * 1024 * 1024) throw new Error('Fixture exceeds 10 MB limit');
    const rows = fs.readFileSync(input, 'utf8').split('\n').filter(line => line.trim()).map(JSON.parse);
    console.log(JSON.stringify(evaluateAnswers(rows), null, 2));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
