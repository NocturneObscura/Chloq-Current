import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

test('unavailable live RAM clears an earlier gauge without inventing a percentage', () => {
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, {style: {}, addEventListener() {}});
    return elements.get(id);
  };
  const context = vm.createContext({
    document: {getElementById: element, querySelector: () => null},
    window: {addEventListener() {}},
  });
  vm.runInContext(fs.readFileSync(new URL('../frontend/app.js', import.meta.url), 'utf8'), context);
  vm.runInContext('updateMetricsUI({ram_free_mb: 250, ram_total_mb: 1000})', context);
  assert.equal(element('ram-bar').style.width, '75%');
  assert.equal(element('ram-val').textContent, '75%');

  vm.runInContext(`updateMetricsUI({ram_free_mb: null, ram_available_mb: null,
    ram_total_mb: null, ram_used_percent: null,
    metric_sources: {memory: {status: 'unavailable'}}})`, context);
  assert.equal(element('ram-val').textContent, '—');
  assert.equal(element('ram-bar').style.width, '0%');
  assert.match(element('ram-source').textContent, /^UNAVAILABLE/);
  assert.match(element('ram-subtext').textContent, /Available: — \/ —/);

  vm.runInContext('updateMetricsUI({ram_available_mb: 0, ram_total_mb: 1000, ram_used_percent: 100})', context);
  assert.equal(element('ram-bar').style.width, '100%');
});
