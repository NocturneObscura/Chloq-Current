/**
 * Standalone verification for Part A fixes.
 * Tests FIX 1 (local-first routing + hysteresis), FIX 5 (dynamic RAM headroom).
 * Run with: node verify_fixes.mjs
 */

// ── FIX 1 verification: routing logic ──────────────────────────────────────
// Inline the routing logic to test without module imports
const HYSTERESIS_BAND = 0.15;
let lastEffectiveRatio = null;

function applyHysteresis(rawRatio) {
  if (lastEffectiveRatio === null) {
    lastEffectiveRatio = rawRatio;
    return rawRatio;
  }
  const delta = Math.abs(rawRatio - lastEffectiveRatio);
  if (delta > HYSTERESIS_BAND) {
    lastEffectiveRatio = rawRatio;
    return rawRatio;
  }
  return lastEffectiveRatio;
}

const CLOUD_FORCED_REASONING_TYPES = ['current_events', 'prediction', 'complex_math'];
const LOCAL_RATIO_HARD_FLOOR = 0.10;
const complexityHighThreshold = 80;
const complexityLowThreshold = 30;

function routeTask(task, localRatio, hasImage = false) {
  const stableRatio = applyHysteresis(localRatio);
  if (hasImage) return "cloud";
  if (task.complexity > complexityHighThreshold) return "cloud";
  if (task.needs_web && stableRatio >= LOCAL_RATIO_HARD_FLOOR) return "local";
  if (task.complexity < complexityLowThreshold) {
    return stableRatio >= LOCAL_RATIO_HARD_FLOOR ? "local" : "cloud";
  }
  if (CLOUD_FORCED_REASONING_TYPES.includes(task.reasoning_type)) return "cloud";
  if (task.hub_hint === 'cloud') return "cloud";
  if (stableRatio < LOCAL_RATIO_HARD_FLOOR) return "cloud";
  return "local";
}

let pass = 0;
let fail = 0;

function assert(condition, label) {
  if (condition) {
    console.log(`  ✓ ${label}`);
    pass++;
  } else {
    console.log(`  ✗ FAIL: ${label}`);
    fail++;
  }
}

console.log('\n=== FIX 1: Local-First Routing ===');

// Reset hysteresis state
lastEffectiveRatio = null;

// Test 1: Mid-complexity general task should route LOCAL (no more coin flip)
const r1 = routeTask({ complexity: 50, reasoning_type: 'general' }, 0.5);
assert(r1 === 'local', 'Mid-complexity general task routes LOCAL (no coin flip)');

// Test 2: Same task, same ratio — should still route LOCAL consistently
const r2 = routeTask({ complexity: 50, reasoning_type: 'general' }, 0.5);
assert(r2 === 'local', 'Identical repeat routes LOCAL (deterministic)');

// Test 3: Cloud-forced reasoning type
const r3 = routeTask({ complexity: 50, reasoning_type: 'complex_math' }, 0.5);
assert(r3 === 'cloud', 'complex_math routes CLOUD regardless of ratio');

const r3b = routeTask({ complexity: 50, reasoning_type: 'prediction' }, 0.5);
assert(r3b === 'cloud', 'prediction routes CLOUD regardless of ratio');

const r3c = routeTask({ complexity: 50, reasoning_type: 'current_events' }, 0.5);
assert(r3c === 'cloud', 'current_events routes CLOUD regardless of ratio');

// Test 4: High complexity → cloud
const r4 = routeTask({ complexity: 90, reasoning_type: 'general' }, 0.8);
assert(r4 === 'cloud', 'High complexity (90) routes CLOUD');

// Test 5: Low complexity → local when headroom available
const r5 = routeTask({ complexity: 15, reasoning_type: 'formatting' }, 0.5);
assert(r5 === 'local', 'Low complexity routes LOCAL with good headroom');

// Test 6: Low complexity → cloud when hardware exhausted
lastEffectiveRatio = null;
const r6 = routeTask({ complexity: 15, reasoning_type: 'formatting' }, 0.05);
assert(r6 === 'cloud', 'Low complexity routes CLOUD when ratio below floor');

// Test 7: Image forces cloud
lastEffectiveRatio = null;
const r7 = routeTask({ complexity: 10, reasoning_type: 'general' }, 0.9, true);
assert(r7 === 'cloud', 'Image attached forces CLOUD');

// Test 8: hub_hint cloud
lastEffectiveRatio = null;
const r8 = routeTask({ complexity: 50, reasoning_type: 'general', hub_hint: 'cloud' }, 0.5);
assert(r8 === 'cloud', 'hub_hint=cloud forces CLOUD');

// Test 9: Web tasks route local with sufficient headroom
lastEffectiveRatio = null;
const r9 = routeTask({ complexity: 50, reasoning_type: 'general', needs_web: true }, 0.5);
assert(r9 === 'local', 'Web-augmented task routes LOCAL with headroom');

