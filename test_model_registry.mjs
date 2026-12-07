import assert from 'node:assert/strict';
import { preferredTierForTask, getModelStatus, selectAvailableModel, modelMemoryAdmission } from './backend/modelRegistry.js';
import { CapacityLedger } from './backend/capacityLedger.js';
import { assessWithLaya } from './backend/laya.js';

assert.equal(preferredTierForTask({ complexity: 20, reasoning_type: 'summarization' }), '3B');
assert.equal(preferredTierForTask({ complexity: 55, reasoning_type: 'analysis' }), '7B');
assert.equal(preferredTierForTask({ complexity: 95, reasoning_type: 'complex_reasoning' }), '9B');
assert.equal(preferredTierForTask({ complexity: 45, reasoning_type: 'general' }), '4B');
assert.equal(preferredTierForTask({ complexity: 78, reasoning_type: 'complex_reasoning' }), '8B');

const status = getModelStatus();
assert.deepEqual(Object.keys(status.tiers), ['1B', '3B', '4B', '7B', '8B', '9B']);
assert.ok(['ready', 'downloading', 'missing'].includes(status.tiers['3B'].state));

const laya = assessWithLaya({ description: 'Research sources about batteries', complexity: 35, reasoning_type: 'research_lookup' }, { ram_available_mb: 5000, ram_total_mb: 7168, cpu_usage_percent: 20 });
assert.equal(laya.mode, 'shadow');
assert.equal(laya.preferred_tier, '3B');
assert.equal(laya.expert_profile, 'evidence_scout');
assert.equal(laya.controls_routing, false);

const gated = selectAvailableModel({ complexity: 99, reasoning_type: 'complex_reasoning' }, { ram_available_mb: 9000 }, { allow9B: false });
assert.notEqual(gated.selectedTier, '9B', '9B must require explicit opt-in');

const boosted3B = modelMemoryAdmission('3B', status.tiers['3B'], { ram_available_mb: 2800, swap_free_mb: 6000 });
assert.equal(boosted3B.admitted, false, 'free zram must not substitute for physical RAM');
assert.equal(boosted3B.safeSwapMb, 0);
const guarded7B = modelMemoryAdmission('7B', status.tiers['7B'], { ram_available_mb: 2800, swap_free_mb: 6000 });
assert.equal(guarded7B.admitted, false, 'large tiers must not consume swap boost');
assert.equal(guarded7B.safeSwapMb, 0);

const ledger = new CapacityLedger();
assert.equal(ledger.reserve('a', 2000, 5000), true);
assert.equal(ledger.reserve('a', 1000, 5000), false, 'duplicate reservation must fail');
assert.equal(ledger.reserve('b', 2200, 5000), false, 'OS reserve and prior reservation must be honored');
assert.equal(ledger.reserve('b', 2000, 5000), true);
assert.equal(ledger.reservedRamMb, 4000);
assert.equal(ledger.release('a'), true);
assert.equal(ledger.reservedRamMb, 2000);

console.log('Model registry and capacity ledger tests passed.');
