// Public synthetic controller stimuli only. No model, network, clock or native claims.
import fs from 'node:fs';
import vm from 'node:vm';
export const task = (id = 1, depends_on = [], reasoning_type = 'general', description = 'Public task') =>
  ({ id, depends_on, reasoning_type, description, hub: 'local', original_complexity: 20, needs_web: false });
export const planFor = tasks => ({ metadata: {}, decomposition: { tasks }, models: {},
  execution_plan: { groups: tasks.map((t, i) => ({ group: i, hub: t.hub, tasks: [t.id] })) },
  ratio: { after_headroom: 1 }, vector: { c1: 0, c2: 0, c3: 0 } });
export function frontend({ plan = planFor([task()]), responses = { 1: { output: 'FINAL_OK' } }, handler } = {}) {
  const elements = new Map(), requests = [], shown = [], executions = [], logs = [];
  let storageWrites = 0;
  const element = () => {
    const e = { listeners: {}, value: '', innerHTML: '', style: {}, classList: { add() {}, remove() {} },
      querySelector: () => element(), appendChild() {}, insertBefore() {}, addEventListener(name, callback) { this.listeners[name] = callback; }, remove() {} };
    Object.defineProperty(e, 'textContent', { set(value) {
      this.innerHTML = String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    }, get() { return this.innerHTML; } });
    return e;
  };
  const get = id => { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); };
  const context = vm.createContext({ document: { getElementById: get, createElement: element, querySelector: () => null },
    AbortSignal,AbortController,window: { addEventListener() {} }, console: { log() { logs.push('log'); }, warn() { logs.push('warn'); }, error() { logs.push('error'); } },
    setTimeout: callback => { queueMicrotask(callback); return 0; }, clearTimeout() {},
    localStorage: { setItem() { storageWrites++; } }, sessionStorage: { setItem() { storageWrites++; } },
    fetch: async (url, options) => {
      if (!['/api/orchestrate', '/api/execute-task', '/api/cancel-interaction'].includes(url)) throw Error('Unexpected fixture transport');
      const body = JSON.parse(options.body); requests.push({ url, body });
      if (handler) return handler(url, body, requests, options);
      if (url === '/api/orchestrate') return { ok: true, json: async () => plan };
      const r = responses[body.taskId] ?? {};
      return { ok: r.ok !== false, status: r.ok === false ? 503 : 200,
        json: async () => ({ execution_status: 'completed', model_used: 'synthetic', ...r }) };
    } });
  context.recordShown = (...args) => shown.push(args);
  context.recordExecution = (...args) => executions.push(args);
  vm.runInContext(fs.readFileSync(new URL('../../frontend/imageAttachment.js', import.meta.url), 'utf8'), context);
  vm.runInContext(fs.readFileSync(new URL('../../frontend/app.js', import.meta.url), 'utf8'), context);
  vm.runInContext(`appendMessage=recordShown;appendThinkingBubble=()=>1;removeThinkingBubble=()=>{};
    renderDistributionUI=()=>{};writeStreamLog=()=>{};
    const actualExecution=runExecutionSimulation;
    runExecutionSimulation=(...args)=>{recordExecution(...args);return actualExecution(...args);};`, context);
  const run = code => vm.runInContext(code, context);
  return { context, get, requests, shown, executions, logs, run, storageWrites: () => storageWrites,
    history: () => JSON.parse(run('JSON.stringify(getHistoryForPayload())')),
    async send(prompt = 'PUBLIC_REQUEST') { get('prompt-input').value = prompt; await run('sendMessage()'); },
    main: () => shown.filter(x => x[0] === 'assistant').at(-1)?.[1]?.split('<details')[0] ?? '' };
}
