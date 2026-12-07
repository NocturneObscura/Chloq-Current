import assert from 'node:assert/strict';
import { generateNvidiaChat, isRetryableNvidiaError } from './backend/nvidiaProvider.js';

let captured;
const result = await generateNvidiaChat({
  apiKey: 'test-only-key',
  messages: [{ role: 'user', content: 'hello' }],
  fetchImpl: async (url, options) => {
    captured = { url, options };
    return new Response(JSON.stringify({ model: 'test/model', choices: [{ finish_reason:'stop',message: { content: 'ok' } }] }));
  }
});

assert.equal(result.content, 'ok');
assert.equal(captured.url, 'https://integrate.api.nvidia.com/v1/chat/completions');
assert.equal(captured.options.headers.Authorization, 'Bearer test-only-key');
assert.equal(JSON.parse(captured.options.body).stream, false);
assert.equal(isRetryableNvidiaError({ status: 429 }), true);
assert.equal(isRetryableNvidiaError({ status: 401 }), false);
console.log('NVIDIA provider contract checks passed.');
