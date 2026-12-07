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

let _config = null;

/**
 * Load (or reload) config.json from disk.
 * @returns {object} Parsed config object
 */
export function loadConfig() {
  try {
    _config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  } catch (e) {
    console.warn(`[CHLOQ] ⚠️  Failed to load config.json: ${e.message}. Using defaults.`);
    _config = {};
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
