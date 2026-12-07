import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { calculateHardwareCapacity } from '../backend/hardwareVector.js';
import { checkAnswer } from './check_benchmark_answers.mjs';

export function assessCalibrationReadiness(rows) {
  const issues = new Set();
  const usable = [];
  const tasks = new Set(), models = new Set();
  let blocked = 0;
  for (const row of rows) {
    if (row?.type === 'preflight') { if (!row.runnable_now) blocked++; continue; }
    if (row?.measurement_provenance !== 'live_backend') { issues.add('Non-live or unidentified measurement provenance'); continue; }
    let verdict;
    try { verdict = checkAnswer(row); } catch { issues.add('Invalid benchmark observation'); continue; }
    if (verdict.correct === null) { issues.add('Failed execution or quality awaiting human review'); continue; }
    if (!Number.isFinite(row.duration_ms) || row.duration_ms <= 0 || typeof row.model !== 'string' || !row.model.trim() || row.model === 'none') {
      issues.add('Missing measured latency or executor'); continue;
    }
    const capacity = calculateHardwareCapacity(row.before && typeof row.before === 'object' ? row.before : {});
    if (Object.values(capacity.input_quality).some(value => value !== 'measured')) {
      issues.add('Missing or invalid decision-time hardware'); continue;
    }
    tasks.add(row.benchmark_id); models.add(row.model);
    usable.push({ benchmark_id: row.benchmark_id, model: row.model, hardware_score: capacity.score,
      duration_ms: row.duration_ms, correct: verdict.correct });
  }
  // No fit on the six-prompt smoke set. It lacks a representative held-out set,
  // task/hardware coverage and meaningful counterfactual measurements.
  issues.add('A six-prompt smoke set is insufficient for representative held-out calibration');
  if (models.size < 2) issues.add('No measured paired local/cloud comparison');
  if (!usable.length) issues.add('No usable measured quality/latency observations');
  return { calibrated: false, parameters_changed: false, usable_observations: usable.length,
    distinct_tasks: tasks.size, distinct_models: models.size, blocked_preflights: blocked,
    blockers: [...issues], observations: usable,
    next: 'Collect repeated real paired results, human-scored tasks and separate task/hardware held-out groups before tuning parameters' };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const file = process.argv[2];
    if (!file) throw new Error('Usage: node scripts/calibration_readiness.mjs results.jsonl');
    if (fs.statSync(file).size > 10 * 1024 * 1024) throw new Error('Input exceeds 10 MB');
    const rows = fs.readFileSync(file, 'utf8').split('\n').filter(line => line.trim()).map(JSON.parse);
    console.log(JSON.stringify(assessCalibrationReadiness(rows), null, 2));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
