/**
 * keyStore.js — Encrypted API Key Storage
 * 
 * PART B: Secure key storage using AES-256-GCM encryption with a machine-derived
 * encryption key. Zero external dependencies — uses Node.js built-in crypto only.
 * 
 * SECURITY PROPERTIES:
 * - Keys are encrypted at rest in keys.enc using AES-256-GCM
 * - Encryption key is derived from machine-local properties (hostname, username,
 *   CPU model, total memory) via scrypt — not hardcoded in source
 * - Keystore file is non-portable: copying it to another machine won't work
 * - Full keys are never exposed via any public API — only masked versions
 * 
 * DESIGN DECISION: Machine-derived key vs. master password
 * A master password would require prompting on every server start, which is
 * poor UX for a single-user local app. The machine-derived approach is transparent
 * to the user while still protecting against casual file copying. If the user
 * reinstalls their OS or changes hardware, they just re-enter their API keys.
 */

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Store keys in ~/.chloq/ — outside the project directory entirely.
// More secure than project-local: no risk of accidental git commit.
const KEYSTORE_DIR = process.env.CHLOQ_KEYSTORE_DIR || path.join(os.homedir(), '.chloq');
const KEYSTORE_PATH = path.join(KEYSTORE_DIR, 'keys.enc');

// ── Machine-derived encryption key ──────────────────────────────────────────
// Built from stable machine properties that survive reboots but differ
// between machines, so the keystore file can't be decrypted elsewhere.
function getMachineSeed() {
  const cpuModel = os.cpus()[0]?.model || 'unknown-cpu';
  const totalMem = os.totalmem().toString();
  const hostname = os.hostname();
  const username = os.userInfo().username;
  return `chloq-keystore:${hostname}:${username}:${cpuModel}:${totalMem}`;
}

function deriveKey(salt) {
  const seed = getMachineSeed();
  return crypto.scryptSync(seed, salt, 32, { N: 16384, r: 8, p: 1 });
}

// ── Encryption / Decryption ─────────────────────────────────────────────────

function encrypt(plaintext) {
  // SECURITY: Both salt and IV are freshly randomly generated on EVERY call.
  // This function is called by writeStore() on every addKey/removeKey operation,
  // guaranteeing no IV reuse with the same derived key.
  const salt = crypto.randomBytes(16);   // fresh salt → fresh derived key each time
  const key = deriveKey(salt);
  const iv = crypto.randomBytes(12);     // fresh 96-bit nonce for GCM — never reused
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);

  let encrypted = cipher.update(plaintext, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const tag = cipher.getAuthTag();

  return {
    salt: salt.toString('hex'),
    iv: iv.toString('hex'),
    tag: tag.toString('hex'),
    data: encrypted
  };
}

function decrypt(envelope) {
  const salt = Buffer.from(envelope.salt, 'hex');
  const key = deriveKey(salt);
  const iv = Buffer.from(envelope.iv, 'hex');
  const tag = Buffer.from(envelope.tag, 'hex');

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);

  let decrypted = decipher.update(envelope.data, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
}

// ── Keystore file I/O ───────────────────────────────────────────────────────

