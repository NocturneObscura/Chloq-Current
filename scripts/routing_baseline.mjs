import { orchestrate } from '../backend/executionOrchestrator.js';
import { getSystemMetrics } from '../backend/hardwareVector.js';
const prompts = [
  'wassup bro', 'Define a noun', 'What is photosynthesis?', 'Correct spelling: recieve',
  'Format apple banana as a numbered list', 'Summarize a paragraph about rain',
  'Extract quantities: 12 bolts and 7 washers', 'Translate hello into French',
  'Write a JavaScript median function', 'Explain a JavaScript null error',
  'Compare two sorting algorithms', 'Prove a difficult theorem',
  'Research current battery announcements', 'Find the current NVDA stock price',
  'Predict next month stock returns', 'Write a long fictional story',
  'Extract data, analyze patterns and format a report', 'x=1.2 y=0.3 x^2+y^2=z',
  'Search stock prices x=spacexai y=nvidia x^2025+y^2025=z',
  'List five practical study habits'
];
const live = await getSystemMetrics();
for (const [scenario, metrics] of [['current_host_snapshot', live], ['synthetic_headroom_control', {
  cpu_usage_percent: 20, cpu_temp_celsius: 45, ram_available_mb: 12000, ram_total_mb: 16000
}]]) {
  const counts = { local: 0, cloud: 0, no_memory_candidate: 0, capability_rejected: 0, tools: 0 };
  for (const prompt of prompts) {
    const plan = await orchestrate(prompt, { mockMode: true, metrics });
    for (const task of plan.decomposition.tasks) {
      const trace = task.routing_trace;
      counts[task.hub]++;
      if (trace?.executor_kind === 'deterministic_tool') counts.tools++;
      else if (trace) {
        if (!trace.candidates.some(c => c.state === 'ready' && c.memory_pass)) counts.no_memory_candidate++;
        if (!trace.capability_policy_pass) counts.capability_rejected++;
      }
    }
  }
  console.log(JSON.stringify({ scenario, prompts: prompts.length, counts,
    scope: 'Heuristic decomposition and planning only; no inference, cloud calls or answer-quality measurements', metrics }));
}
