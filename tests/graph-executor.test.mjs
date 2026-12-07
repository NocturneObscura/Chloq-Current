import test from 'node:test';
import assert from 'node:assert/strict';
import { executeToolGraph } from '../backend/graphExecutor.js';
import { CapacityLedger } from '../backend/capacityLedger.js';
import { contentHash } from '../backend/frozenEvidence.js';
const graph = () => ({ version: 1, tasks: [{ id: 'calc', purpose: 'convert length', dependencies: [],
  permittedExecutors: ['tool'], evidenceRequirements: [], outputs: ['value', 'unit'], toolId: 'unit_conversion',
  inputs: Object.entries({ value: 250, from: 'cm', to: 'm' }).map(([name, value]) => ({ name, value, origin: 'user' })) }] });
test('special graph identifiers remain own entries and cannot mutate object prototypes',()=>{
  const plan=graph();plan.tasks[0].id='__proto__';
  plan.tasks.push({id:'constructor',purpose:'convert verified length',dependencies:['__proto__'],
    outputs:['value','unit'],evidenceRequirements:[],permittedExecutors:['tool'],toolId:'unit_conversion',
    inputs:[{name:'value',origin:'upstream',taskId:'__proto__',output:'value'},
      {name:'from',origin:'user',value:'m'},{name:'to',origin:'user',value:'km'}]});
  const before=Object.getOwnPropertyNames(Object.prototype);
  const result=executeToolGraph(plan,{enabled:true,availableRamMb:2000});
  assert.equal(Object.getPrototypeOf(result.results),null);
  assert.equal(Object.hasOwn(result.results,'__proto__'),true);
  assert.equal(Object.hasOwn(result.results,'constructor'),true);
  assert.equal(result.results.constructor.outputs.value,0.0025);
  assert.deepEqual(Object.getOwnPropertyNames(Object.prototype),before);
});
test('cancelled graph tasks never reserve capacity or claim supported output', () => {
  const controller=new AbortController();controller.abort();
  const ledger=new CapacityLedger();
  const result=executeToolGraph(graph(),{enabled:true,availableRamMb:2000,signal:controller.signal,ledger});
  assert.equal(result.results.calc.executionStatus,'cancelled');
  assert.equal(result.results.calc.reason,'REQUEST_CANCELLED');
  assert.equal(result.answer.supported.length,0);
  assert.equal(ledger.reservedRamMb,0);
});
test('tool graph is disabled by default and admission preserves ledger reservations', () => {
  assert.equal(executeToolGraph(graph()).executionStatus, 'disabled');
  const ledger = new CapacityLedger();
  const result = executeToolGraph(graph(), { enabled: true, availableRamMb: 1200, ledger, privateMode: true });
  assert.equal(result.results.calc.outputs.value, 2.5);
  assert.equal(ledger.reservedRamMb, 0);
  assert.equal(executeToolGraph(graph(), { enabled: true, availableRamMb: 900, ledger }).results.calc.reason, 'MEMORY_ADMISSION_REJECTED');
});
test('declared outputs and evidence requirements cannot silently be ignored', () => {
  const plan=graph();plan.tasks[0].outputs=['unsupported_output'];
  assert.equal(executeToolGraph(plan,{enabled:true,availableRamMb:2000}).results.calc.reason,'OUTPUT_SCHEMA_MISMATCH');
  plan.tasks[0].outputs=['value','unit'];plan.tasks[0].evidenceRequirements=['independent audit'];
  assert.equal(executeToolGraph(plan,{enabled:true,availableRamMb:2000}).results.calc.reason,'EVIDENCE_REQUIREMENT_UNSUPPORTED');
});
test('frozen retrieval and calculation stay distinct; missing quotes never become zero', () => {
  const capturedAt = '2026-10-02T00:00:00Z', content = 'ACME 2';
  const sources = { quote: { id: 'quote', identity: 'https://example.com/fixture', capturedAt, content,
    contentHash: contentHash(content), quote: { instrument: 'ACME', currency: 'USD', value: '2', timestamp: capturedAt, valueSpan: [5,6] } } };
  const plan = { version: 1, tasks: [
    { id: 'retrieve', purpose: 'check frozen quote', dependencies: [], outputs: ['value','currency'], evidenceRequirements: [], permittedExecutors: ['tool'], toolId: 'frozen_quote',
      inputs: [{ name:'sourceId',origin:'user',value:'quote' },{ name:'instrument',origin:'user',value:'ACME' }] },
    { id: 'calculate', purpose: 'calculate supplied equation', dependencies: ['retrieve'], outputs: ['value','unit'], evidenceRequirements: [], permittedExecutors: ['tool'], toolId: 'exact_power_sum',
      inputs: [{ name:'x',origin:'upstream',taskId:'retrieve',output:'value' },{ name:'y',origin:'user',value:'3' },{ name:'exponent',origin:'user',value:2 }] }
  ] };
  const options = { enabled:true,availableRamMb:1200,frozenSources:sources,nowMs:Date.parse(capturedAt) };
  assert.equal(executeToolGraph(plan, options).results.calculate.outputs.value, '13');
  plan.tasks[0].inputs.push({name:'requireAuditedExtraction',origin:'user',value:true});
  assert.equal(executeToolGraph(plan,options).results.retrieve.reason,'INVALID_INPUT_BINDING');
  assert.equal(executeToolGraph(plan,options).answer.supported.length,0);
  plan.tasks[0].inputs.pop();
  assert.ok(executeToolGraph(plan, options).answer.supported[0].assumptions.includes(
    'Quote instrument, currency and timestamp are fixture metadata, not independently audited extraction'));
  const missing = executeToolGraph(plan, { ...options,frozenSources:{} });
  assert.equal(missing.results.retrieve.verdict,'insufficient_evidence');
  assert.equal(missing.results.calculate.reason,'DEPENDENCY_UNVERIFIED');
  plan.tasks.splice(1,0,{...plan.tasks[0],id:'retrieve-other',inputs:[{name:'sourceId',origin:'user',value:'other'},{name:'instrument',origin:'user',value:'OTHER'}]});
  plan.tasks[2].dependencies.push('retrieve-other');
  plan.tasks[2].inputs[1]={name:'y',origin:'upstream',taskId:'retrieve-other',output:'value'};
  const otherContent='OTHER 3';
  sources.other={...sources.quote,id:'other',content:otherContent,contentHash:contentHash(otherContent),quote:{...sources.quote.quote,instrument:'OTHER',currency:'EUR',value:'3',valueSpan:[6,7]}};
  assert.equal(executeToolGraph(plan,options).results.calculate.reason,'QUOTE_UNIT_OR_TIME_MISMATCH');
});
test('failed unit validation blocks dependent calculation and releases capacity', () => {
  const plan = graph(); plan.tasks[0].inputs[2].value = 's';
  plan.tasks.push({ ...plan.tasks[0], id: 'next', dependencies: ['calc'], inputs: [{ name: 'value', origin: 'upstream', taskId: 'calc', output: 'value' }] });
  const ledger = new CapacityLedger();
  const result = executeToolGraph(plan, { enabled: true, availableRamMb: 1200, ledger });
  assert.equal(result.results.calc.executionStatus, 'failed');
  assert.equal(result.results.next.reason, 'DEPENDENCY_INCOMPLETE');
  assert.equal(ledger.reservedRamMb, 0);
});

