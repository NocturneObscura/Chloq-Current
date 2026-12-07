import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const p = path.join(__dirname, 'keys_test_write.tmp');

console.log('Path:', p);
console.log('Dir exists:', fs.existsSync(path.dirname(p)));

// Test 1: plain writeFileSync (same as keyStore.js uses)
try {
  fs.writeFileSync(p, '{"test":true}', 'utf8');
  console.log('Test 1 (string encoding): PASS');
  fs.unlinkSync(p);
} catch (e) {
  console.log('Test 1 FAILED:', e.message);
}

// Test 2: with options object
try {
  fs.writeFileSync(p, '{"test":true}', { encoding: 'utf8', flag: 'w' });
  console.log('Test 2 (options object): PASS');
  fs.unlinkSync(p);
} catch (e) {
  console.log('Test 2 FAILED:', e.message);
}

// Test 3: Buffer write
try {
  fs.writeFileSync(p, Buffer.from('{"test":true}', 'utf8'));
  console.log('Test 3 (Buffer): PASS');
  fs.unlinkSync(p);
} catch (e) {
  console.log('Test 3 FAILED:', e.message);
}
