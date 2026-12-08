import {resolveOutboundPermissions,withOutboundPermissions,assertOutboundAllowed,isOfflineExecution} from './outboundPolicy.js';
import {isProjectMemoryExecution,assertProjectMemoryCurrent,isProjectMemoryError,ProjectMemoryError} from './projectMemoryContext.js';
import {validateConversationHistory} from './conversationContext.js';
import {assertRequestBudget,requestBudgetClock,createLocalPlanningSlice} from './requestCancellation.js';
import { getConfig } from './config.js';
import { getSystemMetrics, calculateVector } from './hardwareVector.js';
import { decomposeTask } from './taskDecomposer.js';
import { validateDecomposition } from './decompositionValidator.js';
import { routeTask, routeTasks, routeEligibleSpecialist } from './routingAlgorithm.js';
import { annotateComplexity } from './complexityAdjuster.js';
import { applyHeadroomReserve } from './headroomReserve.js';
import { planExecution } from './parallelPlanner.js';
import { preferredTierForTask, selectAvailableModel } from './modelRegistry.js';
import { assessWithLaya } from './laya.js';
import { hardwareAdmission } from './admission.js';
import { privatePlan } from './privateExecution.js';
import { hasPrivateMarker,isPrivateExecution,resolvePrivacy } from './privacyBoundary.js';
import { isGreetingOnly } from './localUtilities.js';
import { parsePowerTask } from './exactTools.js';
import { explainRouting } from './routingTrace.js';
import { planStructuredTool } from './structuredToolPlanner.js';
import {bindOriginalAnswerTask,validationRequiresIntactFallback} from './validationPolicy.js';
import {explicitlyRequestsWebSearch} from './webSearch.js';

const config = getConfig();
const planningSliceSource='experimental_local_planning_slice';

// Experimental cohort only. This is not a general intent classifier.
export function isExperimentalIntactDefinition(prompt) {
  const term = /^Define ([A-Za-z][A-Za-z-]{0,23}(?: [A-Za-z][A-Za-z-]{0,23}){0,3})\.?$/i.exec(prompt)?.[1];
  return Boolean(term && !/\b(?:and|or|then|using|from|before|after|versus|vs|current|latest|recent|today|my|this|that|note|web|online)\b/i.test(term));
}

export function validateExecutionMode(value) {
  if(value===undefined||value==='balanced')return 'balanced';
  if(value==='cloud')return 'cloud';
  throw Object.assign(new Error('EXECUTION_MODE_INVALID'),{code:'EXECUTION_MODE_INVALID',status:400});
}

/**
 * Orchestrates the CHLOQ routing flow for a user prompt.
 * The default path blends the routing algorithms; explicit cloud stays intact.
 * 
 * @param {string} userPrompt The prompt to route.
 * @param {object} options Override options (e.g. simulatedComplexity, mockMode).
 * @returns {Promise<object>} The final execution plan JSON.
 */
export async function orchestrate(userPrompt, options = {}) {
  const permissions=resolveOutboundPermissions({outboundPermissions:options.outboundPermissions,prompt:userPrompt});
  return withOutboundPermissions(permissions,()=>orchestrateWithinPolicy(userPrompt,options));
}

