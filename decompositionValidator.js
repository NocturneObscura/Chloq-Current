import { getConfig } from './config.js';

const config = getConfig();

const endpoint = config.ollama?.endpoint || "http://localhost:11434";
const model = config.ollama?.validatorModel || "llama3.2:1b";
const timeoutMs = config.ollama?.timeoutMs || 30000;

/**
 * Severity levels for validation issues.
 * - none:   No issues found
 * - low:    Cosmetic or non-blocking (e.g. non-sequential IDs)
 * - medium: Potentially wrong but recoverable (e.g. complexity out of range)
 * - high:   Structural errors that will cause failures (e.g. missing deps, cycles)
 */
const SEVERITY = Object.freeze({
  NONE: 'none',
  LOW: 'low',
  MEDIUM: 'medium',
  HIGH: 'high'
});

const SYSTEM_PROMPT = `You are a task decomposition validator. You receive a task list.
Check for:
1. Circular dependencies (task A → B → A)
2. Missing task IDs in depends_on
3. Illogical ordering (dependency comes after dependent)
4. Complexity scores out of range (0-100)
5. Redundant tasks that could be merged

Output ONLY valid JSON with validation result.
Temperature: 0.05 (very deterministic)
Max tokens: 256`;

export async function validateDecomposition(decompResult, originalPrompt, mockMode = false) {
  // Programmatic checks first (failsafe validation)
  const localCheck = runProgrammaticValidation(decompResult);
  
  if (mockMode) {
    return localCheck;
  }

  const promptText = `Validate this task decomposition:
${JSON.stringify(decompResult, null, 2)}

Original prompt: ${originalPrompt}`;

  try {
    const response = await fetch(`${endpoint}/api/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: model,
        prompt: promptText,
        system: SYSTEM_PROMPT,
        options: {
          temperature: 0.05,
          num_predict: 256
        },
        format: "json",
        stream: false
      }),
      signal: AbortSignal.timeout(timeoutMs)
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();
    let responseText = data.response || "";
    // Clean markdown code blocks if any
    if (responseText.includes("```")) {
      responseText = responseText.replace(/```json/g, "").replace(/```/g, "").trim();
    }
    const ollamaResult = JSON.parse(responseText);
    
    // Combine programmatic check and Ollama check
    if (!localCheck.valid) {
      return localCheck;
    }
    
    return ollamaResult;
  } catch (err) {
    console.warn(`[CHLOQ] Ollama validator failed: ${err.message}. Relying on programmatic validation check.`);
    return localCheck;
  }
}

/**
 * Performs strict, non-heuristic validation on the decomposition object.
 */
function runProgrammaticValidation(decompResult) {
  const issues = [];
  let severity = SEVERITY.NONE;

  if (!decompResult || !Array.isArray(decompResult.tasks)) {
    return {
      valid: false,
      issues: ["Decomposition is empty or missing tasks array"],
      severity: SEVERITY.HIGH,
      confidence: 1.0
    };
  }

  const tasks = decompResult.tasks;
  const taskIds = new Set(tasks.map(t => t.id));

  // Check 1: Empty tasks list
  if (tasks.length === 0) {
    issues.push("Tasks array is empty");
    severity = SEVERITY.HIGH;
  }

  // Check 2: Task IDs starting at 1 and sequential
  tasks.forEach((task, index) => {
    const expectedId = index + 1;
    if (task.id !== expectedId) {
      issues.push(`Task ID at index ${index} is ${task.id}, expected ${expectedId}`);
      if (severity !== SEVERITY.HIGH) severity = SEVERITY.LOW;
    }
  });

  // Check 3: Complexity range
  tasks.forEach(task => {
    if (task.complexity === undefined || task.complexity < 0 || task.complexity > 100) {
      issues.push(`Task ${task.id} has complexity out of range 0-100 (got: ${task.complexity})`);
      if (severity !== SEVERITY.HIGH) severity = SEVERITY.MEDIUM;
    }
  });

  // Check 4: Check missing dependencies & illogical order
  tasks.forEach(task => {
    if (task.depends_on) {
      task.depends_on.forEach(depId => {
        if (!taskIds.has(depId)) {
          issues.push(`Task ${task.id} depends on non-existent task ID ${depId}`);
          severity = SEVERITY.HIGH;
        } else if (depId >= task.id) {
          issues.push(`Task ${task.id} depends on Task ${depId}, which is not executed yet (illogical ordering)`);
          severity = SEVERITY.HIGH;
        }
      });
    }
  });

  // Check 5: Circular dependencies
  // Since depId must be < task.id to be logically ordered, any violation of ordering is already caught.
  // But let's build a general cycle detection (DFS) to be safe.
  const adj = {};
  tasks.forEach(t => {
    adj[t.id] = t.depends_on || [];
  });

  const visited = new Set();
  const recStack = new Set();
  let hasCycle = false;

  function dfs(node) {
    visited.add(node);
    recStack.add(node);

    const neighbors = adj[node] || [];
    for (const neighbor of neighbors) {
      if (!visited.has(neighbor)) {
        if (dfs(neighbor)) return true;
      } else if (recStack.has(neighbor)) {
        return true;
      }
    }

    recStack.delete(node);
    return false;
  }

  for (const t of tasks) {
    if (!visited.has(t.id)) {
      if (dfs(t.id)) {
        hasCycle = true;
        break;
      }
    }
  }

  if (hasCycle) {
    issues.push("Circular dependency detected in tasks execution flow");
    severity = SEVERITY.HIGH;
  }

  const valid = issues.length === 0;

  return {
    valid,
    issues,
    severity: valid ? SEVERITY.NONE : severity,
    confidence: valid ? 0.98 : 0.70
  };
}
