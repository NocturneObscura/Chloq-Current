import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

// Metadata only: never maps or reads the tensor payload.
export function inspectSafetensors(path) {
  const fd = fs.openSync(path, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    const prefix = Buffer.alloc(8);
    if (fs.readSync(fd, prefix, 0, 8, 0) !== 8) throw new Error('Truncated prefix');
    const length = prefix.readBigUInt64LE();
    if (length < 2n || length > 16777216n || length > BigInt(size - 8)) throw new Error('Invalid or oversized header');
    const bytes = Buffer.alloc(Number(length));
    if (fs.readSync(fd, bytes, 0, bytes.length, 8) !== bytes.length) throw new Error('Truncated header');
    const header = JSON.parse(bytes.toString('utf8'));
    if (!header || typeof header !== 'object' || Array.isArray(header)) throw new Error('Invalid header');
    let parameters = 0n;
    const dtypes = new Set();
    const tensors = [];
    const widths = { BOOL: 1, U8: 1, I8: 1, F8_E4M3: 1, F8_E5M2: 1,
      I16: 2, U16: 2, F16: 2, BF16: 2, I32: 4, U32: 4, F32: 4, I64: 8, U64: 8, F64: 8 };
    for (const [name, tensor] of Object.entries(header)) {
      if (name === '__metadata__') continue;
      if (!tensor || !Array.isArray(tensor.shape) || !tensor.shape.every(n => Number.isSafeInteger(n) && n >= 0)
        || typeof tensor.dtype !== 'string' || !Array.isArray(tensor.data_offsets) || tensor.data_offsets.length !== 2
        || !tensor.data_offsets.every(n => Number.isSafeInteger(n) && n >= 0)
        || tensor.data_offsets[0] > tensor.data_offsets[1]
        || tensor.data_offsets[1] > size - 8 - Number(length)) throw new Error('Invalid tensor metadata');
      const count = tensor.shape.reduce((a, n) => a * BigInt(n), 1n);
      const width = widths[tensor.dtype];
      if (!Object.hasOwn(widths, tensor.dtype) || BigInt(tensor.data_offsets[1] - tensor.data_offsets[0]) !== count * BigInt(width))
        throw new Error('Unsupported dtype or inconsistent tensor byte length');
      parameters += count;
      dtypes.add(tensor.dtype);
      tensors.push({ name, shape: tensor.shape, dtype: tensor.dtype });
    }
    const ranges = tensors.map(t => header[t.name].data_offsets).sort((a, b) => a[0] - b[0]);
    let end = 0;
    for (const [start, stop] of ranges) {
      if (start !== end) throw new Error('Overlapping or noncontiguous tensor data');
      end = stop;
    }
    if (end !== size - 8 - Number(length)) throw new Error('Unaccounted tensor payload');
    return { fileBytes: size, headerBytes: Number(length), tensorCount: tensors.length,
      storedParameters: parameters.toString(), dtypes: [...dtypes].sort(), tensors,
      scope: 'Untrusted metadata inspection only; not weight integrity, inference or quality verification' };
  } finally { fs.closeSync(fd); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 3) throw new Error('Usage: node scripts/inspect_safetensors.mjs FILE');
    console.log(JSON.stringify(inspectSafetensors(process.argv[2]), null, 2));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