async function orchestrateWithinPolicy(userPrompt, options) {
  assertProjectMemoryCurrent();
  assertRequestBudget(options.signal);
  const memory=isProjectMemoryExecution();
  const conversationHistory=validateConversationHistory(options.conversationHistory);
  const executionMode=validateExecutionMode(options.executionMode);
  if(executionMode==='cloud'&&(memory||isPrivateExecution()||resolvePrivacy({privateMode:options.privateMode,
    privacyToken:options.privacyToken,prompt:userPrompt,conversationHistory})))
    throw Object.assign(new Error('EXECUTION_MODE_SCOPE_CONFLICT'),{code:'EXECUTION_MODE_SCOPE_CONFLICT',status:403});
  if(executionMode==='cloud'&&options.mockMode!==undefined&&typeof options.mockMode!=='boolean')
    throw Object.assign(new Error('EXECUTION_MODE_SIMULATION_UNSUPPORTED'),{code:'EXECUTION_MODE_SIMULATION_UNSUPPORTED',status:400});
  if(options.mockMode!==undefined&&typeof options.mockMode!=='boolean')throw new Error('mockMode must be boolean');
  const mockMode = options.mockMode !== undefined ? options.mockMode : config.ollama?.mockMode===true;
  if(executionMode==='cloud'&&(mockMode||options.simulatedComplexity!==undefined))
    throw Object.assign(new Error('EXECUTION_MODE_SIMULATION_UNSUPPORTED'),{code:'EXECUTION_MODE_SIMULATION_UNSUPPORTED',status:400});
  if(memory&&(mockMode||options.simulatedComplexity!==undefined||options.hasImage))throw new ProjectMemoryError('MEMORY_CONTEXT_UNSUPPORTED');
  if(conversationHistory.length&&(mockMode||options.simulatedComplexity!==undefined))
    throw Object.assign(new Error('CONVERSATION_SIMULATION_UNSUPPORTED'),{code:'CONVERSATION_SIMULATION_UNSUPPORTED',status:400});
  if (options.privateMode === true || hasPrivateMarker(userPrompt)||conversationHistory.some(turn=>hasPrivateMarker(turn.content))) {
    if(memory)throw new ProjectMemoryError('MEMORY_PRIVATE_FORBIDDEN');
    const privateMetrics=await getSystemMetrics();
    assertRequestBudget(options.signal);
    return privatePlan(userPrompt, options.privacyToken, privateMetrics);
  }

  
  const explicitSearch = !memory && executionMode === 'balanced' && !options.hasImage
    && !mockMode && options.simulatedComplexity === undefined && explicitlyRequestsWebSearch(userPrompt);
  if (explicitSearch) assertOutboundAllowed('web');

  // 1. Gather hardware metrics
  const metrics = options.metrics || await getSystemMetrics();
  assertRequestBudget(options.signal);

  if(executionMode==='cloud')assertOutboundAllowed('cloud');
  if(executionMode==='cloud')
    return createCloudFallbackPlan(userPrompt,metrics,'Direct cloud policy',null,{cloudPolicy:true,imagePolicy:options.hasImage===true});
  
  // The local text planner cannot inspect pixels. Preserve the whole image request.
  if(options.hasImage===true&&!mockMode&&options.simulatedComplexity===undefined)
    return createCloudFallbackPlan(userPrompt,metrics,'Image input policy',null,{imagePolicy:true});

  const fallback = reason => createCloudFallbackPlan(userPrompt, metrics, 'Blended', reason,
    {requiredSearch:explicitSearch});

  // 2. Call Model 1 to decompose task or use simulatedComplexity
  let decompResult;
  const powerTool = !memory && !conversationHistory.length && !options.hasImage && parsePowerTask(userPrompt);
  const structuredTool = !memory && !conversationHistory.length && process.env.CHLOQ_ARCHITECTURE_V2 === '1' && !options.hasImage && planStructuredTool(userPrompt,
    { physicsEnabled: process.env.CHLOQ_PHYSICS_TOOLS === '1' });
  const greetingOnly = !memory && !conversationHistory.length && !options.hasImage && isGreetingOnly(userPrompt);
  const intactExperiment = process.env.CHLOQ_EXPERIMENT_OFFLINE_INTACT_DEFINITION === '1'
    && executionMode === 'balanced' && !mockMode && options.simulatedComplexity === undefined
    && !memory && !conversationHistory.length && !options.hasImage
    && isOfflineExecution() && isExperimentalIntactDefinition(userPrompt);
  // Independent opt-in candidate. Only the server's existing budget clock
  // can open a slice; raw timing values supplied by clients are never used.
  const planningClock = process.env.CHLOQ_EXPERIMENT_LOCAL_PLANNING_SLICE === '1'
    && !memory && !conversationHistory.length && !options.hasImage && !mockMode
    && options.simulatedComplexity === undefined && !explicitSearch && isOfflineExecution()
    && typeof userPrompt==='string' && userPrompt.length<=800 && requestBudgetClock(options.signal);
  const slice=planningClock?createLocalPlanningSlice(planningClock,options.signal):null;
  const runPlanning=work=>slice?slice.run(work):work(options.signal);
  const intactAfterSlice=()=>({
    tasks:[{id:1,description:userPrompt,complexity:null,reasoning_type:'unknown',needs_web:false,depends_on:[]}],
    decomposition_source:planningSliceSource,confidence_is_calibrated:false,
    fallback_reason:'Local planning slice elapsed; original offline request preserved'
  });
  if (structuredTool) {
    decompResult = { tasks: [{ id: 1, description: userPrompt, complexity: 0, reasoning_type: 'structured_tool', needs_web: false, depends_on: [] }],
      decomposition_source: 'bounded_structured_parser', confidence_is_calibrated: false };
  } else if (powerTool) {
    decompResult = { tasks: [{ id: 1, description: userPrompt, complexity: 0, reasoning_type: 'exact_power_tool', needs_web: !powerTool.numeric, depends_on: [] }],
      decomposition_source: 'bounded_tool_parser', decomposition_confidence: null, confidence_is_calibrated: false };
  } else if (greetingOnly) {
    decompResult = { tasks: [{ id: 1, description: userPrompt, complexity: 0, reasoning_type: 'greeting', needs_web: false, depends_on: [] }],
      decomposition_source: 'deterministic_greeting', decomposition_confidence: null, confidence_is_calibrated: false };
  } else if (intactExperiment) {
    // Preserve the original prompt and do not invent a complexity or confidence.
    decompResult = {tasks:[{id:1,description:userPrompt,complexity:null,
      reasoning_type:'unknown',needs_web:false,depends_on:[]}],
      decomposition_source:'experimental_intact_definition',confidence_is_calibrated:false};
  } else if (options.simulatedComplexity !== undefined) {
    decompResult = {
      tasks: [
        {
          id: 1,
          description: userPrompt,
          complexity: options.simulatedComplexity,
          reasoning_type: "reasoning",
          depends_on: null
        }
      ],
      decomposition_confidence: 0.95,
      decomposition_source: 'user_simulation',
      confidence_is_calibrated: false
    };
  } else {
    try {
      decompResult = await runPlanning(signal=>decomposeTask(userPrompt,metrics,mockMode,{signal,conversationHistory}));
      assertRequestBudget(options.signal);
    } catch (err) {
      assertProjectMemoryCurrent();
      if(isProjectMemoryError(err))throw err;
      assertRequestBudget(options.signal);
      if(slice?.isSliceExpiry(err))decompResult=intactAfterSlice();
      else {
        if(err?.code==='REQUEST_CLOCK_UNAVAILABLE')throw err;
        console.warn('[CHLOQ] DECOMPOSER_FAILED');
        return fallback(`Decomposer error: ${err.message}`);
      }
    }
  }
  
  if(decompResult.decomposition_source==='intact_fallback') {
    const reason = 'Decomposer unavailable or malformed; original request preserved';
    if(memory || explicitSearch || !isOfflineExecution()) return fallback(reason);
    decompResult.decomposition_source = 'intact_offline_policy';
    decompResult.tasks[0].needs_web = false;
    decompResult.fallback_reason = reason;
  }
  // 3. Call Model 2 to validate decomposition
  let valResult = { valid: true, confidence: null, issues: [],
    validation_source: 'bounded_parser_or_simulation', semantic_verdict: 'unverified' };
  if(['intact_offline_policy','experimental_intact_definition',planningSliceSource].includes(decompResult.decomposition_source)) {
    valResult.validation_source = decompResult.decomposition_source;
  } else if (!structuredTool && !greetingOnly && !powerTool && options.simulatedComplexity === undefined) {
    try {
      valResult = await runPlanning(signal=>validateDecomposition(decompResult,userPrompt,mockMode,{signal,conversationHistory}));
      assertRequestBudget(options.signal);
    } catch (err) {
      assertProjectMemoryCurrent();
      if(isProjectMemoryError(err))throw err;
      assertRequestBudget(options.signal);
      if(slice?.isSliceExpiry(err)) {
        decompResult=intactAfterSlice();
        valResult={valid:true,confidence:null,issues:[],validation_source:planningSliceSource,semantic_verdict:'unverified'};
      } else {
        if(err?.code==='REQUEST_CLOCK_UNAVAILABLE')throw err;
        console.warn('[CHLOQ] DECOMPOSITION_VALIDATOR_FAILED');
        return fallback(`Validator error: ${err.message}`);
      }
    }
  }
  
  // Validation Rules
  const isConfidenceTooLow = valResult.validation_source==='model_self_report'
    && (!Number.isFinite(valResult.confidence)||valResult.confidence < 0.80);
  if (!valResult.valid || isConfidenceTooLow) {
    const reason = !valResult.valid 
      ? `Validation failed: ${valResult.issues.join('; ')}`
      : `Validation confidence too low (${valResult.confidence} < 0.80)`;
    
    console.warn('[CHLOQ] DECOMPOSITION_REJECTED');
    return fallback(reason);
  }
  if(validationRequiresIntactFallback(valResult,decompResult,userPrompt,{mockMode})) {
    return fallback(
      'Semantic validator '+(valResult.validator_status??'unknown')+'; unchecked decomposition replaced by intact request');
  }
  
  // Hardware capacity is computed once, independent of task complexity.
  // Task-specific difficulty/capability rules remain in routeTask/model selection.
  const modelPlan = decompResult.decomposition_source === 'local_model';
  const tasks = modelPlan ? bindOriginalAnswerTask(decompResult.tasks, userPrompt) : decompResult.tasks;
  if (modelPlan && explicitSearch && !tasks.some(task => task.needs_web === true)) {
    throw Object.assign(new Error('REQUIRED_SEARCH_NOT_PLANNED'), {status:503});
  }
  
  // Still need one representative vector for the response metadata — use MAX for that
  const maxComplexity = Math.max(...tasks.map(t => t.complexity), 0);
  const metadataVector = calculateVector(metrics, maxComplexity);
  
  // Route each task individually with per-task C3
  const routedTasks = tasks.map(task => {
    const taskLocalRatio = metadataVector.ratio.local;
    const taskHeadroom = applyHeadroomReserve(taskLocalRatio, metrics, options.minFreeRamPercent);
    const taskSafeRatio = taskHeadroom.safe_ratio;
    const hub = hardwareAdmission(metrics).admitted
      ? routeTask(task, taskSafeRatio, options.hasImage, { allow9B: options.allow9B === true }) : 'cloud';
    return { ...task, hub };
  });

  // Synthesis is real inference: no exception may bypass capacity policy.
  routedTasks.forEach(t => {
    if (structuredTool) {
      t.hub = 'local'; t.selected_model = 'local:structured-tool';
      t.routing_note = 'Feature-flagged bounded local tool graph; runtime safety and verification apply.';
      return;
    }
    if (powerTool) {
      t.hub = 'local'; t.selected_model = 'local:exact-power-tool';
      t.routing_note = 'Bounded local retrieval/calculation tool; no LLM or cloud inference. Search sends the query externally; missing quotes are never invented.';
      return;
    }
    if (greetingOnly) {
      t.hub = 'local';
      t.selected_model = 'local:greeting-rule';
      t.routing_note = 'Greeting-only deterministic local utility; no LLM, cloud call or model RAM required.';
      return;
    }
    t.laya_decision = assessWithLaya(t, metrics, { allow9B: options.allow9B === true, hasImage: options.hasImage === true });
    const selection = selectAvailableModel(t, metrics, { allow9B: options.allow9B === true });
    // Specialist eligibility may demote; it cannot promote a hardware-rejected task.
    if (t.hub === 'local' && hardwareAdmission(metrics).admitted) {
      t.hub = routeEligibleSpecialist(t, { model: selection.model, metrics,
        capacityScore: metadataVector.hardware_capacity.score,
        minFreeRamPercent: options.minFreeRamPercent ?? config.routing?.userReserve?.minFreeRamPercent ?? 20,
        hasImage: options.hasImage, allow9B: options.allow9B === true });
    }
    t.selected_model = t.hub === 'local' ? (selection.model?.id || null) : null;
    if (t.selected_model) t.routing_note = `Eligible ${selection.selectedTier} task specialist selected; runtime rechecks physical RAM and temperature before inference. Specialist quality is not yet calibrated.`;
    if (t.selected_model && selection.policyException) t.routing_note += ' Legacy experimental 1B→3B exception; quality equivalence unverified.';
    if (t.hub === 'cloud' && !selection.model && !options.hasImage) {
      const available = metrics.ram_available_mb ?? metrics.ram_free_mb;
      t.routing_note = `No eligible local model under current hardware checks (${Number.isFinite(available) ? Math.round(available) : 'unknown'} MB available). Task simplicity does not eliminate model loading memory.`;
    }
    if (t.hub === 'local' && !t.selected_model) {
      t.hub = 'cloud';
      t.routing_note = `Local ${selection.preferredTier} tier unavailable or lacks safe RAM headroom`;
    }
  });

  assertProjectMemoryCurrent();
  if(memory&&routedTasks.some(task=>task.hub!=='local'||task.needs_web!==false||!task.selected_model))
    throw new ProjectMemoryError('MEMORY_LOCAL_EXECUTION_UNAVAILABLE');

  // Capacity metadata is independent of the representative display complexity.
  const localCount = routedTasks.filter(t => t.hub === 'local').length;
  console.log(`[CHLOQ Router] Final plan: ${localCount} local, ${routedTasks.length - localCount} cloud tasks; plan only, not completed execution.`);
  const metadataHeadroom = applyHeadroomReserve(metadataVector.ratio.local, metrics, options.minFreeRamPercent);
  
  // 7. Post-Routing Complexity Annotation (for UI display only — does NOT change routing)
  const finalTasks = routedTasks.map(task => {
    const localModelSize = config.models?.localModelSize || "9B";
    const cloudModelName = config.models?.cloudModelName || "gemini-2.5-flash";
    const adjusted = annotateComplexity(task.complexity, task.hub, localModelSize, cloudModelName);
    
    return {
      id: task.id,
      description: task.description,
      original_complexity: task.complexity,
      adjusted_complexity: adjusted.adjusted_complexity,
      hub: task.hub,
      reasoning_type: task.reasoning_type ?? 'unknown',
      needs_web: task.needs_web ?? null,
      hub_hint: task.hub_hint ?? null,
      depends_on: task.depends_on,
      preferred_model_tier: preferredTierForTask(task),
      selected_model: task.selected_model,
      allow9B: options.allow9B === true,
      laya_decision: task.laya_decision,
      routing_trace: explainRouting(task, metrics, { ...options,
        minFreeRamPercent: options.minFreeRamPercent ?? config.routing?.userReserve?.minFreeRamPercent ?? 20 }),
      ...(task.routing_note ? { routing_note: task.routing_note } : {})
    };
  });

  // 8. Parallel/Batch Planner
  const plannerOutput = planExecution(finalTasks);
  
  // 9. Final JSON Compilation
  return {
    metadata: {
      timestamp: Date.now(),
      original_prompt: userPrompt,
      algorithm_used: "CHLOQ Dynamic Router",
      validation_passed: true,
      validation_scope: valResult.validation_source,
      semantic_verdict: valResult.semantic_verdict,
      validation_confidence: valResult.confidence,
      validator_status: valResult.validator_status??'not_requested',
      decomposition_source: decompResult.decomposition_source || 'unknown',
      ...(modelPlan && tasks.length > 1 ? { final_answer_task_id: tasks.at(-1).id } : {}),
      confidence_is_calibrated: false,
      ...(decompResult.fallback_reason ? { decomposition_fallback_reason: decompResult.fallback_reason } : {})
    },
    hardware_state: {
      cpu_usage_percent: metrics.cpu_usage_percent,
      ram_free_mb: metrics.ram_free_mb,
      ram_total_mb: metrics.ram_total_mb,
      cpu_temp_celsius: metrics.cpu_temp_celsius,
      headroom_reserve_percent: Math.round(metadataHeadroom.headroom_reserved_percent)
    },
    hardware_capacity: metadataVector.hardware_capacity,
    vector: {
      c1: metadataVector.vector.c1,
      c2: metadataVector.vector.c2,
      c3: metadataVector.vector.c3
    },
    ratio: {
      local: parseFloat(metadataVector.ratio.local.toFixed(2)),
      cloud: parseFloat(metadataVector.ratio.cloud.toFixed(2)),
      after_headroom: parseFloat(metadataHeadroom.safe_ratio.toFixed(2))
    },
    models: {
      localModelSize: config.models?.localModelSize || "9B",
      mediumModelSize: config.models?.mediumModelSize || "7B",
      lightModelSize: config.models?.lightModelSize || "3B",
      cloudModelName: config.models?.cloudModelName || "gemini-2.5-flash"
    },
    laya: {
      mode: 'shadow',
      controls_routing: false,
      note: 'Laya recommendations are logged and exposed for calibration; deterministic safety policy remains authoritative.'
    },
    decomposition: {
      tasks: finalTasks
    },
    execution_plan: {
      groups: plannerOutput.execution_groups.map(g => ({
        group: g.group_number,
        tasks: g.tasks.map(t => t.id),
        hub: g.hub,
        execution_lanes: g.execution_lanes,
        max_parallel_cloud: g.max_parallel_cloud,
        max_parallel_local_llm: g.max_parallel_local_llm,
        sequence: g.group_number === 0 
          ? "Execute immediately"
          : `After Task ${g.tasks[0].depends_on ? g.tasks[0].depends_on.join(', ') : 'previous'} completes`
      })),
      total_sequential_steps: plannerOutput.total_groups
    },
    confidence: decompResult.decomposition_confidence ?? null
  };
}

