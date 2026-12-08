import { open, readFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, dirname } from 'node:path';

async function digest(path) {
  const file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    const before = await file.stat({ bigint: true });
    if (!before.isFile()) throw Error();
    const hash = createHash('sha256');
    let bytes = 0n;
    for await (const chunk of file.createReadStream({ autoClose: false })) {
      bytes += BigInt(chunk.length);
      if (bytes > before.size) throw Error();
      hash.update(chunk);
    }
    const after = await file.stat({ bigint: true });
    if (bytes !== before.size || ['size', 'mtimeNs', 'ctimeNs'].some(k => before[k] !== after[k])) throw Error();
    return hash.digest('hex');
  } finally {
    await file.close();
  }
}

async function main([manifest, ...extra]) {
  if (!manifest || extra.length) throw Error();
  const entries = JSON.parse(await readFile(manifest, 'utf8'));
  const ids = new Set();
  if (!Array.isArray(entries) || !entries.length || entries.some(pin => {
    if (!pin || typeof pin.id !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(pin.id)
      || ids.has(pin.id) || typeof pin.path !== 'string' || !pin.path
      || typeof pin.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(pin.sha256)) return true;
    ids.add(pin.id);
    return false;
  })) throw Error();
  const pins = [];
  for (const pin of entries) {
    let status;
    try {
      status = await digest(resolve(dirname(manifest), pin.path)) === pin.sha256 ? 'MATCH' : 'MISMATCH';
    } catch { status = 'UNREADABLE_OR_CHANGED'; }
    pins.push({ id: pin.id, status });
  }
  process.exitCode = pins.every(pin => pin.status === 'MATCH') ? 0 : 2;
  console.log(JSON.stringify({ scope: 'file-pin-integrity-only', pins }));
}

main(process.argv.slice(2)).catch(() => {
  console.error('INVALID_OR_UNREADABLE_PIN_MANIFEST');
  process.exitCode = 2;
});
