import test from 'node:test';
import assert from 'node:assert/strict';
import { assessCalibrationReadiness } from '../scripts/calibration_readiness.mjs';
import { summarizeSamples } from '../scripts/local_smoke.mjs';
test('sampled measurements exclude invalid readings and never claim true peaks', () => {
  const summary = summarizeSamples([{ ram_available_mb: 4000, ram_total_mb: 8000, cpu_temp_celsius: 50 },
    { ram_available_mb: 3500, ram_total_mb: 8000, cpu_temp_celsius: 60 }, { ram_available_mb: Infinity, cpu_temp_celsius: null }]);
  assert.equal(summary.minimum_observed_available_mb, 3500);
  assert.equal(summary.maximum_observed_host_used_mb, 4500);
  assert.equal(summary.maximum_observed_temperature_c, 60);
  assert.equal(summarizeSamples([{}]).maximum_observed_temperature_c, null);
  assert.match(summary.scope, /not true peaks/);
});
test('calibration refuses toy or fabricated evidence and leaves parameters unchanged', () => {
  const row = { benchmark_id: 'arithmetic', model: 'test', output: '29', execution_status: 'completed', duration_ms: 500,
    before: { cpu_usage_percent: 20, cpu_temp_celsius: 50, ram_available_mb: 5000, ram_total_mb: 8000 } };
  assert.equal(assessCalibrationReadiness([row]).usable_observations, 0);
  const report = assessCalibrationReadiness([{ ...row, measurement_provenance: 'live_backend' }]);
  assert.equal(report.usable_observations, 1);
  assert.equal(report.calibrated, false);
  assert.equal(report.parameters_changed, false);
});