/**
 * Creates an intact cloud plan for explicit policies or ordinary planning failure.
 */
function createCloudFallbackPlan(userPrompt, metrics, algorithm, fallbackReason, {imagePolicy=false,cloudPolicy=false,requiredSearch=false}={}) {
  assertProjectMemoryCurrent();
  if(isProjectMemoryExecution())throw new ProjectMemoryError('MEMORY_LOCAL_EXECUTION_UNAVAILABLE');
  const hardware = calculateVector(metrics, 100);
  const policySource=cloudPolicy?'intact_cloud_policy':imagePolicy?'intact_image_policy':'intact_fallback';
  return {
    metadata: {
      timestamp: Date.now(),
      original_prompt: userPrompt,
      algorithm_used: algorithm,
      validation_passed: false,
      validation_scope: policySource,
      semantic_verdict: 'unverified',
      validation_confidence: null,
      ...(cloudPolicy?{execution_mode:'cloud',decomposition_source:policySource,planning_note:'Direct cloud selected. The request is kept intact; local planning and local fallback are disabled.'}
        :imagePolicy?{decomposition_source:'intact_image_policy',planning_note:'Image request kept intact for the permitted cloud vision path; local text planning was not run.'}:{fallback_reason: fallbackReason})
    },
    hardware_state: {
      cpu_usage_percent: metrics.cpu_usage_percent,
      ram_free_mb: metrics.ram_free_mb,
      ram_total_mb: metrics.ram_total_mb,
      cpu_temp_celsius: metrics.cpu_temp_celsius,
      headroom_reserve_percent: 100
    },
    hardware_capacity: hardware.hardware_capacity,
    vector: {...hardware.vector,c3:null},
    ratio: {
      local: 0.0,
      cloud: 1.0,
      after_headroom: 0.0
    },
    models: {
      localModelSize: config.models?.localModelSize || "9B",
      mediumModelSize: config.models?.mediumModelSize || "7B",
      lightModelSize: config.models?.lightModelSize || "3B",
      cloudModelName: config.models?.cloudModelName || "gemini-2.5-flash"
    },
    decomposition: {
      tasks: [
        {
          id: 1,
          description: userPrompt,
          original_complexity: null,
          adjusted_complexity: null,
          hub: "cloud",
          ...(cloudPolicy?{hub_hint:'cloud'}:{}),
          reasoning_type: "unknown",
          needs_web: imagePolicy||cloudPolicy?null:requiredSearch,
          depends_on: null
        }
      ]
    },
    execution_plan: {
      groups: [
        {
          group: 0,
          tasks: [1],
          hub: "cloud",
          sequence: "Execute immediately"
        }
      ],
      total_sequential_steps: 1
    },
    confidence: null
  };
}
