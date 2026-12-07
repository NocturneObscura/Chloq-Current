/**
 * AES-256-GCM credential storage with a random 256-bit master key.
 * The directory is private (700); keys.enc and master.key are private (600).
 * Legacy machine-derived envelopes are read once and migrated after decryption.
 * Back up keys.enc and master.key together. Filesystem access as the owning
 * user can access both; this is not protection against a compromised account.
 */

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
import { TextDecoder } from 'node:util';
import { getConfig } from './config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Store keys in ~/.chloq/ — outside the project directory entirely.
// More secure than project-local: no risk of accidental git commit.
const profile = getConfig().credentials?.storeProfile;
if (profile != null && profile !== 'replacement-v2') throw new Error('Unsupported credential store profile');
const originalDirectory = path.join(os.homedir(), '.chloq');
const KEYSTORE_DIR = process.env.CHLOQ_KEYSTORE_DIR || (profile === 'replacement-v2' ? path.join(originalDirectory, profile) : originalDirectory);
export function credentialStoreInfo() {
  return { profile: process.env.CHLOQ_KEYSTORE_DIR ? 'environment_override' : profile || 'legacy',
    original_preserved: KEYSTORE_DIR !== originalDirectory && fs.existsSync(path.join(originalDirectory, 'keys.enc')) };
}
const KEYSTORE_PATH = path.join(KEYSTORE_DIR, 'keys.enc');
const MASTER_KEY_PATH = path.join(KEYSTORE_DIR, 'master.key');

function secureDirectory() {
  fs.mkdirSync(KEYSTORE_DIR, { recursive: true, mode: 0o700 });
  fs.chmodSync(KEYSTORE_DIR, 0o700);
}

function masterKey(create = false) {
  secureDirectory();
  if (!fs.existsSync(MASTER_KEY_PATH)) {
    if (!create) {
      const error = new Error('CHLOQ master.key is missing; restore it with keys.enc before accessing credentials');
      error.code = 'CHLOQ_MASTER_KEY_MISSING';
      throw error;
    }
    fs.writeFileSync(MASTER_KEY_PATH, crypto.randomBytes(32), { flag: 'wx', mode: 0o600 });
  }
  fs.chmodSync(MASTER_KEY_PATH, 0o600);
  const key = fs.readFileSync(MASTER_KEY_PATH);
  if (key.length !== 32) throw Object.assign(new Error('CHLOQ master.key is invalid'),{code:'CHLOQ_MASTER_KEY_INVALID'});
  return key;
}

// Legacy derivation is retained only to migrate existing stores.
function getMachineSeed() {
  const cpuModel = os.cpus()[0]?.model || 'unknown-cpu';
  const totalMem = os.totalmem().toString();
  const hostname = os.hostname();
  const username = os.userInfo().username;
  return `chloq-keystore:${hostname}:${username}:${cpuModel}:${totalMem}`;
}

function deriveKey(salt, version = 1, create = false) {
  const seed = version === 2 ? masterKey(create) : getMachineSeed();
  return crypto.scryptSync(seed, salt, 32, { N: 16384, r: 8, p: 1 });
}

// ── Encryption / Decryption ─────────────────────────────────────────────────

function encrypt(plaintext) {
  // SECURITY: Both salt and IV are freshly randomly generated on EVERY call.
  // This function is called by writeStore() on every addKey/removeKey operation,
  // guaranteeing no IV reuse with the same derived key.
  const salt = crypto.randomBytes(16);   // fresh salt → fresh derived key each time
  const key = deriveKey(salt, 2, true);
  const iv = crypto.randomBytes(12);     // fresh 96-bit nonce for GCM — never reused
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);

  let encrypted = cipher.update(plaintext, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const tag = cipher.getAuthTag();

  return {
    version: 2,
    salt: salt.toString('hex'),
    iv: iv.toString('hex'),
    tag: tag.toString('hex'),
    data: encrypted
  };
}

function decrypt(envelope) {
  const salt = Buffer.from(envelope.salt, 'hex');
  const key = deriveKey(salt, envelope.version || 1);
  const iv = Buffer.from(envelope.iv, 'hex');
  const tag = Buffer.from(envelope.tag, 'hex');

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);

  return Buffer.concat([decipher.update(Buffer.from(envelope.data,'hex')),decipher.final()]);
}

// ── Keystore file I/O ───────────────────────────────────────────────────────

const unreadableStore = () => Object.assign(new Error(
  'Credential store is unreadable; existing data was not reset. Restore a reviewed keys.enc backup with its matching master.key before changing credentials.'
), {code:'CHLOQ_KEYSTORE_UNREADABLE',status:503});
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
function validEnvelope(value) {
  if(!object(value)||!['salt','iv','tag','data'].every(name=>Object.hasOwn(value,name))
    ||Object.keys(value).some(name=>!['version','salt','iv','tag','data'].includes(name))
    ||(Object.hasOwn(value,'version')&&![1,2].includes(value.version)))return false;
  return typeof value.salt==='string'&&/^[a-f0-9]{32}$/i.test(value.salt)
    &&typeof value.iv==='string'&&/^[a-f0-9]{24}$/i.test(value.iv)
    &&typeof value.tag==='string'&&/^[a-f0-9]{32}$/i.test(value.tag)
    &&typeof value.data==='string'&&/^(?:[a-f0-9]{2})*$/i.test(value.data);
}
const validStore = value => object(value)&&Object.values(value).every(keys=>
  Array.isArray(keys)&&keys.every(key=>typeof key==='string'));
