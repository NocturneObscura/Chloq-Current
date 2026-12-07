import fs from 'node:fs';
import crypto from 'node:crypto';
import { getModelStatus, modelMemoryAdmission } from '../backend/modelRegistry.js';
import { getSystemMetrics } from '../backend/hardwareVector.js';
import { hardwareAdmission } from '../backend/admission.js';
import { generateLocalChat } from '../backend/localRuntime.js';
import { withPrivateBoundary } from '../backend/privacyBoundary.js';

// Fixed synthetic prompts only. Direct local runtime, no cloud or search path.
const cases = [
  { id: 'micro-format', prompt: 'Return exactly this word in uppercase: hello. Output only the uppercase word.', expected: 'HELLO' },
  { id: 'micro-qa', prompt: 'How many days are in a week? Output only the integer.', expected: '7' },
  { id: 'micro-cleanup', prompt: 'Correct the spelling of this word: recieve. Output only the corrected word.', expected: 'receive' }
];

try {
  if (process.argv.slice(2).some(arg => arg !== '--run')) throw new Error('Usage: node scripts/micro_smoke.mjs [--run]');
  const model = getModelStatus().tiers['1B'];
  const metrics = await getSystemMetrics();
  const admission = modelMemoryAdmission('1B', model, metrics);
  const safe = hardwareAdmission(metrics);
  const runnable = model.state === 'ready' && admission.admitted && safe.admitted;
  console.log(JSON.stringify({ type: 'preflight', model: model.id, state: model.state,
    runnable_now: runnable, memory: admission, safety: safe, quality_status: model.qualityStatus }));
  if (process.argv.includes('--run')) {
    if (!runnable) throw new Error('1B inference refused: download or hardware admission not ready');
    const hash = crypto.createHash('sha256');
    for await (const chunk of fs.createReadStream(model.path)) hash.update(chunk);
    if (hash.digest('hex') !== model.sha256) throw new Error('1B checksum mismatch; inference refused');
    await withPrivateBoundary(async () => {
      for (const item of cases) {
        const started = performance.now();
        const before = await getSystemMetrics();
        const measured = await generateLocalChat({ tier: '1B', messages: [
          { role: 'system', content: 'Complete the requested short text task. Follow its output format exactly.' },
          { role: 'user', content: item.prompt }
        ], temperature: 0, maxTokens: 32, timeoutMs: 60000, requirePrivateRuntime: true, returnMetadata: true });
        const output = measured.content;
        console.log(JSON.stringify({ benchmark_id: item.id, model: model.id,
          output, runtime_timings: measured.timings, exact_match: output.trim() === item.expected,
          duration_ms: Math.round(performance.now() - started), before, after: await getSystemMetrics(),
          scope: 'Tiny synthetic smoke checks; not representative quality or peak/model RSS measurement' }));
      }
    });
  }
} catch (error) { console.error(error.message); process.exitCode = 1; }
