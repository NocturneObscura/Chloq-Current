import {deriveExecutionBudget} from '../../backend/executionBudget.js';
// Closed bounded diagnostic arm. Provenance:50 seed17 non-thinking observations;
// Broader thinking/context calibration remains unproven despite small pilots;
// real whole-request deadline is authoritative.
export function qwenThinkingBudget(remainingMs,{extended=false}={}) {
  return deriveExecutionBudget({promptTokens:extended?512:640,maxTokens:extended?512:384,
    promptTokensPerSecond:21*.75,generationTokensPerSecond:10.65*.75,
    loadMs:30000,marginMs:20000,remainingMs});
}
