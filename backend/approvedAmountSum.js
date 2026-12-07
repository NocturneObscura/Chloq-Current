const headerText = 'Sum approved amounts:';

export function isApprovedAmountCommand(command) {
  const input = command.trim();
  return input === headerText || input.startsWith(headerText + '\n') ||
    input.startsWith(headerText + '\r\n');
}

// Bound both parsing work and integer size at the planner and executor.
export function sumApprovedAmounts(command) {
  if (typeof command !== 'string' || command.length > 4000) return null;
  const [header, ...rows] = command.trim().split(/\r?\n/);
  if (header !== headerText || rows.length < 1 || rows.length > 64) return null;

  const ids = new Set();
  let total = 0n;
  for (const row of rows) {
    const match = /^([A-Z][A-Z0-9_-]{0,15}) \| (APPROVED|PENDING|REJECTED) \| ([+-]?\d{1,18})$/.exec(row);
    if (!match) return null;
    const [, id, status, amount] = match;
    if (ids.has(id)) return null;
    ids.add(id);
    if (status === 'APPROVED') total += BigInt(amount);
  }
  return total.toString();
}
