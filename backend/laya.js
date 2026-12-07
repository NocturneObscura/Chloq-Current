import {getModelRegistry, modelMemoryAdmission} from './modelRegistry.js';
import {hardwareAdmission} from './admission.js';
const PRIVATE_SIGNAL = /\b(private|confidential|secret|password|api[ -]?key|medical|financial|identity|personal data|local[- ]only)\b/i;

const NINE_B_TYPES = new Set([
  'complex_reasoning', 'complex_math', 'deep_comparison', 'complex_coding', 'prediction'
]);

function bandFor(complexity) {
  if (complexity < 30) return 'low';
  if (complexity < 55) return 'medium';
  if (complexity < 82) return 'high';
  return 'extreme';
}

function expertFor(type) {
  if (type === 'research_lookup' || type === 'extraction') return 'evidence_scout';
  if (type?.includes('coding') || type === 'simple_code') return 'code_specialist';
  if (type === 'formatting' || type === 'summarization') return 'synthesis_specialist';
  return 'reasoning_specialist';
}

/**
 * Laya v0 is a transparent policy sidecar, not a trained model. Its decisions
 * are returned in shadow mode so they can be compared with the live router and
 * calibrated from measured outcomes before Laya is allowed to control routing.
 */
export function assessWithLaya(task = {}, metrics = {}, options = {}) {
  task = task && typeof task === 'object' ? task : {};
  metrics = metrics && typeof metrics === 'object' ? metrics : {};
  const complexity = task.complexity ?? task.original_complexity;
  const validComplexity = Number.isFinite(complexity) && complexity >= 0 && complexity <= 100;
  const type = typeof task.reasoning_type === 'string' ? task.reasoning_type : 'general';
  const availableMb = metrics.ram_available_mb ?? metrics.ram_free_mb;
  const totalMb = metrics.ram_total_mb;
  const cpuUsage = metrics.cpu_usage_percent;
  const privacySensitive = task.privacy_sensitive === true || task.privateMode === true
    || options.privateMode === true || PRIVATE_SIGNAL.test(String(task.description || ''));
  const hasImage = task.has_image === true || options.hasImage === true;

  let preferredTier = '3B';
  if (type === 'research_lookup' || type === 'extraction') preferredTier = '3B';
  else if (complexity >= 92 && NINE_B_TYPES.has(type)) preferredTier = '9B';
  else if (complexity >= 72) preferredTier = '8B';
  else if (complexity >= 55 || type.includes('coding') || type === 'analysis') preferredTier = '7B';
  else if (complexity >= 35) preferredTier = '4B';

  // 9B is a rare escalation. It requires an explicit policy opt-in and enough
  // observed headroom; otherwise Laya recommends the upper-middle tier.
  const allow9B = options.allow9B === true;
  if (preferredTier === '9B' && (!allow9B || !Number.isFinite(cpuUsage) || cpuUsage > 70)) {
    preferredTier = '8B';
  }

  const physicalValid = Number.isFinite(availableMb) && availableMb > 0
    && Number.isFinite(totalMb) && totalMb > 0 && availableMb <= totalMb;
  const hardware = hardwareAdmission(metrics);
  const thermalSafe = Number.isFinite(metrics.cpu_temp_celsius) && metrics.cpu_temp_celsius < 85;
  // Reuse conservative registry estimates; this sidecar never reserves memory
  // or authorizes execution. The runtime and sole capacity ledger still decide.
  const memory = modelMemoryAdmission(preferredTier,getModelRegistry().tiers[preferredTier],metrics);
  const localFeasible = validComplexity && physicalValid && hardware.admitted && thermalSafe
    && !hasImage && memory.admitted;
  const recommendation = !validComplexity ? 'blocked' : localFeasible ? 'local' : privacySensitive ? 'blocked' : 'cloud';

  return {
    schema_version: 1,
    mode: 'shadow',
    complexity_band: validComplexity ? bandFor(complexity) : 'unknown',
    preferred_tier: validComplexity ? preferredTier : null,
    local_cloud_recommendation: recommendation,
    privacy_sensitive: privacySensitive,
    expert_profile: expertFor(type),
    confidence: null,
    confidence_is_calibrated: false,
    controls_routing: false,
    requires_runtime_admission: true,
    reason: !validComplexity ? 'Invalid or unknown task difficulty; no routing recommendation'
      : !localFeasible ? 'Local capability or physical/thermal headroom not established; private tasks fail closed'
      : `${type} mapped to ${preferredTier}; conservative estimate only, runtime admission and model readiness still required`
  };
}
