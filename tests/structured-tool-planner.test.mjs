import test from 'node:test';
import assert from 'node:assert/strict';
import { planStructuredTool } from '../backend/structuredToolPlanner.js';
import { executeToolGraph } from '../backend/graphExecutor.js';
import { orchestrate } from '../backend/executionOrchestrator.js';
test('natural constant roots use bounded shared math rather than a model',()=>{
  for(const [prompt,expected] of [['square root of pi',1.7724538509055159],
    ['cube root of e',1.3956124250860895],['square root of e',1.6487212707001282],
    ['cube root of pi',1.4645918875615231]]){
    const graph=planStructuredTool(prompt);
    assert.equal(graph.tasks[0].inputs.find(input=>input.name==='exponent').value,1);
    const result=executeToolGraph(graph,{enabled:true,availableRamMb:2000});
    assert.equal(result.executionStatus,'completed');
    assert.ok(Math.abs(result.answer.supported[0].outputs.value-expected)<1e-12);
  }
  for(const prompt of ['what is squared root of pi cubed','What is the square root of pi^3?']){
    const graph=planStructuredTool(prompt);
    const answer=executeToolGraph(graph,{enabled:true,availableRamMb:2000}).answer.supported[0];
    assert.ok(Math.abs(answer.outputs.value-5.568327996831708)<1e-12);
    assert.equal(answer.precision,'IEEE754_double');
  }
  for(const prompt of ['square root of pi^0','square root of pi^101','square root of pi cubed and check stock prices'])
    assert.equal(planStructuredTool(prompt),null);
  for(const [prompt,expected] of [['cube root of e cubed',Math.E],['square root of e squared',Math.E],['cube root of pi^3',Math.PI]]){
    const result=executeToolGraph(planStructuredTool(prompt),{enabled:true,availableRamMb:2000});
    assert.equal(result.executionStatus,'completed');
    assert.ok(Math.abs(result.answer.supported[0].outputs.value-expected)<1e-12);
  }
});
test('bounded planner parses complete requests without conjunction splitting', () => {
  const graph=planStructuredTool('Convert 250 cm to m');
  assert.equal(executeToolGraph(graph,{enabled:true,availableRamMb:2000}).answer.supported[0].outputs.value,2.5);
  assert.equal(planStructuredTool('Convert 250 cm to m and research stock prices'),null);
  assert.equal(planStructuredTool('Convert missing cm to m'),null);
  assert.equal(planStructuredTool('kinetic energy: mass=2 kg, velocity=3 m/s'),null);
  const physics=planStructuredTool('kinetic energy: mass=2 kg, velocity=3 m/s',{physicsEnabled:true});
  assert.equal(executeToolGraph(physics,{enabled:true,physicsEnabled:true,availableRamMb:2000}).answer.supported[0].outputs.value,9);
});
test('opt-in orchestration promotes only wholly supported structured requests', async () => {
  const previous=process.env.CHLOQ_ARCHITECTURE_V2;
  const metrics={cpu_usage_percent:20,ram_available_mb:2048,ram_free_mb:2048,ram_total_mb:8192,cpu_temp_celsius:45,battery_percent:100,is_plugged_in:true};
  try {
    process.env.CHLOQ_ARCHITECTURE_V2='1';
    const plan=await orchestrate('Convert 250 cm to m',{mockMode:true,metrics});
    assert.equal(plan.decomposition.tasks[0].selected_model,'local:structured-tool');
    assert.equal(plan.metadata.decomposition_source,'bounded_structured_parser');
    process.env.CHLOQ_ARCHITECTURE_V2='0';
    const legacy=await orchestrate('Convert 250 cm to m',{mockMode:true,metrics});
    assert.ok(legacy.decomposition.tasks.every(task=>task.selected_model!=='local:structured-tool'));
  } finally {if(previous===undefined)delete process.env.CHLOQ_ARCHITECTURE_V2;else process.env.CHLOQ_ARCHITECTURE_V2=previous;}
});
test('exact equation grammar preserves decimal strings and rejects partial coverage', () => {
  const prompt='x=0.1 and y=0.2; x^2+y^2=z';
  const graph=planStructuredTool(prompt);
  assert.equal(graph.tasks[0].purpose,prompt);
  assert.equal(graph.tasks[0].inputs[0].value,'0.1');
  assert.equal(executeToolGraph(graph,{enabled:true,availableRamMb:2000}).answer.supported[0].outputs.value,'0.05');
  for(const bad of ['x=2 and y=3; x^2+y^3=z','x=2 and y=3; x^0+y^0=z',
    'x=2 and y=3; x^4097+y^4097=z','x=2 and y=3; x^2+y^2=z and fetch prices',
    'fetch prices then x=2 and y=3; x^2+y^2=z'])
    assert.equal(planStructuredTool(bad),null);
});

