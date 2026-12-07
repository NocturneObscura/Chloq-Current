import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { inspectSafetensors } from '../scripts/inspect_safetensors.mjs';

function fixture(header, payload = Buffer.alloc(12)) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chloq-header-'));
  const file = path.join(dir, 'fixture.safetensors');
  const json = Buffer.from(JSON.stringify(header));
  const prefix = Buffer.alloc(8); prefix.writeBigUInt64LE(BigInt(json.length));
  fs.writeFileSync(file, Buffer.concat([prefix, json, payload]));
  return { file, cleanup: () => fs.rmSync(dir, { recursive: true }) };
}

test('bounded inspection reports stored parameters without inference', () => {
  const f = fixture({ w: { shape: [2, 3], dtype: 'BF16', data_offsets: [0, 12] } });
  try { const r = inspectSafetensors(f.file); assert.equal(r.storedParameters, '6'); assert.equal(r.tensorCount, 1); }
  finally { f.cleanup(); }
});
test('invalid shapes and out-of-file offsets fail closed', () => {
  for (const tensor of [{ shape: [-1], dtype: 'BF16', data_offsets: [0, 2] },
    { shape: [2], dtype: 'BF16', data_offsets: [0, 999] }]) {
    const f = fixture({ w: tensor });
    try { assert.throws(() => inspectSafetensors(f.file), /Invalid tensor/); } finally { f.cleanup(); }
  }
});
test('inconsistent sizes, unknown dtype and overlapping payload fail closed', () => {
  for (const header of [
    { w: { shape: [2], dtype: 'BF16', data_offsets: [0, 12] } },
    { w: { shape: [12], dtype: 'UNKNOWN', data_offsets: [0, 12] } },
    { a: { shape: [4], dtype: 'BF16', data_offsets: [0, 8] }, b: { shape: [4], dtype: 'BF16', data_offsets: [4, 12] } }
  ]) {
    const f = fixture(header);
    try { assert.throws(() => inspectSafetensors(f.file)); } finally { f.cleanup(); }
  }
});
