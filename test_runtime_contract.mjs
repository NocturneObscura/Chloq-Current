import assert from 'node:assert/strict';
import { tierForModel } from './backend/localRuntime.js';
import { getModelStatus } from './backend/modelRegistry.js';

assert.equal(tierForModel('smollm3-3b'), '3B');
assert.equal(tierForModel('qwen2.5-7b-instruct'), '7B');
assert.equal(tierForModel('qwen3-4b'), '4B');
assert.equal(tierForModel('ministral-3-8b-reasoning-2512'), '8B');
assert.equal(tierForModel('gemma-2-9b-it'), '9B');

const status = getModelStatus();
assert.equal(status.runtime.provider, 'llama.cpp');
assert.ok(['ready', 'downloading', 'missing'].includes(status.tiers['3B'].state), 'portable snapshots may omit GGUF weights');
assert.ok(status.tiers['7B'].companionPaths.length === 1, 'sharded 7B must declare its companion shard');
if (status.tiers['7B'].state === 'ready') {
  assert.ok(status.tiers['7B'].companionPaths.every(Boolean));
}
console.log('Runtime contract checks passed.');
