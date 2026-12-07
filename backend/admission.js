import { getConfig } from './config.js';

export function hardwareAdmission(metrics = {}) {
  const temperature = metrics.cpu_temp_celsius;
  const configuredLimit = getConfig().hardware?.maxLocalTemperatureC ?? 85;
  if (!Number.isFinite(configuredLimit) || configuredLimit <= 0)
    return { admitted: false, reason: 'Local temperature limit is invalid' };
  // Configuration may tighten the safety limit, but cannot raise the hard stop.
  const limit = Math.min(85, configuredLimit);
  if (!Number.isFinite(temperature)) return { admitted: false, reason: 'CPU temperature is unavailable' };
  if (temperature >= limit) return { admitted: false, reason: `CPU temperature ${temperature}°C reaches the ${limit}°C local limit` };
  const available = metrics.ram_available_mb ?? metrics.ram_free_mb;
  if (!Number.isFinite(available) || available <= 0) return { admitted: false, reason: 'Available RAM is unavailable' };
  return { admitted: true, reason: null };
}
