import {assertRequestBudget} from './requestCancellation.js';
import { searchWeb } from './webSearch.js';

// Deliberately bounded grammar, not eval or executable model-generated code.
export function parsePowerTask(text) {
  if (typeof text !== 'string' || text.length > 4000) return null;
  const expression = text.match(/\bx\s*\^\s*(\d+)\s*\+\s*y\s*\^\s*(\d+)\s*=\s*z\b/i);
  const x = text.match(/\bx\s*=\s*([a-zA-Z][a-zA-Z0-9.-]*|\d+(?:\.\d+)?)/i)?.[1];
  const y = text.match(/\by\s*=\s*([a-zA-Z][a-zA-Z0-9.-]*|\d+(?:\.\d+)?)/i)?.[1];
  if (!expression || !x || !y) return null;
  const exponent = Number(expression[1]);
  if (exponent !== Number(expression[2]) || exponent < 1 || exponent > 4096) return null;
  if ([x, y].some(v => v.length > 40)) return null;
  const numeric = [x, y].every(v => /^\d+(?:\.\d+)?$/.test(v) && v.replace('.', '').length <= 12);
  if (numeric && !/^\s*x\s*=\s*\d+(?:\.\d+)?\s*(?:and\s+|,\s*)?y\s*=\s*\d+(?:\.\d+)?\s*(?:;\s*)?x\s*\^\s*\d+\s*\+\s*y\s*\^\s*\d+\s*=\s*z[.!]?\s*$/i.test(text)) return null;
  return { x, y, exponent, numeric };
}

export function exactPowerSum(x, y, exponent) {
  const parsed = parsePowerTask(`x=${x} y=${y} x^${exponent}+y^${exponent}=z`);
  if (!parsed?.numeric) throw new Error('Bounded nonnegative numeric inputs required');
  const scale = Math.max((x.split('.')[1] || '').length, (y.split('.')[1] || '').length);
  const integer = value => BigInt(value.replace('.', '') + '0'.repeat(scale - (value.split('.')[1] || '').length));
  const total = integer(x) ** BigInt(exponent) + integer(y) ** BigInt(exponent);
  const places = scale * exponent;
  if (!places) return total.toString();
  const digits = total.toString().padStart(places + 1, '0');
  return `${digits.slice(0, -places)}.${digits.slice(-places)}`.replace(/0+$/, '').replace(/\.$/, '');
}

export async function executePowerTool(description, taskId, search = searchWeb, {signal} = {}) {
  assertRequestBudget(signal);
  const task = parsePowerTask(description);
  if (!task) throw new Error('Unsupported exact-tool grammar');
  let output, searched = false;
  if (task.numeric) output = `z = ${exactPowerSum(task.x, task.y, task.exponent)}\nExact decimal arithmetic; inputs supplied by you, not independently verified market quotes.`;
  else {
    const results = await search(`current stock quote ${task.x} ${task.y} price timestamp currency`, undefined, {signal});
    assertRequestBudget(signal);
    searched = true;
    const sources = results.filter(r => /^https?:\/\//.test(r.url || '') && r.snippet).slice(0, 5);
    output = `The equation is preserved: z = x^${task.exponent} + y^${task.exponent}.\nI cannot verify timestamped market quotes for both inputs from search snippets alone. No value was invented or replaced with zero. Provide numeric x and y (same currency and quote time) to compute z exactly.\n\nSearch evidence, NOT verified current quotes:\n${sources.length ? sources.map(r => `${r.title}\n${r.url}\n${r.snippet}`).join('\n\n') : 'No usable sources returned.'}`;
  }
  return { taskId, hub: 'local', executed_hub: 'local', execution_status: 'completed', output,
    model_used: 'local:exact-power-tool', execution_kind: 'deterministic_tool', llm_inference: false,
    web_augmented: searched, calculation_completed: task.numeric };
}
