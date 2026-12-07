import test from 'node:test';
import assert from 'node:assert/strict';
import { describeTools, runRegisteredTool } from '../backend/toolRegistry.js';
test('allowlisted tools expose resources and return separate execution and verification', () => {
  assert.ok(describeTools().every(tool => tool.network === false && tool.deadlineMs > 0));
  const result = runRegisteredTool('exact_power_sum', { x: '0.1', y: '0.2', exponent: 2 }, { privateMode: true });
  assert.equal(result.outputs.value, '0.05');
  assert.equal(result.verdict, 'supported');
  assert.equal(result.precision, 'exact_decimal');
  assert.throws(() => runRegisteredTool('__proto__', {}), /UNKNOWN_TOOL/);
  assert.throws(() => runRegisteredTool('exact_power_sum', { x: '2abc', y: '3', exponent: 2 }), /INVALID_TOOL_INPUT/);
});
test('tool schemas never silently discard additional constraints or inherited operands', () => {
  assert.throws(()=>runRegisteredTool('unit_conversion',{value:2,from:'m',to:'cm',constraint:'round upward'}),/INPUT_SCHEMA/);
  assert.throws(()=>runRegisteredTool('exact_power_sum',Object.create({x:'2',y:'3',exponent:2})),/INPUT_SCHEMA/);
  assert.throws(()=>runRegisteredTool('kinetic_energy',{mass:{value:2,unit:'kg',relativistic:true},velocity:{value:3,unit:'m/s'}}),/INPUT_SCHEMA/);
});
test('unit conversion checks dimensional consistency and states precision limits', () => {
  assert.equal(runRegisteredTool('unit_conversion', { value: 250, from: 'cm', to: 'm' }).outputs.value, 2.5);
  assert.throws(() => runRegisteredTool('unit_conversion', { value: 1, from: 'kg', to: 's' }), /UNIT_DIMENSION_MISMATCH/);
  assert.throws(() => runRegisteredTool('unit_conversion', { value: NaN, from: 'kg', to: 'g' }), /INVALID_TOOL_INPUT/);
});
