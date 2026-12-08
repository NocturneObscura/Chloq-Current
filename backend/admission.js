import { getConfig } from './config.js';

const sourceAllows = (metrics,key) => !metrics.metric_sources ||
  !Object.hasOwn(metrics.metric_sources,key) || metrics.metric_sources[key]?.status==='measured';

export function observedCpuTemperature(metrics={}) {
  const value=metrics.cpu_temp_celsius;
  return sourceAllows(metrics,'cpu_temperature')&&Number.isFinite(value)&&value>0&&value<150 ? value : null;
}

export function observedAvailableRam(metrics={}) {
  // A present-but-unknown canonical field must not fall back to a stale alias.
  const available=Object.hasOwn(metrics,'ram_available_mb')?metrics.ram_available_mb:metrics.ram_free_mb;
  const total=metrics.ram_total_mb;
  if(!sourceAllows(metrics,'memory')||!Number.isFinite(available)||available<0||
    (total!==undefined&&(!Number.isFinite(total)||total<=0||available>total)))return null;
  return available;
}

export function hardwareAdmission(metrics = {}) {
  const temperature = observedCpuTemperature(metrics);
  const configuredLimit = getConfig().hardware?.maxLocalTemperatureC ?? 85;
  if (!Number.isFinite(configuredLimit) || configuredLimit <= 0)
    return { admitted: false, reason: 'Local temperature limit is invalid' };
  // Configuration may tighten the safety limit, but cannot raise the hard stop.
  const limit = Math.min(85, configuredLimit);
  if (!Number.isFinite(temperature)) return { admitted: false, reason: 'CPU temperature is unavailable' };
  if (temperature >= limit) return { admitted: false, reason: `CPU temperature ${temperature}°C reaches the ${limit}°C local limit` };
  const available = observedAvailableRam(metrics);
  if (!Number.isFinite(available) || available <= 0) return { admitted: false, reason: 'Available RAM is unavailable' };
  return { admitted: true, reason: null };
}