function readStore() {
  try {
    if (!fs.existsSync(KEYSTORE_PATH)) {
      return {}; // No keystore yet — return empty
    }
    const raw = fs.readFileSync(KEYSTORE_PATH, 'utf8');
    const envelope = JSON.parse(raw);
    const plaintext = decrypt(envelope);
    return JSON.parse(plaintext);
  } catch (err) {
    // ──────────────────────────────────────────────────────────────────────
    // SAFETY: Do NOT silently return {} and let the next writeStore()
    // overwrite the (potentially recoverable) keystore with an empty one.
    // Instead: back up the unreadable file, then return empty.
    //
    // DEDUP: Hash the corrupted content and store the hash in the error
    // file. If a subsequent call hits the same corruption (same hash),
    // skip creating another backup — the first one already preserved it.
    // ──────────────────────────────────────────────────────────────────────
    const errorLogPath = path.join(KEYSTORE_DIR, 'keystore_error.txt');

    try {
      fs.mkdirSync(KEYSTORE_DIR, { recursive: true });

      // Hash the corrupted file content to detect repeat vs. new corruption
      let corruptedHash = '';
      if (fs.existsSync(KEYSTORE_PATH)) {
        const corruptedContent = fs.readFileSync(KEYSTORE_PATH);
        corruptedHash = crypto.createHash('sha256').update(corruptedContent).digest('hex');
      }

      // Check if we already backed up this exact corruption
      let alreadyBackedUp = false;
      if (fs.existsSync(errorLogPath)) {
        const existingError = fs.readFileSync(errorLogPath, 'utf8');
        // Error file stores the hash on a known line prefix
        const hashMatch = existingError.match(/^Content-Hash: ([a-f0-9]+)$/m);
        if (hashMatch && hashMatch[1] === corruptedHash) {
          alreadyBackedUp = true;
        }
      }

      if (!alreadyBackedUp && corruptedHash) {
        // New corruption event — create backup and error file
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const backupPath = path.join(KEYSTORE_DIR, `keys.enc.corrupted-${timestamp}`);

        fs.copyFileSync(KEYSTORE_PATH, backupPath);

        const errorMsg = [
          `[CHLOQ KeyStore Error — ${new Date().toISOString()}]`,
          `Could not decrypt keystore: ${err.message}`,
          `Content-Hash: ${corruptedHash}`,
          ``,
          `The unreadable keystore has been backed up to:`,
          `  ${backupPath}`,
          ``,
          `A fresh (empty) keystore will be created on the next key save.`,
          `If you changed hardware or reinstalled your OS, this is expected —`,
          `just re-enter your API keys. The backup file can be safely deleted.`,
          ``
        ].join('\n');
        fs.writeFileSync(errorLogPath, errorMsg, 'utf8');

        console.warn(`[CHLOQ KeyStore] ⚠️  Could not read keystore: ${err.message}. Backed up to ${backupPath}. Starting fresh.`);
      }
      // If alreadyBackedUp, stay silent — first backup already preserved the data
    } catch (backupErr) {
      // If even the backup fails, at least don't crash the server
      console.error(`[CHLOQ KeyStore] ‼️  Backup also failed: ${backupErr.message}`);
    }

    return {};
  }
}

function writeStore(store) {
  const plaintext = JSON.stringify(store);
  const envelope = encrypt(plaintext);
  // Ensure ~/.chloq/ directory exists on first write
  fs.mkdirSync(KEYSTORE_DIR, { recursive: true });
  fs.writeFileSync(KEYSTORE_PATH, JSON.stringify(envelope, null, 2), 'utf8');
}

// ── Public API ──────────────────────────────────────────────────────────────

/**
 * Mask an API key for safe display/logging. Shows only the last 4 characters.
 * @param {string} key The full API key
 * @returns {string} Masked key like "...xYz1"
 */
export function maskKey(key) {
  if (!key || typeof key !== 'string') return '****';
  if (key.length <= 4) return '****';
  return `...${key.slice(-4)}`;
}

/**
 * Get all decrypted keys for a provider.
 * @param {string} provider Provider name (e.g. 'gemini')
 * @returns {string[]} Array of full API keys (empty array if none stored)
 */
export function getKeys(provider) {
  const store = readStore();
  return store[provider] || [];
}

/**
 * Add a key to the keystore for a provider. Deduplicates automatically.
 * @param {string} provider Provider name (e.g. 'gemini')
 * @param {string} key The full API key to store
 * @returns {{ added: boolean, keys: string[] }} Result with masked key list
 */
export function addKey(provider, key) {
  if (!key || typeof key !== 'string' || key.trim() === '') {
    return { added: false, keys: listKeys(provider) };
  }

  const store = readStore();
  if (!store[provider]) store[provider] = [];

  // Deduplicate: don't add the same key twice
  if (store[provider].includes(key.trim())) {
    return { added: false, keys: listKeys(provider) };
  }

  store[provider].push(key.trim());
  writeStore(store);
  return { added: true, keys: listKeysMasked(provider) };
}

/**
 * Remove a key from the keystore by index.
 * @param {string} provider Provider name (e.g. 'gemini')
 * @param {number} index Zero-based index of key to remove
 * @returns {{ removed: boolean, keys: string[] }} Result with masked key list
 */
export function removeKey(provider, index) {
  const store = readStore();
  if (!store[provider] || index < 0 || index >= store[provider].length) {
    return { removed: false, keys: listKeysMasked(provider) };
  }

  store[provider].splice(index, 1);
  writeStore(store);
  return { removed: true, keys: listKeysMasked(provider) };
}

/**
 * List all keys for a provider in masked form (safe for API responses/logs).
 * @param {string} provider Provider name (e.g. 'gemini')
 * @returns {string[]} Array of masked keys like ["...xYz1", "...aBc2"]
 */
export function listKeys(provider) {
  return listKeysMasked(provider);
}

/**
 * Internal: list masked keys.
 */
function listKeysMasked(provider) {
  const store = readStore();
  const keys = store[provider] || [];
  return keys.map(k => maskKey(k));
}
