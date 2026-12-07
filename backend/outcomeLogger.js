import fs from 'fs';
import path from 'path';
import { getModelStatus } from './modelRegistry.js';
import { isPrivateExecution } from './privacyBoundary.js';
import { fileURLToPath } from 'url';
import { purgeMetricTraces } from './traceRetention.js';
import { appendBoundedMetricTrace } from './boundedTraceStore.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const logPath = path.join(root, 'logs', 'routing-outcomes.jsonl');
const purge = () => { try { purgeMetricTraces(logPath); } catch { console.warn('[CHLOQ] TRACE_PURGE_FAILED'); } };
purge();
const purgeTimer = setInterval(purge, 86400000);
purgeTimer.unref();

export function sanitizeOutcome(event) {
  const models = Object.values(getModelStatus().tiers).map(model => model.id);
  const types = ['general','simple_qa','formatting','extraction','summarization','research_lookup','reasoning','coding','complex_math','complex_coding','prediction','deep_comparison','complex_reasoning'];
  return { schema_version: 2, observed_at: new Date().toISOString(),
    task_id: Number.isInteger(event.taskId) && event.taskId >= 0 && event.taskId <= 1000 ? event.taskId : null,
    hub: ['local','cloud'].includes(event.hub) ? event.hub : null,
    model: models.includes(event.model) ? event.model : 'unclassified',
    reasoning_type: types.includes(event.reasoningType) ? event.reasoningType : 'unknown',
    complexity: Number.isFinite(event.complexity) && event.complexity >= 0 && event.complexity <= 100 ? event.complexity : null,
    web_augmented: event.webAugmented === true,
    duration_ms: Number.isFinite(event.durationMs) && event.durationMs >= 0 ? Math.round(event.durationMs) : null,
    success: event.success === true, error_class: event.errorClass ? 'EXECUTION_FAILED' : null };
}

export function logRoutingOutcome(event) {
  if (isPrivateExecution()) return;
  try {
    fs.mkdirSync(path.dirname(logPath), { recursive: true });
    const safe = sanitizeOutcome(event);
    appendBoundedMetricTrace(logPath, `${JSON.stringify(safe)}\n`);
  } catch (error) {
    console.warn('[CHLOQ] OUTCOME_WRITE_FAILED');
  }
}
