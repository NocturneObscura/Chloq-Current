// Speed measurements set a time budget, never a semantic capability label.
export function deriveExecutionBudget({ promptTokens, maxTokens, promptTokensPerSecond,
  generationTokensPerSecond, loadMs = 0, remainingMs = 180000, marginMs = 3000 } = {}) {
  if (!Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > 4096 ||
      !Number.isInteger(promptTokens) || promptTokens < 0 || promptTokens > 131072 ||
      !Number.isFinite(remainingMs) || remainingMs <= 0 || !Number.isFinite(loadMs) || loadMs < 0 ||
      !Number.isFinite(marginMs) || marginMs < 0) return { admitted: false, reason: 'INVALID_EXECUTION_BUDGET' };
  const measured = [promptTokensPerSecond, generationTokensPerSecond].every(speed => Number.isFinite(speed) && speed > 0);
  const estimatedMs = measured ? Math.ceil(loadMs + 1000 * promptTokens / promptTokensPerSecond +
    1000 * maxTokens / generationTokensPerSecond + marginMs) : 120000;
  if (!Number.isSafeInteger(estimatedMs) || estimatedMs < 1)
    return { admitted: false, reason: 'INVALID_EXECUTION_ESTIMATE' };
  const ceilingMs = Math.min(180000, Math.floor(remainingMs));
  if (ceilingMs < 1) return { admitted: false, reason: 'REQUEST_BUDGET_EXHAUSTED' };
  return { admitted: true, timeoutMs: Math.min(estimatedMs, ceilingMs), estimatedMs,
    maxTokens, measurementStatus: measured ? 'measured_speed' : 'conservative_unmeasured',
    estimateFits: estimatedMs <= ceilingMs };
}
