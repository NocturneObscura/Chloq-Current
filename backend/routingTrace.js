import { getModelStatus, getResidentTier, modelMemoryAdmission } from './modelRegistry.js';
import { hardwareAdmission } from './admission.js';
import { routeTask } from './routingAlgorithm.js';

export function explainRouting(task, metrics, options = {}) {
  if (task.selected_model?.startsWith('local:')) return { decision: task.hub,
    executor_kind: 'deterministic_tool', llm_required: false, note: task.routing_note };
  const status = getModelStatus(), resident = getResidentTier(status);
  const available = metrics.ram_available_mb ?? metrics.ram_free_mb;
  const requested = options.minFreeRamPercent ?? 20;
  const reserve = Number.isFinite(requested) ? Math.max(5, Math.min(50, requested)) : 20;
  const hardware = hardwareAdmission(metrics);
  const candidates = Object.entries(status.tiers).map(([tier, model]) => {
    const memory = modelMemoryAdmission(tier, model, metrics);
    const required = resident === tier ? (model.estimatedTaskMb || 600) + 900 : memory.requiredMb;
    return { tier, model: model.id, state: model.state, resident: resident === tier,
      required_available_mb: required, available_mb: available,
      memory_pass: Number.isFinite(available) && available >= required,
      quality_status: model.qualityStatus || 'unbenchmarked_in_current_runtime' };
  });
  return { decision: task.hub, executor_kind: 'model', task_type: task.reasoning_type,
    difficulty: task.complexity, difficulty_is_calibrated: false,
    hardware_pass: hardware.admitted, hardware_reason: hardware.reason,
    user_reserve_percent: reserve,
    reserve_pass: Number.isFinite(available) && Number.isFinite(metrics.ram_total_mb)
      && metrics.ram_total_mb > 0 && available / metrics.ram_total_mb * 100 > reserve,
    capability_policy_pass: routeTask(task, 1, options.hasImage, { allow9B: options.allow9B }) === 'local',
    selected_model: task.selected_model, candidates,
    context_fit: 'not_yet_measured', quality_fit: 'heuristic_not_verified',
    note: task.routing_note || 'Inspect capability policy, reserve and per-model admission; no inferred quality guarantee' };
}
