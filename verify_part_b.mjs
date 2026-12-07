/**
 * Part B Verification — Encrypted Keystore
 * Tests: encryption round-trip, IV freshness, key CRUD, masking, no full key leak
 * Run with: node verify_part_b.mjs
 */

import fs from 'fs';
import path from 'path';
import os from 'os';

const TEST_KEYSTORE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'chloq-keystore-test-'));
process.env.CHLOQ_KEYSTORE_DIR = TEST_KEYSTORE_DIR;
const { getKeys, addKey, removeKey, listKeys, listKeySnapshot, maskKey } = await import(`./backend/keyStore.js?test=${Date.now()}`);
const KEYSTORE_PATH = path.join(TEST_KEYSTORE_DIR, 'keys.enc');

let pass = 0;
let fail = 0;

function assert(condition, label) {
  if (condition) {
    console.log(`  ✓ ${label}`);
    pass++;
  } else {
    console.log(`  ✗ FAIL: ${label}`);
    fail++;
  }
}

// ── Clean slate ─────────────────────────────────────────────────────────────
// Remove any existing keystore so tests start fresh
if (fs.existsSync(KEYSTORE_PATH)) {
  fs.unlinkSync(KEYSTORE_PATH);
}

console.log('\n=== PART B: maskKey() ===');
assert(maskKey('AIzaSyDxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx1234') === '...1234', 'Normal key → ...last4');
assert(maskKey('ab') === '****', 'Short key (≤4) → ****');
assert(maskKey('') === '****', 'Empty string → ****');
assert(maskKey(null) === '****', 'null → ****');
assert(maskKey(undefined) === '****', 'undefined → ****');

console.log('\n=== PART B: Empty keystore ===');
assert(getKeys('gemini').length === 0, 'getKeys on empty store → []');
assert(listKeys('gemini').length === 0, 'listKeys on empty store → []');

console.log('\n=== PART B: addKey() ===');
const r1 = addKey('gemini', 'test-key-AAAA-1111');
assert(r1.added === true, 'First key added successfully');
assert(r1.keys.length === 1, 'Masked list has 1 entry');
assert(r1.keys[0] === '...1111', 'Masked key shows last 4 chars');
assert(getKeys('gemini').length === 1, 'getKeys returns 1 key');
assert(getKeys('gemini')[0] === 'test-key-AAAA-1111', 'Full key is correct');

// Verify keystore file exists and is encrypted
assert(fs.existsSync(KEYSTORE_PATH), 'keys.enc file was created');
const rawFile = fs.readFileSync(KEYSTORE_PATH, 'utf8');
assert(!rawFile.includes('test-key-AAAA-1111'), 'Full key is NOT visible in keys.enc (encrypted)');
const envelope = JSON.parse(rawFile);
assert(!!envelope.salt, 'Envelope contains salt');
assert(!!envelope.iv, 'Envelope contains IV');
assert(!!envelope.tag, 'Envelope contains auth tag');
assert(!!envelope.data, 'Envelope contains encrypted data');

console.log('\n=== PART B: Deduplication ===');
const r2 = addKey('gemini', 'test-key-AAAA-1111');
assert(r2.added === false, 'Duplicate key not added');
assert(getKeys('gemini').length === 1, 'Still 1 key after dup attempt');

console.log('\n=== PART B: Multiple keys ===');
const r3 = addKey('gemini', 'test-key-BBBB-2222');
assert(r3.added === true, 'Second key added');
assert(r3.keys.length === 2, 'Masked list has 2 entries');
assert(getKeys('gemini').length === 2, 'getKeys returns 2 keys');

console.log('\n=== PART B: IV freshness (critical GCM security) ===');
// Read the current IV, add another key (triggers re-encrypt), read the new IV
const beforeEnvelope = JSON.parse(fs.readFileSync(KEYSTORE_PATH, 'utf8'));
const ivBefore = beforeEnvelope.iv;
const saltBefore = beforeEnvelope.salt;

addKey('gemini', 'test-key-CCCC-3333');

const afterEnvelope = JSON.parse(fs.readFileSync(KEYSTORE_PATH, 'utf8'));
const ivAfter = afterEnvelope.iv;
const saltAfter = afterEnvelope.salt;

assert(ivBefore !== ivAfter, `IV changed between writes (${ivBefore.slice(0,8)}... → ${ivAfter.slice(0,8)}...)`);
assert(saltBefore !== saltAfter, `Salt changed between writes (${saltBefore.slice(0,8)}... → ${saltAfter.slice(0,8)}...)`);