test('dependency assumptions and limitations survive into the assembled answer', () => {
  const plan = graph();
  plan.tasks.push({ id:'square',purpose:'square converted numeric value',dependencies:['calc'],
    outputs:['value','unit'],evidenceRequirements:[],permittedExecutors:['tool'],toolId:'exact_power_sum',
    inputs:[{name:'x',origin:'upstream',taskId:'calc',output:'value'},
      {name:'y',origin:'user',value:'0'},{name:'exponent',origin:'user',value:2}] });
  // exact arithmetic accepts decimal strings, not a silently coerced number.
  const rejected=executeToolGraph(plan,{enabled:true,availableRamMb:2000});
  assert.equal(rejected.results.square.executionStatus,'failed');
  plan.tasks[1]={id:'convert-again',purpose:'convert length again',dependencies:['calc'],
    outputs:['value','unit'],evidenceRequirements:[],permittedExecutors:['tool'],toolId:'unit_conversion',
    inputs:[{name:'value',origin:'upstream',taskId:'calc',output:'value'},
      {name:'from',origin:'user',value:'m'},{name:'to',origin:'user',value:'km'}]};
  const result=executeToolGraph(plan,{enabled:true,availableRamMb:2000});
  assert.equal(result.answer.supported[0].outputs.value,0.0025);
  plan.tasks[1].inputs[1].value='cm';
  const mismatched=executeToolGraph(plan,{enabled:true,availableRamMb:2000});
  assert.equal(mismatched.results['convert-again'].reason,'UPSTREAM_UNIT_MISMATCH');
  assert.equal(mismatched.answer.supported.length,0);
  assert.deepEqual(result.answer.supported[0].assumptions,
    ['Inputs supplied by caller; factual provenance is not certified']);
  assert.ok(result.answer.supported[0].limitations.includes('Linear units only; no temperature offsets or compound units'));
});
test('tool graph executes and releases capacity when global Web Crypto is unavailable',()=>{
 const descriptor=Object.getOwnPropertyDescriptor(globalThis,'crypto'),ledger=new CapacityLedger();
 try{
  Object.defineProperty(globalThis,'crypto',{value:undefined,configurable:true});
  const result=executeToolGraph(graph(),{enabled:true,availableRamMb:2000,ledger});
  assert.equal(result.results.calc.executionStatus,'completed');assert.equal(result.results.calc.outputs.value,2.5);assert.equal(ledger.reservedRamMb,0);
 }finally{if(descriptor)Object.defineProperty(globalThis,'crypto',descriptor);else delete globalThis.crypto;}
});
