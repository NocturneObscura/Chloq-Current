/**
 * Standalone verification for FIX 7 (rule ordering) and FIX 8 (minFreeRamPercent clamping).
 * Run with: node verify_fix7_fix8.mjs
 */

// ── FIX 7 verification: routing rule ordering ────────────────────────────────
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

// This mirrors the FIXED rule ordering from routingAlgorithm.js
function routeTask(task, localRatio, hasImage = false) {
  const stableRatio = applyHysteresis(localRatio);
  
  // RULE 1: Image → cloud
  if (hasImage) return "cloud";
  
  // RULE 2: High complexity → cloud
  if (task.complexity > complexityHighThreshold) return "cloud";
  
  // RULE 3: Cloud-forced reasoning types (FIX 7: BEFORE web check)
  if (CLOUD_FORCED_REASONING_TYPES.includes(task.reasoning_type)) return "cloud";
  
  // RULE 3b: hub_hint cloud
  if (task.hub_hint === 'cloud') return "cloud";
  
  // RULE 4: Web-augmented (only reached if NOT cloud-forced)
  if (task.needs_web && stableRatio >= LOCAL_RATIO_HARD_FLOOR) return "local";
  
  // RULE 5: Simple tasks
  if (task.complexity < complexityLowThreshold) {
    return stableRatio >= LOCAL_RATIO_HARD_FLOOR ? "local" : "cloud";
  }
  
  // RULE 6: Mid-range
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

console.log('\n=== FIX 7: Rule Ordering (cloud-forced types before web check) ===');

// Reset hysteresis
lastEffectiveRatio = null;

// THE KEY TEST: needs_web + complex_math should route CLOUD
const r1 = routeTask({ complexity: 50, reasoning_type: 'complex_math', needs_web: true }, 0.5);
assert(r1 === 'cloud', 'needs_web=true + complex_math → CLOUD (not local)');

// needs_web + current_events → CLOUD
lastEffectiveRatio = null;
const r2 = routeTask({ complexity: 50, reasoning_type: 'current_events', needs_web: true }, 0.5);
assert(r2 === 'cloud', 'needs_web=true + current_events → CLOUD (not local)');

// needs_web + prediction → CLOUD
lastEffectiveRatio = null;
const r3 = routeTask({ complexity: 50, reasoning_type: 'prediction', needs_web: true }, 0.5);
assert(r3 === 'cloud', 'needs_web=true + prediction → CLOUD (not local)');

// needs_web + general → LOCAL (non-cloud-forced type still routes local)
lastEffectiveRatio = null;
const r4 = routeTask({ complexity: 50, reasoning_type: 'general', needs_web: true }, 0.5);
assert(r4 === 'local', 'needs_web=true + general → LOCAL (web-aug still works for safe types)');

// needs_web + hub_hint cloud → CLOUD
lastEffectiveRatio = null;
const r5 = routeTask({ complexity: 50, reasoning_type: 'general', needs_web: true, hub_hint: 'cloud' }, 0.5);
assert(r5 === 'cloud', 'needs_web=true + hub_hint=cloud → CLOUD');

// Non-web complex_math → still CLOUD (not just web tasks)
lastEffectiveRatio = null;
const r6 = routeTask({ complexity: 50, reasoning_type: 'complex_math', needs_web: false }, 0.5);
assert(r6 === 'cloud', 'no web + complex_math → CLOUD (unchanged)');

// Non-web general → still LOCAL
lastEffectiveRatio = null;
const r7 = routeTask({ complexity: 50, reasoning_type: 'general', needs_web: false }, 0.5);
assert(r7 === 'local', 'no web + general → LOCAL (unchanged)');


console.log('\n=== FIX 8: Server-side minFreeRamPercent clamping ===');

// Simulate the clamping logic from server.js (IIFE version)
function clampMinFreeRam(value) {
  if (value === undefined) return undefined;
  const parsed = parseInt(value, 10);
  if (Number.isNaN(parsed)) return 20;
  return Math.max(5, Math.min(50, parsed));
}

assert(clampMinFreeRam(20) === 20, 'Normal value (20) → 20');
assert(clampMinFreeRam(5) === 5, 'Lower bound (5) → 5');
assert(clampMinFreeRam(50) === 50, 'Upper bound (50) → 50');
assert(clampMinFreeRam(0) === 5, 'Below lower bound (0) → clamped to 5');
assert(clampMinFreeRam(-10) === 5, 'Negative (-10) → clamped to 5');
assert(clampMinFreeRam(100) === 50, 'Above upper bound (100) → clamped to 50');
assert(clampMinFreeRam(999) === 50, 'Way above (999) → clamped to 50');
assert(clampMinFreeRam('abc') === 20, 'Non-numeric string → fallback to 20');
assert(clampMinFreeRam(undefined) === undefined, 'undefined → undefined (no override)');

console.log(`\n=== RESULTS: ${pass} passed, ${fail} failed ===\n`);
process.exit(fail > 0 ? 1 : 0);
