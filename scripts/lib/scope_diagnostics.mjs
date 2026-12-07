import fs from 'node:fs';
import path from 'node:path';

// Public synthetic experiment telemetry only. Missing counters stay unknown.
const memoryKeys = ['anon','file','workingset_refault_file','pgfault','pgmajfault'];
const eventKeys = ['low','high','max','oom','oom_kill'];
export function parseCounters(text, keys) {
  const result = Object.fromEntries(keys.map(key => [key, null]));
  if (typeof text !== 'string' || Buffer.byteLength(text) > 65536) return result;
  for (const line of text.split('\n')) {
    const [key, value, extra] = line.trim().split(/\s+/);
    if (!keys.includes(key) || extra !== undefined || !/^\d+$/.test(value ?? '')) continue;
    const number = Number(value);
    if (Number.isSafeInteger(number)) result[key] = number;
  }
  return result;
}
export function parsePressure(text) {
  const result = {some: null, full: null};
  if (typeof text !== 'string' || Buffer.byteLength(text) > 65536) return result;
  for (const line of text.split('\n')) {
    const [kind, ...fields] = line.trim().split(/\s+/);
    if (!['some','full'].includes(kind)) continue;
    const values = Object.fromEntries(fields.map(field => field.split('=')));
    const total = Number(values.total), avg10 = Number(values.avg10);
    if (/^\d+$/.test(values.total ?? '') && Number.isSafeInteger(total)
      && /^\d+(?:\.\d+)?$/.test(values.avg10 ?? '') && Number.isFinite(avg10) && avg10 >= 0 && avg10 <= 100)
      result[kind] = {totalUs: total, avg10Percent: avg10};
  }
  return result;
}
export function parseReadBytes(text) {
  if (typeof text !== 'string' || Buffer.byteLength(text) > 65536) return null;
  let total = 0, seen = false;
  const devices = new Set();
  for (const line of text.trim().split('\n')) {
    if (!line.trim()) continue;
    const [device, ...fields] = line.split(/\s+/);
    if (!/^\d+:\d+$/.test(device) || devices.has(device)) return null;
    devices.add(device);
    const matches = fields.filter(field => field.startsWith('rbytes='));
    if (matches.length !== 1 || !/^rbytes=\d+$/.test(matches[0])) return null;
    const match = matches[0];
    const value = Number(match.slice(7));
    if (!Number.isSafeInteger(value) || !Number.isSafeInteger(total + value)) return null;
    total += value; seen = true;
  }
  return seen ? total : null;
}
export function readScopeDiagnostics(group, root = '/sys/fs/cgroup') {
  if (typeof group !== 'string' || !group.startsWith('/') || group === '/'
    || group.split('/').some(part => part === '..' || part === '.') || group.includes('\0'))
    throw Error('Invalid scoped cgroup path');
  const base = path.resolve(root, `.${group}`);
  if (!base.startsWith(path.resolve(root) + path.sep)) throw Error('Outside cgroup root');
  const read = name => {
    let fd;
    try {
      fd = fs.openSync(path.join(base, name), fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
      const buffer = Buffer.alloc(65537);
      const size = fs.readSync(fd, buffer, 0, buffer.length, 0);
      return size <= 65536 ? buffer.subarray(0, size).toString('utf8') : null;
    } catch { return null; }
    finally { if (fd !== undefined) fs.closeSync(fd); }
  };
  const scalar = name => {
    const value = read(name)?.trim();
    const number = Number(value);
    return /^\d+$/.test(value ?? '') && Number.isSafeInteger(number) ? number : null;
  };
  return {memoryBytes: scalar('memory.current'),memoryPeakBytes:scalar('memory.peak'), swapBytes: scalar('memory.swap.current'),
    memory: parseCounters(read('memory.stat'), memoryKeys),
    events: parseCounters(read('memory.events'), eventKeys),
    pressure: parsePressure(read('memory.pressure')), readBytes: parseReadBytes(read('io.stat'))};
}
