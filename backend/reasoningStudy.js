import {hasUnsupportedToolPayload} from './runtimeCompletion.js';

// Experimental profiles are explicit; legacy requests retain their wire format.
export function studySafetyAdmission(metrics = {}) {
  return Number.isFinite(metrics.cpu_temp_celsius) && metrics.cpu_temp_celsius < 85
    && Number.isFinite(metrics.ram_available_mb) && metrics.ram_available_mb >= 900;
}

export function reasoningSettings({ tier, mode, seed = 17 }, enabled = false) {
  if (mode === undefined) return null;
  if (!enabled || !['3B','4B'].includes(tier) || !['on','off'].includes(mode)
      || ![17,29,43].includes(seed)) throw new Error('Invalid reasoning study request');
  const thinking = mode === 'on';
  return { mode, seed, template: { enable_thinking: thinking },
    sampler: { temperature: tier === '4B' && !thinking ? 0.7 : 0.6,
      top_p: tier === '4B' && !thinking ? 0.8 : 0.95,
      top_k: tier === '4B' ? 20 : 0, min_p: 0, seed,
      presence_penalty: 0, frequency_penalty: 0, repeat_penalty: 1 } };
}

export function studyCompletion(data, mode) {
  const message = data?.choices?.[0]?.message || {};
  const raw = typeof message.content === 'string' ? message.content : '';
  let final = raw, reasoningPresent = typeof message.reasoning_content === 'string' && !!message.reasoning_content.trim();
  let invalidBoundary = false;
  const boundaries = [...raw.matchAll(/<\/?think\b/gi)];
  if (boundaries.length) {
    reasoningPresent = true;
    // Only one leading, exact, closed trace has an unambiguous final channel.
    // Last-close slicing silently accepted orphan/repeated/nested delimiters.
    invalidBoundary = boundaries.length !== 2 || !raw.startsWith('<think>', boundaries[0].index)
      || !raw.startsWith('</think>', boundaries[1].index) || !!raw.slice(0, boundaries[0].index).trim();
    final = invalidBoundary ? '' : raw.slice(boundaries[1].index + '</think>'.length);
  }
  const finish = data?.choices?.[0]?.finish_reason;
  const unsupportedTool=hasUnsupportedToolPayload(message);
  if(unsupportedTool)final='';
  const hasFinalAnswer = !!final.trim();
  return { content: final.trim(), reasoningPresent, hasFinalAnswer,
    executionStatus: finish === 'stop' && hasFinalAnswer ? 'completed' : 'incomplete',
    incompleteReason: unsupportedTool ? 'unsupported_tool_payload' : invalidBoundary ? 'invalid_reasoning_boundary' : !hasFinalAnswer ? 'missing_final_answer' : finish === 'length' ? 'output_cap' : finish !== 'stop' ? 'termination_unverified' : null,
    mode, verificationVerdict: 'unverified' };
}
