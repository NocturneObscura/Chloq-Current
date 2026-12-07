import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

test('mode changes clear private history and drafts; private task requests exclude API keys', async () => {
  const elements = new Map();
  const element = () => ({ value: '', innerHTML: '', textContent: '', style: {}, classList: { add() {}, remove() {} }, querySelector: () => element(), appendChild() {}, addEventListener() {}, remove() {} });
  const get = id => { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); };
  const requests = [];
  const context = vm.createContext({ document: { getElementById: get, createElement: element, querySelector: () => null }, window: { addEventListener() {} },
    console, setTimeout: callback => { queueMicrotask(callback); return 0; }, clearTimeout() {},
    fetch: async (url, request) => { requests.push(JSON.parse(request.body)); return { ok: true, json: async () => ({ execution_status: 'completed', output: 'private answer', model_used: 'local' }) }; }
  });
  vm.runInContext(fs.readFileSync(new URL('../frontend/app.js', import.meta.url), 'utf8'), context);
  vm.runInContext('writeStreamLog = () => {}; compileResponseHTML = () => ""; appendMessage = () => {}; addToHistory("user", "PRIVATE_SENTINEL"); promptInput.value = "private draft"; setConversationPrivacy(true);', context);
  assert.equal(vm.runInContext('conversationHistory.length', context), 0);
  assert.equal(get('prompt-input').value, '');
  get('gemini-key-input').value = 'SECRET_TEST_KEY';
  context.plan = { metadata: { private_mode: true, privacy_token: 'test-token' }, decomposition: { tasks: [{ id: 1, description: 'PRIVATE_SENTINEL', hub: 'cloud', depends_on: [] }] }, execution_plan: { groups: [{ group: 0, hub: 'cloud', tasks: [1] }] } };
  await vm.runInContext('runExecutionSimulation(plan)', context);
  assert.equal(requests[0].privateMode, true);
  assert.equal(requests[0].privacyToken, 'test-token');
  assert.equal(Object.hasOwn(requests[0], 'apiKey'), false);
  vm.runInContext('setConversationPrivacy(false)', context);
  assert.equal(vm.runInContext('conversationHistory.length', context), 0);
  assert.equal(vm.runInContext('privacyToken', context), null);
  const html = fs.readFileSync(new URL('../frontend/index.html', import.meta.url), 'utf8');
  assert.ok(!/<(?:script|link)[^>]+(?:src|href)="https?:/i.test(html));
});