test('explicit calculations keep precedence and signed decimals exact', () => {
  for (const [prompt, expected, precision] of [
    ['Calculate 5 * 3 + (4 - 2) * 2', '19', 'exact_decimal'],
    ['Calculate 9007199254740993 + 0.1 + 0.2.', '9007199254740993.3', 'exact_decimal'],
    ['Calculate -(2.4 + 0.6) / 8', '-0.375', 'exact_decimal'],
    ['Calculate 12 / 3 / 2', '2', 'exact_decimal'],
    ['Calculate 1 / 3 + 1 / 6', '0.5', 'exact_decimal'],
    ['Calculate 31 / 6', '31/6', 'exact_fraction']
  ]) {
    const graph = planStructuredTool(prompt);
    assert.ok(graph, prompt);
    const answer = executeToolGraph(graph, { enabled:true, availableRamMb:2000 }).answer;
    assert.equal(answer.supported[0]?.outputs.value, expected, prompt);
    assert.equal(answer.supported[0].precision, precision, prompt);
  }
});

test('arithmetic owns only complete, bounded expressions and marks division by zero unavailable', () => {
  for (const prompt of [
    '2 + 3', 'Calculate 2 + 3 and explain your work', 'Calculate 2 + 3\n4 + 5',
    'Calculate 2(3 + 4)', 'Calculate 1 2 + 3', 'Calculate 1e3 + 1',
    'Calculate 2 ** 3', 'Calculate (2 + 3', 'Calculate ' + '1'.repeat(161)
  ]) assert.equal(planStructuredTool(prompt), null, prompt);
  const graph = planStructuredTool('Calculate 2 / (3 - 3)');
  assert.ok(graph);
  const result = executeToolGraph(graph, { enabled:true, availableRamMb:2000 });
  assert.equal(result.answer.status, 'insufficient_evidence');
  assert.equal(result.answer.unresolved[0].reason, 'TOOL_VALIDATION_FAILED');
});

test('the expression tool accepts only one stand-alone literal input', () => {
  const graph = planStructuredTool('Calculate 2 + 3');
  assert.ok(graph);
  const task = graph.tasks[0];
  graph.tasks.push({
    ...task, id:'tool-2', dependencies:[task.id],
    inputs:[{ name:'expression', origin:'upstream', taskId:task.id, output:'value' }]
  });
  const result = executeToolGraph(graph, { enabled:true, availableRamMb:2000 });
  assert.equal(result.results['tool-2'].reason, 'INVALID_INPUT_BINDING');
});

test('approved totals use exact signed values from a complete typed table', () => {
  const prefix = 'Sum approved amounts:\n';
  const table = 'A | APPROVED | +9007199254740993\nB | PENDING | +11\nC | APPROVED | -9007199254740995';
  for (const [rows, answer] of [[table, '-2'], [table.replaceAll('APPROVED', 'REJECTED'), '0']]) {
    const graph = planStructuredTool(prefix + rows);
    assert.equal(graph?.tasks[0].toolId, 'approved_amount_sum');
    const result = executeToolGraph(graph, { enabled:true, availableRamMb:2000 });
    assert.equal(result.answer.supported[0].outputs.value, answer);
  }
  for (const rows of [
    table + '\nA | APPROVED | +1', table + '\nDo it tomorrow', table.replace('PENDING', 'UNKNOWN'),
    table.replace('+11', '11 USD'), table.replace('+11', '+1.1'), 'A was approved for +1', ''
  ]) assert.equal(planStructuredTool(prefix + rows), null);
  const graph = planStructuredTool(prefix + table);
  graph.tasks[0].inputs[0].value = prefix + table + '\nA | APPROVED | +1';
  assert.equal(executeToolGraph(graph, { enabled:true, availableRamMb:2000 }).answer.status, 'insufficient_evidence');
});
