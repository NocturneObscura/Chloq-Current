import { sumApprovedAmounts } from './approvedAmountSum.js';
import { exactPowerSum } from './exactTools.js';
import { evaluateArithmeticExpression } from './exactArithmetic.js';

const units = Object.freeze({ m: ['length', 1], cm: ['length', 0.01], km: ['length', 1000],
  s: ['time', 1], min: ['time', 60], kg: ['mass', 1], g: ['mass', 0.001] });
const definitions = Object.freeze({
  constant_power_root: { deadlineMs: 1000, estimatedRamMb: 16, network: false, privateAllowed: true },
  exact_power_sum: { deadlineMs: 1000, estimatedRamMb: 16, network: false, privateAllowed: true },
  approved_amount_sum: { deadlineMs: 1000, estimatedRamMb: 16, network: false, privateAllowed: true },
  exact_arithmetic: { deadlineMs: 1000, estimatedRamMb: 16, network: false, privateAllowed: true },
  unit_conversion: { deadlineMs: 1000, estimatedRamMb: 16, network: false, privateAllowed: true },
  kinetic_energy: { deadlineMs: 1000, estimatedRamMb: 16, network: false, privateAllowed: true, family: 'physics' }
});
export function describeTools() {
  return Object.entries(definitions).map(([id, specification]) => ({ id, ...specification }));
}
export function runRegisteredTool(id, input, { privateMode = false } = {}) {
  const definition = Object.hasOwn(definitions, id) ? definitions[id] : null;
  if (!definition) throw new Error('UNKNOWN_TOOL');
  if (privateMode && !definition.privateAllowed) throw new Error('PRIVATE_TOOL_DENIED');
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('INVALID_TOOL_INPUT');
  const required = id === 'constant_power_root' ? ['constant','exponent','root'] : id === 'exact_power_sum' ? ['x','y','exponent'] :
    id === 'exact_arithmetic' ? ['expression'] : id === 'approved_amount_sum' ? ['command'] : id === 'kinetic_energy' ? ['mass','velocity'] : ['value','from','to'];
  if (Object.keys(input).length !== required.length || required.some(key => !Object.hasOwn(input,key)))
    throw new Error('INVALID_TOOL_INPUT_SCHEMA');
  let value, unit = null, precision;
  if (id === 'constant_power_root') {
    if (!['pi','e'].includes(input.constant) || !Number.isInteger(input.exponent) ||
        input.exponent < 1 || input.exponent > 100 || !Number.isInteger(input.root) ||
        input.root < 2 || input.root > 10) throw new Error('INVALID_TOOL_INPUT');
    value = (input.constant === 'pi' ? Math.PI : Math.E) ** (input.exponent / input.root);
    precision = 'IEEE754_double';
  } else if (id === 'exact_power_sum') {
    if (typeof input.x !== 'string' || typeof input.y !== 'string' ||
        !/^\d+(?:\.\d+)?$/.test(input.x) || !/^\d+(?:\.\d+)?$/.test(input.y) ||
        input.x.replace('.', '').length > 12 || input.y.replace('.', '').length > 12 ||
        !Number.isInteger(input.exponent) || input.exponent < 1 || input.exponent > 4096) throw new Error('INVALID_TOOL_INPUT');
    value = exactPowerSum(input.x, input.y, input.exponent);
    precision = 'exact_decimal';
  } else if (id === 'approved_amount_sum') {
    value = sumApprovedAmounts(input.command);
    if (value === null) throw new Error('INVALID_TOOL_INPUT');
    precision = 'exact_integer';
  } else if (id === 'exact_arithmetic') {
    ({ value, precision } = evaluateArithmeticExpression(input.expression));
  } else if (id === 'kinetic_energy') {
    for (const quantity of [input.mass,input.velocity]) {
      if (!quantity || typeof quantity !== 'object' || Array.isArray(quantity) ||
          Object.keys(quantity).length !== 2 || !Object.hasOwn(quantity,'value') || !Object.hasOwn(quantity,'unit'))
        throw new Error('INVALID_TOOL_INPUT_SCHEMA');
    }
    if (!input.mass || !input.velocity || input.mass.unit !== 'kg' || input.velocity.unit !== 'm/s') throw new Error('UNIT_DIMENSION_MISMATCH');
    if (!Number.isFinite(input.mass.value) || input.mass.value < 0 || input.mass.value > 1e9 ||
        !Number.isFinite(input.velocity.value) || Math.abs(input.velocity.value) > 1e6) throw new Error('INVALID_TOOL_INPUT');
    value = 0.5 * input.mass.value * input.velocity.value ** 2;
    unit = 'J'; precision = 'IEEE754_double';
  } else {
    const from = Object.hasOwn(units, input.from) ? units[input.from] : null;
    const to = Object.hasOwn(units, input.to) ? units[input.to] : null;
    if (!from || !to || !Number.isFinite(input.value) || Math.abs(input.value) > 1e12) throw new Error('INVALID_TOOL_INPUT');
    if (from[0] !== to[0]) throw new Error('UNIT_DIMENSION_MISMATCH');
    value = input.value * from[1] / to[1]; unit = input.to;
    precision = 'IEEE754_double';
  }
  return { executionStatus: 'completed', verdict: 'supported', executionKind: 'deterministic_tool',
    toolId: id, outputs: { value, unit }, precision, assumptions: ['Inputs supplied by caller; factual provenance is not certified'],
    limitations: id === 'approved_amount_sum' ? ['Exact unitless sum of rows marked APPROVED in the supplied table'] : id === 'exact_arithmetic' ? ['Exact arithmetic on the supplied literal expression'] : id === 'constant_power_root' ? ['Approximate positive real root of a bounded pi or e power; not symbolic exact arithmetic'] : id === 'kinetic_energy' ? ['Classical translational kinetic energy only; no relativity, rotation or simulation'] : id === 'unit_conversion' ? ['Linear units only; no temperature offsets or compound units'] : ['Nonnegative bounded decimal operands only'],
    evidence: [], networkAccess: false };
}
