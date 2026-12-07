import { getConfig } from './config.js';

const config = getConfig();

const defaultMaxRatio = config.routing?.headroomCaps?.default ?? 0.70;
const cpuLoadThreshold = config.routing?.cpuLoadThreshold ?? 60;
const highCpuMaxRatio = config.routing?.headroomCaps?.highCpu ?? 0.50;

// ── FIX 5: User-configurable RAM headroom ────────────────────────────────────
// Instead of a fixed ramPressureThreshold/highRamPressureMaxRatio binary step,
// the user sets minFreeRamPercent ("keep at least X% of my RAM free"). The local
// routing ratio then scales smoothly from near-zero (at the user's floor) to
// defaultMaxRatio (at comfortable headroom = floor + 20pp), so the cap tightens
// gradually as free RAM approaches the user's reserved zone rather than snapping.
const minFreeRamPercent = config.routing?.userReserve?.minFreeRamPercent ?? 20;

// The "comfortable" point where RAM has enough headroom that the user's reserve
// is not a concern. Set at minFreeRamPercent + 20 percentage points.
const COMFORTABLE_HEADROOM_PP = 20;

/**
 * Device Headroom Reserve
 * Caps local execution ratio to prevent device resource exhaustion.
 * Keeps a reserve of resources for system/OS stability.
 * 
 * CPU cap: unchanged — uses existing cpuLoadThreshold / highCpuMaxRatio.
 * RAM cap: FIX 5 — dynamic scaling based on user's minFreeRamPercent setting.
 * Final cap: Math.min of all caps (most restrictive wins).
 * 
 * @param {number} localRatio Calculated local ratio (0.0 to 1.0)
 * @param {object} metrics System metrics object
 * @param {number} [overrideMinFreeRam] Optional override for minFreeRamPercent (used by UI slider)
 * @returns {object} { original_ratio, safe_ratio, headroom_reserved_percent }
 */
export function applyHeadroomReserve(localRatio, metrics, overrideMinFreeRam) {
  let maxAllowedRatio = defaultMaxRatio;

  // ── CPU cap (unchanged from original) ──────────────────────────────────────
  // Apply caps based on current resource usage (more restrictive wins)
  if (metrics.cpu_usage_percent > cpuLoadThreshold) {
    maxAllowedRatio = Math.min(maxAllowedRatio, highCpuMaxRatio);
  }
  
  // ── RAM cap (FIX 5: dynamic user-driven reserve) ───────────────────────────
  // Replaces the old fixed ramPressureThreshold/highRamPressureMaxRatio binary.
  const requestedReserve = overrideMinFreeRam ?? minFreeRamPercent;
  const effectiveMinFree = Number.isFinite(requestedReserve) ? Math.max(5, Math.min(50, requestedReserve)) : 20;
  const available = metrics.ram_available_mb ?? metrics.ram_free_mb;
  if (!Number.isFinite(localRatio) || localRatio < 0 || localRatio > 1
    || !Number.isFinite(available) || !Number.isFinite(metrics.ram_total_mb)
    || metrics.ram_total_mb <= 0 || available < 0 || available > metrics.ram_total_mb) {
    return { original_ratio: Number.isFinite(localRatio) ? localRatio : null, safe_ratio: 0, headroom_reserved_percent: 100 };
  }
  const currentFreeRamPercent = (available / metrics.ram_total_mb) * 100;
  const comfortablePoint = effectiveMinFree + COMFORTABLE_HEADROOM_PP;

  if (currentFreeRamPercent <= effectiveMinFree) {
    // User's floor is already breached or hit — almost everything must route
    // to cloud, since local execution would push further into reserved RAM.
    maxAllowedRatio = Math.min(maxAllowedRatio, 0.05);
  } else if (currentFreeRamPercent < comfortablePoint) {
    // Between floor and comfortable headroom — scale proportionally.
    // At floor: ratio → 0.05 (near-zero). At comfortable: ratio → defaultMaxRatio.
    const t = (currentFreeRamPercent - effectiveMinFree) / COMFORTABLE_HEADROOM_PP;
    const scaledRatio = 0.05 + t * (defaultMaxRatio - 0.05);
    maxAllowedRatio = Math.min(maxAllowedRatio, scaledRatio);
  }
  // else: above comfortable headroom — RAM is not a constraint, leave maxAllowedRatio at default

  const safeLocalRatio = Math.min(localRatio, maxAllowedRatio);

  return {
    original_ratio: localRatio,
    safe_ratio: safeLocalRatio,
    headroom_reserved_percent: (1 - safeLocalRatio) * 100
  };
}
