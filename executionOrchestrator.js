import { getConfig } from './config.js';
import { getSystemMetrics, calculateVector } from './hardwareVector.js';
import { decomposeTask } from './taskDecomposer.js';
import { validateDecomposition } from './decompositionValidator.js';
import { routeTask, routeTasks } from './routingAlgorithm.js';
import { annotateComplexity } from './complexityAdjuster.js';
import { applyHeadroomReserve } from './headroomReserve.js';
import { planExecution } from './parallelPlanner.js';

const config = getConfig();

/**
 * Orchestrates the CHLOQ routing flow for a user prompt.
 * Calculates both Algorithm A and B, blending them together.
 * 
 * @param {string} userPrompt The prompt to route.
 * @param {object} options Override options (e.g. simulatedComplexity, mockMode).
 * @returns {Promise<object>} The final execution plan JSON.
 */
export async function orchestrate(userPrompt, options = {}) {
  const mockMode = options.mockMode !== undefined ? options.mockMode : (config.ollama?.mockMode ?? true);
  
  // 1. Gather hardware metrics
  const metrics = options.metrics || await getSystemMetrics();
  
  // 2. Call Model 1 to decompose task or use simulatedComplexity
  let decompResult;
  if (options.simulatedComplexity !== undefined) {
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
      decomposition_confidence: 0.95
    };
  } else {
    try {
      decompResult = await decomposeTask(userPrompt, metrics, mockMode);
    } catch (err) {
      console.warn(`[CHLOQ] Decomposer failed: ${err.message}. Falling back to Cloud.`);
      return createCloudFallbackPlan(userPrompt, metrics, 'Blended', `Decomposer error: ${err.message}`);
    }
  }
  
  // 3. Call Model 2 to validate decomposition
  let valResult = { valid: true, confidence: 0.98, issues: [] };
  if (options.simulatedComplexity === undefined) {
    try {
      valResult = await validateDecomposition(decompResult, userPrompt, mockMode);
    } catch (err) {
      console.warn(`[CHLOQ] Validator failed: ${err.message}. Falling back to Cloud.`);
      return createCloudFallbackPlan(userPrompt, metrics, 'Blended', `Validator error: ${err.message}`);
    }
  }
  
  // Validation Rules
  const isConfidenceTooLow = valResult.confidence < 0.80;
  if (!valResult.valid || isConfidenceTooLow) {
    const reason = !valResult.valid 
      ? `Validation failed: ${valResult.issues.join('; ')}`
      : `Validation confidence too low (${valResult.confidence} < 0.80)`;
    
    console.warn(`[CHLOQ] ${reason}. Falling back to Cloud.`);
    return createCloudFallbackPlan(userPrompt, metrics, 'Blended', reason);
  }
  
  // 4. Route each task with its OWN complexity as C3
  //    FIX 10: Previously used MAX complexity across all tasks, which penalized
  //    simple tasks (like compile) when paired with hard tasks. Now each task
  //    gets its own localRatio computed from its own complexity.
  const tasks = decompResult.tasks;
  
  // Still need one representative vector for the response metadata — use MAX for that
  const maxComplexity = Math.max(...tasks.map(t => t.complexity), 0);
  const metadataVector = calculateVector(metrics, maxComplexity);
  
  // Route each task individually with per-task C3
  const routedTasks = tasks.map(task => {
    const taskVector = calculateVector(metrics, task.complexity);
    const taskLocalRatio = taskVector.ratio.local;
    const taskHeadroom = applyHeadroomReserve(taskLocalRatio, metrics, options.minFreeRamPercent);
    const taskSafeRatio = taskHeadroom.safe_ratio;
    const hub = routeTask(task, taskSafeRatio, options.hasImage);
    return { ...task, hub };
  });

  // Log routing stats (same format as routeTasks did)
  const localCount = routedTasks.filter(t => t.hub === 'local').length;
  const totalCount = routedTasks.length || 1;
  const localPercent = Math.round((localCount / totalCount) * 100);
  const cloudPercent = 100 - localPercent;
  console.log(`[CHLOQ Router] Selection stats: ${localPercent}% Local (${localCount}/${totalCount} tasks), ${cloudPercent}% Cloud${options.hasImage ? ' [IMAGE→CLOUD forced]' : ''}`);

  // FIX 9: Compile/synthesis tasks are NOT routable — they just merge prior outputs.
  // Always run locally on 3B even when hardware is stressed; Ollama can merge text
  // even on constrained hardware. Falls back to cloud only if Ollama is actually down
  // (handled at execution time in server.js, not at routing time here).
  routedTasks.forEach(t => {
    const desc = (t.description || '').toLowerCase();
    const isCompile = (t.reasoning_type === 'formatting' || t.reasoning_type === 'summarization')
      && (desc.includes('compile') || desc.includes('synthesize') || desc.includes('subtask output'));
    if (isCompile) {
      t.hub = 'local';
    }
  });

  // Compute representative headroom for response metadata (uses MAX complexity vector)
  const metadataHeadroom = applyHeadroomReserve(metadataVector.ratio.local, metrics, options.minFreeRamPercent);
  
  // 7. Post-Routing Complexity Annotation (for UI display only — does NOT change routing)
  const finalTasks = routedTasks.map(task => {
    const localModelSize = config.models?.localModelSize || "9B";
    const cloudModelName = config.models?.cloudModelName || "gemini-2.5-flash";
    const adjusted = annotateComplexity(task.complexity, task.hub, localModelSize, cloudModelName);
    
    // Set streaming property for cloud tasks that depend on local tasks
    let streaming = false;
    if (task.hub === 'cloud' && task.depends_on && task.depends_on.length > 0) {
      const localDeps = routedTasks.filter(t => t.hub === 'local' && task.depends_on.includes(t.id));
      if (localDeps.length > 0) {
        streaming = true;
      }
    }
    
    return {
      id: task.id,
      description: task.description,
      original_complexity: task.complexity,
      adjusted_complexity: adjusted.adjusted_complexity,
      hub: task.hub,
      reasoning_type: task.reasoning_type || 'general',
      needs_web: task.needs_web || false,
      depends_on: task.depends_on,
      ...(streaming ? { streaming: true } : {})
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
      validation_passed: true
    },
    hardware_state: {
      cpu_usage_percent: metrics.cpu_usage_percent,
      ram_free_mb: metrics.ram_free_mb,
      ram_total_mb: metrics.ram_total_mb,
      cpu_temp_celsius: metrics.cpu_temp_celsius,
      headroom_reserve_percent: Math.round(metadataHeadroom.headroom_reserved_percent)
    },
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
    decomposition: {
      tasks: finalTasks
    },
    execution_plan: {
      groups: plannerOutput.execution_groups.map(g => ({
        group: g.group_number,
        tasks: g.tasks.map(t => t.id),
        hub: g.hub,
        sequence: g.group_number === 0 
          ? "Execute immediately"
          : `After Task ${g.tasks[0].depends_on ? g.tasks[0].depends_on.join(', ') : 'previous'} completes` + (g.tasks.some(t => t.streaming) ? ", with streaming" : "")
      })),
      total_sequential_steps: plannerOutput.total_groups
    },
    confidence: decompResult.decomposition_confidence
  };
}

/**
 * Creates a safe cloud-only execution plan fallback when validation fails or errors occur.
 */
function createCloudFallbackPlan(userPrompt, metrics, algorithm, fallbackReason) {
  return {
    metadata: {
      timestamp: Date.now(),
      original_prompt: userPrompt,
      algorithm_used: algorithm,
      validation_passed: false,
      fallback_reason: fallbackReason
    },
    hardware_state: {
      cpu_usage_percent: metrics.cpu_usage_percent,
      ram_free_mb: metrics.ram_free_mb,
      ram_total_mb: metrics.ram_total_mb,
      cpu_temp_celsius: metrics.cpu_temp_celsius,
      headroom_reserve_percent: 100
    },
    vector: {
      c1: Math.min(100, Math.round((metrics.cpu_usage_percent * 0.6) + (Math.max(0, metrics.cpu_temp_celsius - 40) / 60 * 40 * 0.4))),
      c2: Math.min(100, Math.round((1 - (metrics.ram_free_mb / metrics.ram_total_mb)) * 100)),
      c3: 100
    },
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
          original_complexity: 100,
          adjusted_complexity: 80,
          hub: "cloud",
          reasoning_type: "reasoning",
          needs_web: false,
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
    confidence: 1.0
  };
}
