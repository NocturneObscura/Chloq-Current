// Structural validation is not a judgment of model capability or factual truth.
export function validateTaskGraph(graph) {
  const issues = [];
  if (!graph || graph.version !== 1 || !Array.isArray(graph.tasks) || !graph.tasks.length || graph.tasks.length > 32)
    return { valid: false, issues: ['INVALID_GRAPH'] };
  if (graph.tasks.some(task => !task || typeof task !== 'object')) return { valid: false, issues: ['INVALID_TASK'] };
  const ids = new Set(graph.tasks.map(task => task.id));
  if (ids.size !== graph.tasks.length) issues.push('DUPLICATE_TASK_ID');
  for (const task of graph.tasks) {
    if (typeof task.id !== 'string' || !task.id || task.id.length > 128 || typeof task.purpose !== 'string' || !task.purpose.trim() || task.purpose.length > 32000 ||
        !Array.isArray(task.dependencies) || !Array.isArray(task.inputs) || !Array.isArray(task.outputs) ||
        !task.outputs.length || !Array.isArray(task.evidenceRequirements) || !Array.isArray(task.permittedExecutors) ||
        !task.permittedExecutors.length) { issues.push('INVALID_TASK'); continue; }
    if (task.inputs.length > 64 || task.outputs.length > 64 || task.dependencies.length > 32 || task.evidenceRequirements.length > 64) { issues.push('TASK_SIZE_LIMIT'); continue; }
    if (task.permittedExecutors.some(executor => !['local', 'cloud', 'tool'].includes(executor))) issues.push('INVALID_EXECUTOR');
    if (task.outputs.some(output => typeof output !== 'string' || !output) || new Set(task.outputs).size !== task.outputs.length) issues.push('INVALID_OUTPUT');
    for (const dependency of task.dependencies)
      if (!ids.has(dependency) || dependency === task.id) issues.push('INVALID_DEPENDENCY');
    for (const input of task.inputs) {
      if (!['user', 'source', 'upstream'].includes(input?.origin)) { issues.push('MISSING_INPUT_PROVENANCE'); continue; }
      if (input.origin === 'upstream') {
        const producer = graph.tasks.find(candidate => candidate.id === input.taskId);
        if (!task.dependencies.includes(input.taskId) || !Array.isArray(producer?.outputs) || !producer.outputs.includes(input.output)) issues.push('MISSING_UPSTREAM_OUTPUT');
      } else if (input.origin === 'user' ? !Object.hasOwn(input, 'value') : typeof input.sourceId !== 'string' || !input.sourceId)
        issues.push('MISSING_INPUT');
    }
  }
  const active = new Set(), visited = new Set();
  const visit = id => {
    if (active.has(id)) { issues.push('CYCLIC_DEPENDENCY'); return; }
    if (visited.has(id)) return;
    active.add(id);
    const dependencies = graph.tasks.find(task => task.id === id)?.dependencies;
    for (const dependency of Array.isArray(dependencies) ? dependencies : []) if (ids.has(dependency)) visit(dependency);
    active.delete(id); visited.add(id);
  };
  for (const id of ids) visit(id);
  return { valid: !issues.length, issues: [...new Set(issues)] };
}

// Handoffs accept only independently marked supported outputs. Execution success
// by itself is not verification, and absent dependencies never become zero.
export function resolveTaskInputs(graph, taskId, results = {}, sources = {}) {
  const validation = validateTaskGraph(graph);
  if (!validation.valid) return { ready: false, reason: 'INVALID_GRAPH', issues: validation.issues };
  const task = graph.tasks.find(candidate => candidate.id === taskId);
  if (!task) return { ready: false, reason: 'UNKNOWN_TASK' };
  for (const dependency of task.dependencies) {
    const result = results && Object.hasOwn(results, dependency) ? results[dependency] : null;
    if (!result || result.executionStatus !== 'completed') return { ready: false, reason: 'DEPENDENCY_INCOMPLETE' };
    if (result.verdict !== 'supported') return { ready: false, reason: 'DEPENDENCY_UNVERIFIED' };
  }
  const inputs = [];
  for (const input of task.inputs) {
    if (input.origin === 'user') inputs.push({ ...input });
    else if (input.origin === 'source') {
      const source = sources && Object.hasOwn(sources, input.sourceId) ? sources[input.sourceId] : null;
      if (!source || source.verdict !== 'supported' || !Object.hasOwn(source, 'value')) return { ready: false, reason: 'SOURCE_UNVERIFIED' };
      inputs.push({ ...input, value: source.value, evidence: source.evidence });
    } else {
      const output = results[input.taskId]?.outputs;
      if (!output || !Object.hasOwn(output, input.output)) return { ready: false, reason: 'MISSING_UPSTREAM_VALUE' };
      inputs.push({ ...input, value: output[input.output], evidence: results[input.taskId].evidence });
    }
  }
  return { ready: true, inputs };
}

export function intactTaskGraph(prompt, { privateMode = false } = {}) {
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 32000) throw new Error('Invalid bounded prompt');
  return { version: 1, decomposition: 'intact_passthrough', capability: 'unknown', tasks: [{
    id: 'task-1', purpose: prompt, inputs: [{ name: 'request', origin: 'user', value: prompt }],
    outputs: ['answer'], dependencies: [], evidenceRequirements: [],
    permittedExecutors: privateMode ? ['local'] : ['local', 'cloud']
  }] };
}
