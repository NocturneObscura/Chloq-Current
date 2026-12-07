import test from 'node:test';
import assert from 'node:assert/strict';
import { runRegisteredTool } from '../backend/toolRegistry.js';
import { executeToolGraph } from '../backend/graphExecutor.js';
test('bounded classical mechanics checks explicit units and assumptions', () => {
  const input = { mass: { value: 2, unit: 'kg' }, velocity: { value: 3, unit: 'm/s' } };
  assert.equal(runRegisteredTool('kinetic_energy', input).outputs.value, 9);
  assert.equal(runRegisteredTool('kinetic_energy', input).outputs.unit, 'J');
  assert.throws(() => runRegisteredTool('kinetic_energy', { ...input, mass: { value: 2, unit: 'g' } }), /UNIT_DIMENSION_MISMATCH/);
  assert.throws(() => runRegisteredTool('kinetic_energy', { ...input, mass: { value: -2, unit: 'kg' } }), /INVALID_TOOL_INPUT/);
  const graph = { version: 1, tasks: [{ id: 'energy', purpose: 'calculate energy', dependencies: [], outputs: ['value','unit'],
    evidenceRequirements: [], permittedExecutors: ['tool'], toolId: 'kinetic_energy',
    inputs: Object.entries(input).map(([name,value]) => ({ name,value,origin:'user' })) }] };
  assert.equal(executeToolGraph(graph, { enabled: true, availableRamMb: 1200 }).results.energy.executionStatus, 'blocked');
  assert.equal(executeToolGraph(graph, { enabled: true, physicsEnabled: true, availableRamMb: 1200 }).results.energy.outputs.value, 9);
});
