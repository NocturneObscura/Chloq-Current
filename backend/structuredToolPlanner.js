import { sumApprovedAmounts } from './approvedAmountSum.js';
import { parseArithmeticExpression } from './exactArithmetic.js';

export function planStructuredTool(prompt, { physicsEnabled = false } = {}) {
  if (typeof prompt !== 'string' || prompt.length > 4000) return null;
  let toolId, values;
  const constantRoot = prompt.trim().match(/^(?:what is\s+(?:the\s+)?)?(square(?:d)?|cube) root of (pi|e)(?:\s+(squared|cubed)|\s*\^\s*(\d{1,3}))?[.!?]?$/i);
  const conversion = prompt.trim().match(/^convert\s+(-?\d+(?:\.\d+)?)\s+(m|cm|km|s|min|kg|g)\s+to\s+(m|cm|km|s|min|kg|g)[.!]?$/i);
  const energy = prompt.trim().match(/^kinetic energy:\s*mass\s*=\s*(\d+(?:\.\d+)?)\s*kg\s*,\s*velocity\s*=\s*(-?\d+(?:\.\d+)?)\s*m\/s[.!]?$/i);
  const power = prompt.trim().match(/^x\s*=\s*(\d+(?:\.\d+)?)\s*(?:and|,)\s*y\s*=\s*(\d+(?:\.\d+)?)\s*;\s*x\s*\^\s*(\d{1,4})\s*\+\s*y\s*\^\s*(\d{1,4})\s*=\s*z[.!]?$/i);
  const exponent=constantRoot ? Number(constantRoot[4] ||
    (constantRoot[3]?.toLowerCase()==='cubed'?3:constantRoot[3]?.toLowerCase()==='squared'?2:1)) : null;
  if (constantRoot && exponent <= 100 && exponent >= 1) {
    toolId='constant_power_root'; values={constant:constantRoot[2].toLowerCase(),
      exponent,
      root:constantRoot[1].toLowerCase()==='cube'?3:2};
  }
  else if (conversion) { toolId = 'unit_conversion'; values = { value: Number(conversion[1]), from: conversion[2].toLowerCase(), to: conversion[3].toLowerCase() }; }
  else if (energy && physicsEnabled) { toolId = 'kinetic_energy'; values = { mass: { value: Number(energy[1]), unit: 'kg' }, velocity: { value: Number(energy[2]), unit: 'm/s' } }; }
  else if (power && Number(power[3]) === Number(power[4]) && Number(power[3]) >= 1 &&
      Number(power[3]) <= 4096 && power[1].replace('.', '').length <= 12 && power[2].replace('.', '').length <= 12) {
    toolId = 'exact_power_sum'; values = { x: power[1], y: power[2], exponent: Number(power[3]) };
  }
  else if (sumApprovedAmounts(prompt) !== null) {
    toolId = 'approved_amount_sum'; values = { command: prompt };
  }
  else {
    const expression = prompt.trim().match(/^calculate[ \t]+(.+?)[.?]?$/i)?.[1].trim();
    // Only complete supported grammar is promoted. Other equations stay intact.
    if (parseArithmeticExpression(expression) === null) return null;
    toolId = 'exact_arithmetic'; values = { expression };
  }
  return { version: 1, decomposition: 'bounded_structured_parser', capability: 'deterministic_tool', tasks: [{
    id: 'tool-1', purpose: prompt, toolId, dependencies: [], outputs: ['value','unit'],
    evidenceRequirements: [], permittedExecutors: ['tool'],
    inputs: Object.entries(values).map(([name,value]) => ({ name,value,origin:'user' }))
  }] };
}
