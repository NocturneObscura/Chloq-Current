// No model rewrite: unresolved leaves remain visible instead of being smoothed
// into a plausible answer. A supported calculation is conditional on its inputs.
export function assembleVerifiedResults(graph, results) {
  const consumed = new Set(graph.tasks.flatMap(task => task.dependencies));
  const supported = [], unresolved = [];
  for (const task of graph.tasks.filter(task => !consumed.has(task.id))) {
    const result = Object.hasOwn(results, task.id) ? results[task.id] : null;
    if (result?.executionStatus === 'completed' && result.verdict === 'supported' && result.outputs) {
      supported.push({ taskId: task.id, outputs: result.outputs, evidence: result.evidence || [],
        precision: result.precision || null,
        assumptions: result.assumptions || [], limitations: result.limitations || (result.limitation ? [result.limitation] : []) });
    } else unresolved.push({ taskId: task.id, executionStatus: result?.executionStatus || 'unavailable',
      verdict: result?.verdict || 'insufficient_evidence',
      reason: result?.reason || 'RESULT_UNAVAILABLE' });
  }
  return { status: unresolved.length ? supported.length ? 'partial' : 'insufficient_evidence' : 'supported',
    supported, unresolved, factualTruthCertified: false };
}
