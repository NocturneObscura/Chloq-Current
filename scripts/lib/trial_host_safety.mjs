// Closed experimental policy. Unknown telemetry cannot be treated as safe.
// The extra margin is an early stop, not an alternative to the OS reserve.
export function trialHostRisk(observation,{marginMiB=256,elapsedMs=0}={}) {
  if(!Number.isFinite(marginMiB)||marginMiB<256)return 'host safety configuration invalid';
  if(!observation||!Number.isFinite(observation.availableMiB)
    ||!Number.isFinite(observation.temperatureC))return 'host observation unavailable';
  if(observation.availableMiB<900+marginMiB)return 'physical headroom margin';
  if(observation.temperatureC>=85)return 'thermal limit';
  if(observation.profile!=='quiet')return 'quiet profile required';
  if(!Number.isFinite(elapsedMs)||elapsedMs<0||elapsedMs>=178000)return 'whole-request deadline';
  return null;
}
