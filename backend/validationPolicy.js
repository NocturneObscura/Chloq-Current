// Mechanical validity is not semantic approval or calibrated model confidence.
export function uncheckedPlanIsIntact(decomposition, originalPrompt) {
  const tasks=decomposition?.tasks;
  return typeof originalPrompt==='string' && Array.isArray(tasks) && tasks.length===1
    && tasks[0]?.description===originalPrompt
    && (tasks[0].depends_on==null || (Array.isArray(tasks[0].depends_on)&&tasks[0].depends_on.length===0));
}

export function validationRequiresIntactFallback(validation, decomposition, originalPrompt, {mockMode=false}={}) {
  if(mockMode===true || validation?.validation_source==='bounded_parser_or_simulation')return false;
  return !modelSupportsDecomposition(validation)&&!uncheckedPlanIsIntact(decomposition,originalPrompt);
}

// A model report can admit supporting work under the existing planner policy.
// The orchestrator binds the final task to the original request independently.
export function modelSupportsDecomposition(validation) {
  return validation?.validation_source==='model_self_report'
    && validation.validator_status==='model_reported_pass' && validation.valid===true
    && Number.isFinite(validation.confidence)&&validation.confidence>=0.8&&validation.confidence<=1;
}

export function bindOriginalAnswerTask(tasks, originalPrompt) {
  const last = tasks.at(-1);
  if (tasks.length === 1) return [{ ...last, description: originalPrompt }];

  const previous = tasks.slice(0, -1);
  const dependencies = new Set(last.depends_on);
  const reuse = last.reasoning_type === 'formatting' && last.needs_web === false
    && dependencies.size === previous.length && previous.every(task => dependencies.has(task.id));
  const supporting = (reuse ? previous : tasks).map(task => ({
    ...task, depends_on: [...new Set(task.depends_on)]
  }));
  return [...supporting, {
    id: reuse ? last.id : last.id + 1,
    description: originalPrompt,
    // Use the existing routing heuristic until whole-answer demand is measured.
    complexity: reuse ? last.complexity : Math.max(...supporting.map(task => task.complexity)),
    reasoning_type: 'formatting',
    needs_web: false,
    ...(reuse && last.hub_hint === 'cloud' ? {hub_hint:'cloud'} : {}),
    depends_on: supporting.map(task => task.id)
  }];
}
