import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const pin = { id: 'fixture', path: 'synthetic model.gguf', sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad' };
function setup(t, entries = [pin]) {
  const working = mkdtempSync(join(tmpdir(), 'chloq-pin-test-'));
  t.after(() => rmSync(working, { recursive: true, force: true }));
  const file = join(working, pin.path);
  const manifest = join(working, 'manifest.json');
  writeFileSync(manifest, JSON.stringify(entries));
  return { file,
    run: () => spawnSync(process.execPath, [fileURLToPath(new URL('verify-pins.mjs', import.meta.url)), manifest], { encoding: 'utf8', timeout: 2000 }) };
}

test('independently pinned abc matches; same-length abX does not', t => {
  const { file, run } = setup(t);
  writeFileSync(file, 'abc');
  let result = run();
  assert.equal(result.status, 0);
  assert.deepEqual(JSON.parse(result.stdout), { scope: 'file-pin-integrity-only', pins: [{ id: 'fixture', status: 'MATCH' }] });
  writeFileSync(file, 'abX');
  result = run();
  assert.equal(result.status, 2);
  assert.equal(JSON.parse(result.stdout).pins[0].status, 'MISMATCH');
  assert.ok(!result.stdout.includes(file));
});

test('missing and nonregular paths fail closed', t => {
  const { file, run } = setup(t);
  for (const prepare of [() => {}, () => mkdirSync(file)]) {
    prepare();
    const result = run();
    assert.equal(result.status, 2);
    assert.equal(JSON.parse(result.stdout).pins[0].status, 'UNREADABLE_OR_CHANGED');
  }
});

test('empty manifests, duplicate IDs, malformed pins fail closed', t => {
  for (const pins of [[], [pin, pin], [{ ...pin, sha256: 'abc' }]]) {
    const result = setup(t, pins).run();
    assert.equal(result.status, 2);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /INVALID_OR_UNREADABLE_PIN_MANIFEST/);
  }
});
