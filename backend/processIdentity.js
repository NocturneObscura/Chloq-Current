import fs from 'node:fs';

export function parseStartTime(stat) {
  const end = stat.lastIndexOf(')');
  const fields = stat.slice(end + 2).trim().split(/\s+/);
  if (end < 0 || !/^\d+$/.test(fields[19] || '')) throw new Error('Invalid process identity');
  return fields[19];
}

export function processIdentity(pid) {
  if (!Number.isInteger(pid) || pid <= 1) throw new Error('Invalid PID');
  return { pid, startTime: parseStartTime(fs.readFileSync(`/proc/${pid}/stat`, 'utf8')),
    bootId: fs.readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim() };
}

export function sameProcess(expected, actual) {
  const valid = identity => identity && Number.isInteger(identity.pid) && identity.pid > 1 &&
    typeof identity.startTime === 'string' && /^\d+$/.test(identity.startTime) &&
    typeof identity.bootId === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(identity.bootId);
  return Boolean(valid(expected) && valid(actual) && expected.pid === actual.pid &&
    expected.startTime === actual.startTime && expected.bootId === actual.bootId);
}
