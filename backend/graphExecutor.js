import {randomUUID} from 'node:crypto';
import {assertRequestBudget} from './requestCancellation.js';
import { validateTaskGraph, resolveTaskInputs } from './taskGraph.js';
import { describeTools, runRegisteredTool } from './toolRegistry.js';
import { capacityLedger } from './capacityLedger.js';
import { verifyFrozenQuote } from './frozenEvidence.js';
import { assembleVerifiedResults } from './verifiedAssembly.js';

// First slice: no models, cloud, retrieval or generated code. Disabled by default.
export function executeToolGraph(graph, { enabled = false, availableRamMb,
  privateMode = false, physicsEnabled = false, frozenSources = {}, nowMs = Date.now(), osReserveMb = 900, ledger = capacityLedger, signal } = {}) {
  if (!enabled) return { executionStatus: 'disabled', results: {} };
  if (!Number.isFinite(osReserveMb) || osReserveMb < 900) return { executionStatus: 'blocked', reason: 'INVALID_OS_RESERVE', results: {} };
  const validation = validateTaskGraph(graph);
  if (!validation.valid) return { executionStatus: 'blocked', reason: 'INVALID_GRAPH', issues: validation.issues, results: {} };
  const results = Object.create(null), pending = new Set(graph.tasks.map(task => task.id));
  const definitions = describeTools();
  while (pending.size) {
    let progressed = false;
    for (const task of graph.tasks) {
      if (!pending.has(task.id) || task.dependencies.some(id => pending.has(id))) continue;
      progressed = true; pending.delete(task.id);
      let cancelled=false;try{assertRequestBudget(signal);}catch{cancelled=true;}
      if (cancelled) {
        results[task.id]={executionStatus:'cancelled',verdict:'insufficient_evidence',reason:'REQUEST_CANCELLED'};
        continue;
      }
      if (['exact_arithmetic', 'approved_amount_sum'].includes(task.toolId) &&
          (task.dependencies.length || task.inputs.length !== 1 || task.inputs[0].origin !== 'user')) {
        results[task.id] = { executionStatus: 'blocked', verdict: 'insufficient_evidence', reason:'INVALID_INPUT_BINDING' }; continue;
      }
      const handoff = resolveTaskInputs(graph, task.id, results);
      if (!handoff.ready) { results[task.id] = { executionStatus: 'blocked', verdict: 'insufficient_evidence', reason: handoff.reason }; continue; }
      if (task.evidenceRequirements.length) {
        results[task.id] = { executionStatus:'blocked',verdict:'insufficient_evidence',reason:'EVIDENCE_REQUIREMENT_UNSUPPORTED' }; continue;
      }
      const definition = task.toolId === 'frozen_quote' ? { estimatedRamMb: 16 } : definitions.find(tool => tool.id === task.toolId);
      if (!definition || (definition.family === 'physics' && !physicsEnabled) || !task.permittedExecutors.includes('tool')) {
        results[task.id] = { executionStatus: 'blocked', verdict: 'insufficient_evidence', reason: 'UNSUPPORTED_EXECUTOR' }; continue;
      }
      const input = Object.create(null);
      let invalidBinding = false;
      for (const item of handoff.inputs) {
        if (typeof item.name !== 'string' || !item.name || Object.hasOwn(input, item.name)) { invalidBinding = true; break; }
        input[item.name] = item.value;
      }
      if (invalidBinding) {
        results[task.id] = { executionStatus: 'blocked', verdict: 'insufficient_evidence', reason: 'INVALID_INPUT_BINDING' }; continue;
      }
      if (task.toolId === 'frozen_quote' &&
          (Object.keys(input).length !== 2 || !Object.hasOwn(input,'sourceId') || !Object.hasOwn(input,'instrument') ||
           typeof input.sourceId !== 'string' || !input.sourceId || typeof input.instrument !== 'string' || !input.instrument)) {
        results[task.id] = { executionStatus:'blocked',verdict:'insufficient_evidence',reason:'INVALID_INPUT_BINDING' }; continue;
      }
      if (task.toolId === 'exact_power_sum') {
        const quotes = task.dependencies.map(id => results[id]).filter(result => result.instrument && result.currency);
        if (new Set(quotes.map(result => result.currency)).size > 1 || new Set(quotes.map(result => result.timestamp)).size > 1) {
          results[task.id] = { executionStatus:'blocked',verdict:'insufficient_evidence',reason:'QUOTE_UNIT_OR_TIME_MISMATCH' }; continue;
        }
      }
      if (task.toolId === 'unit_conversion') {
        const binding = task.inputs.find(item => item.name === 'value' && item.origin === 'upstream');
        const upstreamUnit = binding && results[binding.taskId]?.outputs?.unit;
        if (binding && (typeof upstreamUnit !== 'string' || upstreamUnit !== input.from)) {
          results[task.id] = { executionStatus:'blocked',verdict:'insufficient_evidence',reason:'UPSTREAM_UNIT_MISMATCH' }; continue;
        }
      }
      const reservation = `tool-${randomUUID()}`;
      if (!ledger.reserve(reservation, definition.estimatedRamMb, availableRamMb, osReserveMb)) {
        results[task.id] = { executionStatus: 'blocked', verdict: 'insufficient_evidence', reason: 'MEMORY_ADMISSION_REJECTED' }; continue;
      }
      try {
        assertRequestBudget(signal);
        if (task.toolId === 'frozen_quote') {
          const source = Object.hasOwn(frozenSources, input.sourceId) ? frozenSources[input.sourceId] : null;
          const verified = verifyFrozenQuote(source, input.instrument, { nowMs });
          results[task.id] = { executionStatus: 'completed', ...verified,
            outputs: verified.verdict === 'supported' ? { value: verified.value, currency: verified.currency } : {},
            executionKind: 'frozen_evidence_check', networkAccess: false };
        } else {
          results[task.id] = runRegisteredTool(task.toolId, input, { privateMode });
          results[task.id].evidence = task.dependencies.flatMap(id => results[id].evidence || []);
          results[task.id].assumptions = [...new Set([
            ...(results[task.id].assumptions || []),
            ...task.dependencies.flatMap(id => results[id].assumptions || [])
          ])];
          results[task.id].limitations.push(...task.dependencies.flatMap(id => results[id].limitations || (results[id].limitation ? [results[id].limitation] : [])));
        }
        if (results[task.id].verdict === 'supported' && task.outputs.some(output => !Object.hasOwn(results[task.id].outputs || {},output)))
          results[task.id] = { executionStatus:'failed',verdict:'insufficient_evidence',reason:'OUTPUT_SCHEMA_MISMATCH' };
      }
      catch { results[task.id] = { executionStatus: 'failed', verdict: 'insufficient_evidence', reason: 'TOOL_VALIDATION_FAILED' }; }
      finally { ledger.release(reservation); }
    }
    if (!progressed) return { executionStatus: 'blocked', reason: 'DEPENDENCY_STALL', results };
  }
  return { executionStatus: Object.values(results).every(result => result.executionStatus === 'completed') ? 'completed' : 'partial', results,
    answer: assembleVerifiedResults(graph, results) };
}
