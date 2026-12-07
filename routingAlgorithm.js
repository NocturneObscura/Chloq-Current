import { getConfig } from './config.js';

const config = getConfig();

const complexityHighThreshold = config.routing?.complexityHighThreshold ?? 80;
const complexityLowThreshold = config.routing?.complexityLowThreshold ?? 30;

// ── Hysteresis state ──────────────────────────────────────────────────────────
// Stores the last localRatio value used for routing decisions.
// Only ratio changes greater than HYSTERESIS_BAND from the last value will
// update the effective ratio. This prevents small, transient hardware jitter
// (e.g. a background process briefly spiking CPU by 5%) from flipping routing
// decisions between requests. Without this, identical prompts sent seconds
// apart could route differently just because CPU ticked from 58% to 62%.
const HYSTERESIS_BAND = 0.15;
let lastEffectiveRatio = null;

/**
 * Applies hysteresis to localRatio so small hardware fluctuations
 * don't flip routing decisions between requests.
 * @param {number} rawRatio The freshly computed localRatio (0.0–1.0)
 * @returns {number} The stabilized effective ratio
 */
function applyHysteresis(rawRatio) {
  if (lastEffectiveRatio === null) {
    // First call — no prior value, accept as-is
    lastEffectiveRatio = rawRatio;
    return rawRatio;
  }

  const delta = Math.abs(rawRatio - lastEffectiveRatio);
  if (delta > HYSTERESIS_BAND) {
    // Significant change — update the effective ratio
    lastEffectiveRatio = rawRatio;
    return rawRatio;
  }

  // Change is within jitter band — keep the previous stable value
  return lastEffectiveRatio;
}

// Hard floor: if localRatio drops below this, hardware is genuinely too
// constrained for ANY local execution (RAM near-exhausted, CPU pegged, etc.)
const LOCAL_RATIO_HARD_FLOOR = 0.10;

// Reasoning types that MUST route to cloud regardless of local-first default
// (local models are known-bad at these — confirmed architectural decision)
const CLOUD_FORCED_REASONING_TYPES = ['current_events', 'prediction', 'complex_math'];

/**
 * Routes a single task based on complexity, local routing ratio, web augmentation,
 * and whether the user attached an image.
 * 
 * LOCAL-FIRST POLICY (FIX 1):
 * Default is local unless one of these explicit cloud overrides applies:
 *   - Image attached (Ollama can't process images)
 *   - hub_hint === 'cloud' from decomposer
 *   - reasoning_type in CLOUD_FORCED_REASONING_TYPES
 *   - complexity > complexityHighThreshold (default 80)
 *   - localRatio below hard floor (hardware genuinely too constrained)
 * The old probabilistic coin-flip (Rule 5) has been removed entirely.
 */
export function routeTask(task, localRatio, hasImage = false) {
  // Apply hysteresis to stabilize the ratio against hardware jitter
  const stableRatio = applyHysteresis(localRatio);

  // ── RULE 1: Image attached → FORCE cloud (Ollama can't see images)
  if (hasImage) {
    return "cloud";
  }

  // ── RULE 2: If complexity too high, force cloud
  if (task.complexity > complexityHighThreshold) {
    return "cloud";
  }

  // ── RULE 3: Cloud-forced reasoning types (local models are known-bad at these)
  // FIX 7: This MUST come before the web-augmented check. A needs_web task with
  // reasoning_type 'complex_math' should still route cloud — the 3B + web combo
  // is good for info retrieval, not for reasoning the local model is weak at.
  if (CLOUD_FORCED_REASONING_TYPES.includes(task.reasoning_type)) {
    return "cloud";
  }

  // ── RULE 3b: Decomposer explicitly flagged this task as needing cloud
  if (task.hub_hint === 'cloud') {
    return "cloud";
  }

  // ── RULE 4: Web-augmented tasks below cloud threshold → local (3B + web)
  // Only reached if the task's reasoning_type is NOT cloud-forced (checked above).
  if (task.needs_web && stableRatio >= LOCAL_RATIO_HARD_FLOOR) {
    return "local";
  }
  
  // ── RULE 5: Simple tasks → stable routing based on stableRatio
  // Previously always "local", which broke when Ollama was offline.
  // Now: if stableRatio > hard floor, go local (machine can handle it).
  // If stableRatio is too low (machine overloaded), send to cloud.
  if (task.complexity < complexityLowThreshold) {
    return stableRatio >= LOCAL_RATIO_HARD_FLOOR ? "local" : "cloud";
  }
  
  // ── RULE 6: Mid-range (30–80) → LOCAL-FIRST with explicit cloud overrides
  // Replaces the old probabilistic coin-flip which compared a deterministic
  // hash against a drifting live localRatio, causing identical prompts to
  // route inconsistently across requests.
  // Note: CLOUD_FORCED_REASONING_TYPES and hub_hint already checked above.

  // 6a: Hardware genuinely too constrained — route cloud as last resort
  if (stableRatio < LOCAL_RATIO_HARD_FLOOR) {
    return "cloud";
  }

  // 6b: Default — route local (local-first policy)
  return "local";
}

/**
 * Routes a list of tasks and generates routing summary statistics.
 */
export function routeTasks(tasks, localRatio, algorithm, hasImage = false) {
  const routedTasks = tasks.map(task => {
    const hub = routeTask(task, localRatio, hasImage);
    return {
      ...task,
      hub
    };
  });

  const localCount = routedTasks.filter(t => t.hub === 'local').length;
  const totalCount = routedTasks.length || 1;
  const localPercent = Math.round((localCount / totalCount) * 100);
  const cloudPercent = 100 - localPercent;

  console.log(`[CHLOQ Router] Selection stats: ${localPercent}% Local (${localCount}/${totalCount} tasks), ${cloudPercent}% Cloud${hasImage ? ' [IMAGE→CLOUD forced]' : ''}`);

  return routedTasks;
}