console.log('\n=== FIX 1: Hysteresis ===');

// Test 10: Hysteresis — small jitter should NOT flip the effective ratio
lastEffectiveRatio = null;
const h1 = applyHysteresis(0.50);
assert(h1 === 0.50, 'First call: ratio set to 0.50');

const h2 = applyHysteresis(0.55); // 0.05 delta, within 0.15 band
assert(h2 === 0.50, 'Small jitter (0.05): ratio stays at 0.50');

const h3 = applyHysteresis(0.45); // 0.05 delta from 0.50
assert(h3 === 0.50, 'Small jitter (0.05 other dir): ratio stays at 0.50');

const h4 = applyHysteresis(0.30); // 0.20 delta from 0.50, exceeds 0.15 band
assert(h4 === 0.30, 'Large change (0.20): ratio updates to 0.30');

const h5 = applyHysteresis(0.35); // 0.05 delta from 0.30
assert(h5 === 0.30, 'Small jitter from new baseline: ratio stays at 0.30');


console.log('\n=== FIX 5: Dynamic RAM Headroom ===');

// Inline the headroom logic
function testHeadroom(localRatio, metrics, overrideMinFree) {
  const defaultMaxRatio = 0.70;
  const cpuLoadThreshold = 60;
  const highCpuMaxRatio = 0.50;
  let maxAllowedRatio = defaultMaxRatio;
  
  if (metrics.cpu_usage_percent > cpuLoadThreshold) {
    maxAllowedRatio = Math.min(maxAllowedRatio, highCpuMaxRatio);
  }
  
  const effectiveMinFree = overrideMinFree ?? 20;
  const currentFreeRamPercent = (metrics.ram_free_mb / metrics.ram_total_mb) * 100;
  const comfortablePoint = effectiveMinFree + 20;
  
  if (currentFreeRamPercent <= effectiveMinFree) {
    maxAllowedRatio = Math.min(maxAllowedRatio, 0.05);
  } else if (currentFreeRamPercent < comfortablePoint) {
    const t = (currentFreeRamPercent - effectiveMinFree) / 20;
    const scaledRatio = 0.05 + t * (defaultMaxRatio - 0.05);
    maxAllowedRatio = Math.min(maxAllowedRatio, scaledRatio);
  }
  
  return Math.min(localRatio, maxAllowedRatio);
}

// Test 11: RAM above comfortable point (50% free, 20% reserve) — no cap from RAM
const hr1 = testHeadroom(0.70, { cpu_usage_percent: 30, ram_free_mb: 4096, ram_total_mb: 8192 }, 20);
assert(hr1 === 0.70, 'RAM 50% free, 20% reserve: ratio stays at 0.70 (no RAM cap)');

// Test 12: RAM at user's floor (20% free, 20% reserve) — cap to 0.05
const hr2 = testHeadroom(0.70, { cpu_usage_percent: 30, ram_free_mb: 1638, ram_total_mb: 8192 }, 20);
assert(hr2 === 0.05, 'RAM at floor (20% free, 20% reserve): ratio capped to 0.05');

// Test 13: RAM below user's floor (10% free, 20% reserve) — cap to 0.05
const hr3 = testHeadroom(0.70, { cpu_usage_percent: 30, ram_free_mb: 819, ram_total_mb: 8192 }, 20);
assert(hr3 === 0.05, 'RAM below floor (10% free, 20% reserve): ratio capped to 0.05');

// Test 14: RAM in scaling zone (30% free, 20% reserve) — partially scaled
const hr4 = testHeadroom(0.70, { cpu_usage_percent: 30, ram_free_mb: 2458, ram_total_mb: 8192 }, 20);
// 30% free, floor=20%, comfortable=40%. t=(30-20)/20 = 0.5. scaled = 0.05 + 0.5*0.65 = 0.375
assert(Math.abs(hr4 - 0.375) < 0.01, `RAM 30% free, scaling zone: ratio ~0.375 (got ${hr4.toFixed(3)})`);

// Test 15: CPU cap still works alongside RAM cap (most restrictive wins)
const hr5 = testHeadroom(0.70, { cpu_usage_percent: 80, ram_free_mb: 4096, ram_total_mb: 8192 }, 20);
assert(hr5 === 0.50, 'High CPU + good RAM: CPU cap (0.50) wins');

// Test 16: User sets higher reserve (40%) — free RAM at 30% should near-cap
const hr6 = testHeadroom(0.70, { cpu_usage_percent: 30, ram_free_mb: 2458, ram_total_mb: 8192 }, 40);
// 30% free, floor=40%. 30 <= 40 → cap to 0.05
assert(hr6 === 0.05, 'User sets 40% reserve, only 30% free: capped to 0.05');


console.log(`\n=== RESULTS: ${pass} passed, ${fail} failed ===\n`);
process.exit(fail > 0 ? 1 : 0);