const viewRevision = bytes => crypto.createHash('sha256').update('CHLOQ_KEYSTORE_VIEW_V1\0')
  .update(bytes===null?'ABSENT':bytes).digest('hex');
const invalidRemoval = () => Object.assign(new Error('CHLOQ_KEY_REQUEST_INVALID'),{code:'CHLOQ_KEY_REQUEST_INVALID',status:400});
const maskedProvider = (store,provider) => (Object.hasOwn(store,provider)?store[provider]:[]).map(maskKey);
function readStoreSnapshot({migrate=true}={}) {
  // Absence is checked separately: a later ENOENT/read/migration failure is
  // not permission to initialize an empty replacement over existing evidence.
  try {
    if(!fs.lstatSync(KEYSTORE_PATH).isFile())throw unreadableStore();
  } catch(error) {
    if(error.code==='ENOENT')return {store:{},revision:viewRevision(null)};
    throw unreadableStore();
  }
  try {
    secureDirectory();
    fs.chmodSync(KEYSTORE_PATH,0o600);
    const bytes=fs.readFileSync(KEYSTORE_PATH);
    const envelope=JSON.parse(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes));
    if(!validEnvelope(envelope))throw unreadableStore();
    let plaintext;
    try {plaintext=decrypt(envelope);}
    catch(cause) {
      if(cause.code==='CHLOQ_MASTER_KEY_MISSING'||cause.code==='CHLOQ_MASTER_KEY_INVALID')throw cause;
      const error=new Error('Credential decryption failed; the original store is preserved. Restore the matching master key or legacy machine setup before changing credentials.');
      error.code='CHLOQ_DECRYPT_FAILED';throw error;
    }
    const store=JSON.parse(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(plaintext));
    if(!validStore(store))throw unreadableStore();
    // Validate before migration: authentic ciphertext need not contain a valid
    // credential map. Never publish a new envelope for malformed plaintext.
    const revision=envelope.version!==2&&migrate?writeStore(store):viewRevision(bytes);
    return {store,revision};
  } catch(error) {
    if(error.code==='CHLOQ_DECRYPT_FAILED'||error.code==='CHLOQ_MASTER_KEY_MISSING'
      ||error.code==='CHLOQ_MASTER_KEY_INVALID')throw error;
    // No automatic backup, reset, logging of parse content, or raw cause export.
    throw unreadableStore();
  }
}

function readStore() {return readStoreSnapshot().store;}

function writeStore(store) {
  const plaintext = JSON.stringify(store);
  const envelope = encrypt(plaintext);
  const bytes=Buffer.from(JSON.stringify(envelope,null,2),'utf8');
  // Ensure ~/.chloq/ directory exists on first write
  secureDirectory();
  const temporary = path.join(KEYSTORE_DIR, `keys-${crypto.randomUUID()}.tmp`);
  try {
    fs.writeFileSync(temporary, bytes, { mode: 0o600, flag: 'wx' });
    fs.renameSync(temporary, KEYSTORE_PATH);
  } finally {
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
  }
  return viewRevision(bytes);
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
  const snapshot=readStoreSnapshot(),store=snapshot.store;
  if (!key || typeof key !== 'string' || key.trim()==='' || (Object.hasOwn(store,provider)&&store[provider].includes(key.trim())))
    return {added:false,keys:maskedProvider(store,provider),revision:snapshot.revision};
  if(!Object.hasOwn(store,provider))Object.defineProperty(store,provider,{value:[],enumerable:true,writable:true,configurable:true});
  store[provider].push(key.trim());
  const revision=writeStore(store);
  return {added:true,keys:maskedProvider(store,provider),revision};
}

/**
 * Remove only the selected slot of a still-current credential view.
 * Synchronous in-process comparison/write; not a cross-process filesystem CAS.
 */
export function removeKey(provider,index,expectedRevision) {
  if(!['gemini','nvidia'].includes(provider)||!Number.isSafeInteger(index)||index<0
    ||typeof expectedRevision!=='string'||!/^[a-f0-9]{64}$/.test(expectedRevision))throw invalidRemoval();
  // A stale removal cannot authorize a legacy migration or create a master key.
  const snapshot=readStoreSnapshot({migrate:false}),store=snapshot.store;
  if(snapshot.revision!==expectedRevision)throw Object.assign(new Error('CHLOQ_KEY_VIEW_STALE'),{code:'CHLOQ_KEY_VIEW_STALE',status:409});
  if(!Object.hasOwn(store,provider)||index>=store[provider].length)
    return {removed:false,keys:maskedProvider(store,provider),revision:snapshot.revision};
  store[provider].splice(index,1);
  const revision=writeStore(store);
  return {removed:true,keys:maskedProvider(store,provider),revision};
}

/** Both provider lists and revision describe one validated captured generation. */
export function listKeySnapshot() {
  const {store,revision}=readStoreSnapshot();
  return {gemini:maskedProvider(store,'gemini'),nvidia:maskedProvider(store,'nvidia'),revision};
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
