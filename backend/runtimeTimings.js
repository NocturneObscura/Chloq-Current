// Explicit numeric runtime counters only. Never forward arbitrary response fields.
export function runtimeTimings(data) {
  const source=data?.timings;
  const fields=['prompt_n','prompt_ms','prompt_per_second','predicted_n','predicted_ms','predicted_per_second'];
  const counters=Object.fromEntries(fields.map(key=>[key,
    Number.isFinite(source?.[key]) && source[key]>=0 && source[key]<=Number.MAX_SAFE_INTEGER ? source[key] : null]));
  return {status:Object.values(counters).some(value=>value!==null)?'runtime_reported':'unavailable',...counters};
}
