import test from 'node:test';
import assert from 'node:assert/strict';
import { intactTaskGraph, validateTaskGraph, resolveTaskInputs } from '../backend/taskGraph.js';
test('intact fallback preserves equations, conjunctions and constraints without splitting', () => {
  const prompt = 'x=2 and y=3; x^100+y^100=z, keep units and do not invent prices';
  const graph = intactTaskGraph(prompt, { privateMode: true });
  assert.equal(graph.tasks[0].inputs[0].value, prompt);
  assert.deepEqual(graph.tasks[0].permittedExecutors, ['local']);
  assert.equal(validateTaskGraph(graph).valid, true);
});
test('malformed producer schemas fail closed without throwing', () => {
  const graph = intactTaskGraph('request');
  graph.tasks[0].outputs = {};
  graph.tasks.push({ ...intactTaskGraph('next').tasks[0], id:'next',dependencies:['task-1'],inputs:[{origin:'upstream',taskId:'task-1',output:'answer'}] });
  assert.doesNotThrow(() => validateTaskGraph(graph));
  assert.equal(validateTaskGraph(graph).valid,false);
  for(const bad of [null,[],{}, {version:1,tasks:[null]}, {version:1,tasks:[{}]}]) {
    assert.doesNotThrow(() => validateTaskGraph(bad));
    assert.equal(validateTaskGraph(bad).valid,false);
  }
});
test('dependency handoffs require supported outputs and preserve real zero values', () => {
  const graph = intactTaskGraph('Retrieve then calculate');
  graph.tasks.push({ ...graph.tasks[0], id: 'task-2', dependencies: ['task-1'],
    inputs: [{ origin: 'upstream', taskId: 'task-1', output: 'answer' }] });
  assert.equal(resolveTaskInputs(graph, 'task-2').reason, 'DEPENDENCY_INCOMPLETE');
  const results = { 'task-1': { executionStatus: 'completed', verdict: 'insufficient_evidence', outputs: { answer: 0 } } };
  assert.equal(resolveTaskInputs(graph, 'task-2', results).reason, 'DEPENDENCY_UNVERIFIED');
  results['task-1'].verdict = 'supported';
  assert.equal(resolveTaskInputs(graph, 'task-2', results).inputs[0].value, 0);
  delete results['task-1'].outputs.answer;
  assert.equal(resolveTaskInputs(graph, 'task-2', results).reason, 'MISSING_UPSTREAM_VALUE');
});
test('graph rejects absent provenance, missing outputs and cycles', () => {
  const graph = intactTaskGraph('Calculate');
  graph.tasks[0].inputs.push({ origin: 'upstream', taskId: 'missing', output: 'value' });
  assert.ok(validateTaskGraph(graph).issues.includes('MISSING_UPSTREAM_OUTPUT'));
  graph.tasks[0].inputs = [{ origin: 'user' }];
  assert.ok(validateTaskGraph(graph).issues.includes('MISSING_INPUT'));
  graph.tasks[0].dependencies = ['task-1'];
  assert.ok(validateTaskGraph(graph).issues.includes('CYCLIC_DEPENDENCY'));
});

test('source handoffs fail closed on absent stores and inherited source values', () => {
  const graph=intactTaskGraph('Use evidence');
  graph.tasks[0].inputs=[{origin:'source',sourceId:'quote',name:'value'}];
  for(const sources of [null,undefined,{},Object.create({quote:{verdict:'supported',value:7}})])
    assert.equal(resolveTaskInputs(graph,'task-1',{},sources).reason,'SOURCE_UNVERIFIED');
  assert.equal(resolveTaskInputs(graph,'task-1',{}, {quote:{verdict:'supported',value:0}}).inputs[0].value,0);
});
