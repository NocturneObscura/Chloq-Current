import assert from 'node:assert/strict';
import fs from 'node:fs';
import { getSystemMetrics, calculateVector } from './backend/hardwareVector.js';

const metrics = await getSystemMetrics();
assert.match(metrics.observed_at, /^\d{4}-\d{2}-\d{2}T/);
assert.ok(metrics.metric_sources && typeof metrics.metric_sources === 'object');
assert.ok(metrics.cpu_usage_percent == null || (metrics.cpu_usage_percent >= 0 && metrics.cpu_usage_percent <= 100));
if (metrics.metric_sources.memory.status === 'measured') {
  assert.ok(Number.isFinite(metrics.ram_total_mb) && metrics.ram_total_mb >= 0);
  assert.ok(Number.isFinite(metrics.ram_available_mb) &&
    metrics.ram_available_mb >= 0 && metrics.ram_available_mb <= metrics.ram_total_mb);
} else {
  assert.equal(metrics.metric_sources.memory.status, 'unavailable');
  assert.equal(metrics.ram_available_mb, null, 'unverified RAM must not be used for local admission');
  assert.equal(metrics.ram_total_mb, null);
  assert.equal(metrics.ram_used_percent, null);
}
assert.equal(metrics.ram_free_mb, metrics.ram_available_mb, 'compatibility field must represent available memory');

if (process.platform === 'linux') {
  const meminfo = fs.readFileSync('/proc/meminfo', 'utf8');
  const expected = Number(meminfo.match(/^MemAvailable:\s+(\d+) kB$/m)?.[1]) / 1024;
  assert.ok(Number.isFinite(expected) && Number.isFinite(metrics.host_ram_available_mb)
    && Math.abs(metrics.host_ram_available_mb - expected) < 128,
    'host RAM must track /proc/meminfo MemAvailable');
  if (metrics.metric_sources.memory.status === 'measured') {
    assert.ok(metrics.ram_available_mb <= metrics.host_ram_available_mb, 'constraints may only reduce available RAM');
    assert.ok(metrics.ram_total_mb <= metrics.host_ram_total_mb, 'constraints may only reduce total RAM');
    if (metrics.memory_constraints.limitMb !== null) assert.ok(metrics.ram_total_mb <= metrics.memory_constraints.limitMb);
  }
  assert.equal(metrics.metric_sources.host_memory.origin, '/proc/meminfo MemAvailable');
  assert.equal(metrics.metric_sources.memory.origin, 'Linux host memory bounded by visible cgroup v2');
  assert.notEqual(metrics.metric_sources.cpu_temperature.status, 'fallback');
  assert.notEqual(metrics.metric_sources.battery.status, 'fallback');
}

for (const item of Object.values(metrics.metric_sources)) {
  assert.ok(['measured', 'unavailable'].includes(item.status), `invalid source state: ${item.status}`);
  assert.ok(item.origin);
}

const vector = calculateVector(metrics, 50);
assert.ok(vector.ratio.local >= 0 && vector.ratio.local <= 0.9);
assert.equal(Number((vector.ratio.local + vector.ratio.cloud).toFixed(2)), 1);
assert.ok(vector.input_quality);
console.log('Hardware authenticity checks passed.');
