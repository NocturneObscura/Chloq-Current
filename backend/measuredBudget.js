// Experimental planning only: measured estimates do not replace runtime deadlines.
export function measuredBudget({ promptTokens, maxTokens, contextTokens, promptTokensPerSecond,
  generationTokensPerSecond, startupMs, marginMs, requestBudgetMs = 180000 }) {
  const counts = [promptTokens, maxTokens, contextTokens];
  if (!counts.every(n => Number.isSafeInteger(n) && n > 0) || maxTokens > 4096)
    return { admitted: false, reason: 'invalid_token_counts' };
  if (promptTokens + maxTokens > contextTokens)
    return { admitted: false, reason: 'context_capacity_exceeded' };
  if (![promptTokensPerSecond, generationTokensPerSecond].every(n => Number.isFinite(n) && n > 0))
    return { admitted: false, reason: 'measured_speed_unavailable' };
  if (![startupMs, marginMs, requestBudgetMs].every(n => Number.isFinite(n) && n >= 0)
    || requestBudgetMs <= 0 || requestBudgetMs > 180000)
    return { admitted: false, reason: 'invalid_time_budget' };
  const estimatedMs = Math.ceil(startupMs + marginMs + 1000 * promptTokens / promptTokensPerSecond
    + 1000 * maxTokens / generationTokensPerSecond);
  if (!Number.isSafeInteger(estimatedMs) || estimatedMs > requestBudgetMs)
    return { admitted: false, reason: 'request_budget_exceeded' };
  return { admitted: true, estimatedMs, requestBudgetMs, verificationVerdict: 'unverified' };
}
