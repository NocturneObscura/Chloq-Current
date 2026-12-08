import {observedAvailableRam} from './admission.js';

// Advisory projection only. Model names and parameter labels come from the
// registry. Footprints come from the same cold admission helper as the server.
const nonnegative = n => typeof n === 'number' && Number.isFinite(n) && n >= 0;
const largest = (rows, key) => rows.filter(row => row[key] === true)
  .reduce((best, row) => !best || row.parametersB > best.parametersB ? row : best, null)?.tier ?? null;

export function summarizeModelCapabilities({tiers, metrics, reservedMb, coldRequired, nativeSupported, runtimePresent, observedAt}={}) {
  const available = observedAvailableRam(metrics??{});
  const usable = available !== null && nonnegative(reservedMb) ? Math.max(0, available-reservedMb) : null;
  const rows = Object.entries(tiers ?? {}).flatMap(([tier, model]) => {
    const parametersB = Number(/^(\d+(?:\.\d+)?)B$/.exec(tier)?.[1]);
    if (!Number.isFinite(parametersB) || parametersB <= 0) return [];
    const required = coldRequired(tier, model);
    const requiredMb = nonnegative(required) && required > 0 ? required : null;
    const memoryFit = usable === null || requiredMb === null ? null : usable >= requiredMb;
    const snapshotReady = usable!==null && nativeSupported === true && runtimePresent === true
      && model.state === 'ready' && model.admission?.runnableNow === true;
    return [{tier, parametersB, name:model.name, quantization:model.quantization ?? null,
      requiredMb, memoryFit, installed:model.state === 'ready', snapshotReady, measuredSkills:null,
      note:nativeSupported !== true ? 'Native process support not verified'
        : runtimePresent !== true ? 'Configured runtime executable is unavailable'
        : snapshotReady ? 'Hardware and file-presence checks passed; runtime identity and model integrity not checked'
        : model.admission?.reason ?? 'Readiness unknown'}];
  }).sort((a,b)=>a.parametersB-b.parametersB);
  return {scope:'advisory_snapshot', availableMb:available, reservedMb:nonnegative(reservedMb)?reservedMb:null,
    observedAt:observedAt ?? null, largestEstimatedFit:largest(rows,'memoryFit'),
    largestPassingSnapshot:largest(rows,'snapshotReady'), rows};
}
