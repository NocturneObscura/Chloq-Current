import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

test('legacy credentials migrate without loss; missing master key fails closed', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'chloq-migration-test-'));
  const previous = process.env.CHLOQ_KEYSTORE_DIR;
  process.env.CHLOQ_KEYSTORE_DIR = directory;
  const file = path.join(directory, 'keys.enc');
  try {
    const seed = `chloq-keystore:${os.hostname()}:${os.userInfo().username}:${os.cpus()[0]?.model || 'unknown-cpu'}:${os.totalmem()}`;
    const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
    const key = crypto.scryptSync(seed, salt, 32, { N: 16384, r: 8, p: 1 });
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const data = Buffer.concat([cipher.update(JSON.stringify({ nvidia: ['test-legacy-secret'] })), cipher.final()]);
    fs.writeFileSync(file, JSON.stringify({ salt: salt.toString('hex'), iv: iv.toString('hex'), tag: cipher.getAuthTag().toString('hex'), data: data.toString('hex') }));
    const store = await import(`../backend/keyStore.js?migration=${Date.now()}`);
    assert.deepEqual(store.getKeys('nvidia'), ['test-legacy-secret']);
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).version, 2);
    assert.equal(fs.statSync(directory).mode & 0o777, 0o700);
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    assert.equal(fs.statSync(path.join(directory, 'master.key')).mode & 0o777, 0o600);
    assert.ok(!fs.readFileSync(file, 'utf8').includes('test-legacy-secret'));
    const before = fs.readFileSync(file, 'utf8');
    fs.renameSync(path.join(directory, 'master.key'), path.join(directory, 'master.saved'));
    assert.throws(() => store.getKeys('nvidia'), /master.key is missing/);
    assert.throws(() => store.addKey('nvidia', 'must-not-overwrite'), /master.key is missing/);
    assert.equal(fs.readFileSync(file, 'utf8'), before);
    fs.renameSync(path.join(directory, 'master.saved'), path.join(directory, 'master.key'));
    assert.deepEqual(store.getKeys('nvidia'), ['test-legacy-secret']);
    const masterFile = path.join(directory, 'master.key');
    const correctMaster = fs.readFileSync(masterFile);
    fs.writeFileSync(masterFile, crypto.randomBytes(32));
    assert.throws(() => store.getKeys('nvidia'), /Credential decryption failed/);
    assert.throws(() => store.addKey('nvidia', 'must-not-overwrite'), /Credential decryption failed/);
    assert.equal(fs.readFileSync(file, 'utf8'), before);
    fs.writeFileSync(masterFile, correctMaster);
  } finally {
    if (previous === undefined) delete process.env.CHLOQ_KEYSTORE_DIR; else process.env.CHLOQ_KEYSTORE_DIR = previous;
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
