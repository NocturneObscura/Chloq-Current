import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = path.join(root, 'logs', 'routing-outcomes.jsonl');
if (!fs.existsSync(file)) {
  console.log('No execution outcomes recorded yet. Use CHLOQ normally, then run this report again.');
  process.exit(0);
}

const rows = fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
const groups = new Map();
for (const row of rows) {
  const key = `${row.hub || 'unknown'} / ${row.model || 'unknown'}`;
  const group = groups.get(key) || { count: 0, successes: 0, durations: [] };
  group.count += 1;
  group.successes += row.success ? 1 : 0;
  if (Number.isFinite(row.duration_ms)) group.durations.push(row.duration_ms);
  groups.set(key, group);
}

console.log(`Recorded outcomes: ${rows.length}`);
for (const [key, group] of groups) {
  const sorted = group.durations.sort((a, b) => a - b);
  const median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : null;
  console.log(`${key}: n=${group.count}, success=${Math.round(group.successes / group.count * 100)}%, median=${median ?? 'n/a'} ms`);
}
console.log('Quality is not inferred automatically; add human or benchmark scores before tuning routing weights.');