console.log('\n=== PART B: removeKey() ===');
const r4 = removeKey('gemini', 0, listKeySnapshot().revision); // Remove first key
assert(r4.removed === true, 'Key removed successfully');
assert(r4.keys.length === 2, 'Masked list has 2 entries after removal');
assert(getKeys('gemini').length === 2, 'getKeys returns 2 keys');
assert(getKeys('gemini')[0] === 'test-key-BBBB-2222', 'First key is now BBBB (original second)');

const r5 = removeKey('gemini', 99, listKeySnapshot().revision); // Invalid index
assert(r5.removed === false, 'Invalid index → not removed');

console.log('\n=== PART B: listKeys() never returns full keys ===');
const masked = listKeys('gemini');
const full = getKeys('gemini');
for (let i = 0; i < masked.length; i++) {
  assert(masked[i].startsWith('...'), `listKeys[${i}] starts with ... (masked)`);
  assert(masked[i].length <= 7, `listKeys[${i}] is ≤7 chars (not full key)`);
  assert(masked[i] !== full[i], `listKeys[${i}] !== getKeys[${i}] (different)`);
}

console.log('\n=== PART B: Empty key rejection ===');
const r6 = addKey('gemini', '');
assert(r6.added === false, 'Empty string key rejected');
const r7 = addKey('gemini', '   ');
assert(r7.added === false, 'Whitespace-only key rejected');

// ── Cleanup previous tests before corruption test ───────────────────────────
if (fs.existsSync(KEYSTORE_PATH)) {
  fs.unlinkSync(KEYSTORE_PATH);
}

console.log('\n=== PART B: Corruption resilience ===');
const KEYSTORE_DIR = path.dirname(KEYSTORE_PATH);
const errorLogPath = path.join(KEYSTORE_DIR, 'keystore_error.txt');
// Pre-clean any leftover backups/error files from prior runs
for (const bf of fs.readdirSync(KEYSTORE_DIR).filter(f => f.startsWith('keys.enc.corrupted-'))) {
  fs.unlinkSync(path.join(KEYSTORE_DIR, bf));
}
if (fs.existsSync(errorLogPath)) fs.unlinkSync(errorLogPath);

// Step 1: Write garbage to keys.enc to simulate corruption
const garbageContent = 'THIS-IS-CORRUPTED-GARBAGE-DATA-not-valid-json-or-encrypted';
fs.writeFileSync(KEYSTORE_PATH, garbageContent, 'utf8');
assert(fs.existsSync(KEYSTORE_PATH), 'Corrupted keys.enc written');

// An existing unreadable store is not an empty store. A failed read or attempted
// mutation must preserve the original bytes and its matching master key.
const masterPath = path.join(KEYSTORE_DIR,'master.key');
const masterBefore = fs.readFileSync(masterPath);
for (const operation of [() => getKeys('gemini'),() => listKeys('gemini'),
  () => addKey('gemini','PUBLIC_DO_NOT_REPLACE'),() => removeKey('gemini',0,'0'.repeat(64))]) {
  let refused=false;
  try {operation();} catch(error) {refused=error.code==='CHLOQ_KEYSTORE_UNREADABLE'&&error.status===503;}
  assert(refused,'Unreadable credential operation refuses with fixed503');
  assert(fs.readFileSync(KEYSTORE_PATH,'utf8')===garbageContent,'Original unreadable store bytes remain unchanged');
  assert(fs.readFileSync(masterPath).equals(masterBefore),'Matching master key remains unchanged');
}
assert(fs.readdirSync(KEYSTORE_DIR).filter(name=>name.startsWith('keys.enc.corrupted-')).length===0,'No automatic corruption archives/reset');
assert(!fs.existsSync(errorLogPath),'No parse-content error log is created');

// ── Final Cleanup ───────────────────────────────────────────────────────────
if (fs.existsSync(KEYSTORE_PATH)) {
  fs.unlinkSync(KEYSTORE_PATH);
}
for (const bf of fs.readdirSync(KEYSTORE_DIR).filter(f => f.startsWith('keys.enc.corrupted-'))) {
  fs.unlinkSync(path.join(KEYSTORE_DIR, bf));
}
if (fs.existsSync(errorLogPath)) {
  fs.unlinkSync(errorLogPath);
}
fs.rmSync(TEST_KEYSTORE_DIR, { recursive: true, force: true });

console.log(`\n=== RESULTS: ${pass} passed, ${fail} failed ===\n`);
process.exit(fail > 0 ? 1 : 0);
