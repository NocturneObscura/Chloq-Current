/**
 * Centralized Configuration Loader
 * 
 * Single source of truth for config.json. All other modules import from here
 * instead of duplicating fs.readFileSync + JSON.parse.
 * 
 * Uses __dirname (not CWD) so it works regardless of where `node` is invoked from.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const configPath = path.join(__dirname, 'config.json');

const softwarePreview=process.platform==='win32'&&process.env.CHLOQ_WINDOWS_SOFTWARE_PREVIEW==='1';
let _config = null;

/**
 * Load (or reload) config.json from disk.
 * @returns {object} Parsed config object
 */
export function loadConfig() {
  try {
    const value = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    const record = item => item && typeof item === 'object' && !Array.isArray(item);
    if (!record(value) || !record(value.webSearch) || typeof value.webSearch.enabled !== 'boolean'
      || (value.outbound !== undefined && (!record(value.outbound) || typeof value.outbound.cloud !== 'boolean'))
      || (value.ollama !== undefined && (!record(value.ollama)
        || (value.ollama.mockMode !== undefined && typeof value.ollama.mockMode !== 'boolean')))) {
      throw new Error('Invalid security configuration');
    }
    _config = softwarePreview ? {...value,
      webSearch:Object.freeze({...value.webSearch,enabled:false}),
      outbound:Object.freeze({...value.outbound,cloud:false}),
    } : value;
  } catch (e) {
    // Never print parser excerpts: malformed settings may contain credentials.
    console.warn('[CHLOQ] CONFIGURATION_UNAVAILABLE; outbound access disabled');
    _config = Object.freeze({webSearch:Object.freeze({enabled:false}),
      outbound:Object.freeze({cloud:false}), configurationError:true});
  }
  return _config;
}

/**
 * Get the current config (loads from disk on first call, cached after).
 * Call loadConfig() explicitly to force a reload.
 * @returns {object} Parsed config object
 */
export function getConfig() {
  if (!_config) return loadConfig();
  return _config;
}

// Initial load on import
loadConfig();

export function assertOutboundConfigured(kind) {
  if (!['web','cloud'].includes(kind))throw Object.assign(new Error('INVALID_OUTBOUND_KIND'),{code:'INVALID_OUTBOUND_KIND',status:400});
  const config = getConfig();
  if (softwarePreview || config.configurationError || (kind === 'web' ? config.webSearch?.enabled !== true : config.outbound?.cloud === false)) {
    const code = config.configurationError ? 'OUTBOUND_CONFIG_UNAVAILABLE' : 'OUTBOUND_CONFIG_DENIED';
    throw Object.assign(new Error(code), {code, status:503});
  }
}
