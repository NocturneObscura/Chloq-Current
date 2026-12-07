import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

test('failed credential removal displays recovery guidance and preserves the displayed list',async()=>{
  const elements=new Map();
  const element=()=>({value:'',textContent:'',innerHTML:'',style:{},classList:{add(){},remove(){}},querySelector:()=>element(),querySelectorAll:()=>[],appendChild(){},addEventListener(){}});
  const get=id=>{if(!elements.has(id))elements.set(id,element());return elements.get(id);};
  const recovery='Credential store is unreadable; existing data was not reset. Restore a reviewed keys.enc backup with its matching master.key before changing credentials.';
  let fail=true;
  const context=vm.createContext({document:{getElementById:get,createElement:element,querySelector:()=>element()},window:{addEventListener(){}},console:{warn(){}},AbortController,AbortSignal,setTimeout,clearTimeout,
    fetch:async(url)=>url==='/api/keys/list'?{ok:true,json:async()=>({gemini:['...TEST'],nvidia:[],revision:'1'.repeat(64)})}:fail?{ok:false,status:503,json:async()=>({error:recovery})}:{ok:true,json:async()=>({removed:true,keys:[],revision:'2'.repeat(64)})}});
  vm.runInContext(fs.readFileSync(new URL('../frontend/app.js',import.meta.url),'utf8'),context);
  await vm.runInContext('fetchSavedKeys()',context);
  const displayed=get('saved-keys-list').innerHTML;
  await vm.runInContext('removeStoredKey(0)',context);
  assert.equal(get('key-status').textContent,recovery);
  assert.equal(get('saved-keys-list').innerHTML,displayed);
  fail=false;await vm.runInContext('fetchSavedKeys()',context);await vm.runInContext('removeStoredKey(0)',context);
  assert.equal(get('key-status').textContent,'');assert.equal(get('saved-keys-list').innerHTML,'');
});

test('failed tasks remain failed and block downstream synthesis in the real frontend', async () => {
  const element = () => ({ value: '', style: {}, classList: { add() {}, remove() {} }, querySelector: () => element(), appendChild() {}, addEventListener() {} });
  const logs = [], requests = [];
  let outputs;
  const context = vm.createContext({
    document: { getElementById: () => element(), createElement: element, querySelector: () => element() },
    window: { addEventListener() {} },
    console, setTimeout: callback => { queueMicrotask(callback); return 0; }, clearTimeout() {},
    fetch: async (url, request) => { requests.push(JSON.parse(request.body).taskId); return { ok: false, status: 503 }; }
  });
  vm.runInContext(fs.readFileSync(new URL('../frontend/app.js', import.meta.url), 'utf8'), context);
  context.captureLog = text => logs.push(text);
  context.captureOutput = value => { outputs = value; return ''; };
  vm.runInContext('writeStreamLog = captureLog; compileResponseHTML = (_, values) => captureOutput(values); appendMessage = () => {};', context);
  const task = (id, depends_on) => ({ id, description: `Task ${id}`, hub: 'local', reasoning_type: 'general', depends_on });
  context.plan = { decomposition: { tasks: [task(1, []), task(2, [1])] }, execution_plan: { groups: [{ group: 0, hub: 'local', tasks: [1] }, { group: 1, hub: 'local', tasks: [2] }] } };
  await vm.runInContext('runExecutionSimulation(plan)', context);
  assert.deepEqual(requests, [1]);
  assert.match(outputs[1], /^\[FAILED\]/);
  assert.match(outputs[2], /^\[BLOCKED\]/);
  assert.ok(logs.some(line => line.includes('[BLOCKED]')));
  assert.ok(!Object.values(outputs).some(value => value.includes('processed successfully')));
});

test('unknown difficulty remains null in the real frontend execution payload',async()=>{
  const element=()=>({value:'',style:{},classList:{add(){},remove(){}},querySelector:()=>element(),appendChild(){},addEventListener(){}});
  const requests=[];
  const context=vm.createContext({document:{getElementById:()=>element(),createElement:element,querySelector:()=>element()},
    window:{addEventListener(){}},console,setTimeout:callback=>{queueMicrotask(callback);return 0;},clearTimeout(){},
    fetch:async(url,request)=>{requests.push(JSON.parse(request.body));return {ok:false,status:503};}});
  vm.runInContext(fs.readFileSync(new URL('../frontend/app.js',import.meta.url),'utf8'),context);
  vm.runInContext('writeStreamLog=()=>{}; compileResponseHTML=()=>""; appendMessage=()=>{};',context);
  context.plan={decomposition:{tasks:[{id:1,description:'Original intact request',hub:'cloud',hub_hint:'cloud',original_complexity:null,depends_on:[]}]},
    execution_plan:{groups:[{group:0,hub:'cloud',tasks:[1]}]}};
  await vm.runInContext('runExecutionSimulation(plan)',context);
  assert.equal(requests.length,1);assert.equal(requests[0].complexity,null);
  assert.equal(requests[0].hub_hint,'cloud');
  assert.equal(requests[0].reasoning_type,'unknown');
  assert.equal(requests[0].needs_web,undefined);
  assert.equal(requests[0].description,'Original intact request');
});

test('ready dependent work can start while an unrelated local task is still running', async () => {
  const element = () => ({ value: '', style: {}, classList: { add() {}, remove() {} },
    querySelector: () => element(), appendChild() {}, addEventListener() {} });
  const starts = [];
  const finish = new Map();
  let captured;
  const context = vm.createContext({
    document: { getElementById: () => element(), createElement: element, querySelector: () => element() },
    window: { addEventListener() {} }, console, setTimeout: callback => { queueMicrotask(callback); return 0; },
    clearTimeout() {},
    fetch: (_url, request) => {
      const payload = JSON.parse(request.body);
      starts.push(payload);
      return new Promise(resolve => finish.set(payload.taskId, () => resolve({
        ok: true, json: async () => ({ execution_status: 'completed', output: 'Output ' + payload.taskId })
      })));
    }
  });
  vm.runInContext(fs.readFileSync(new URL('../frontend/app.js', import.meta.url), 'utf8'), context);
  context.capture = values => { captured = values; return ''; };
  vm.runInContext('writeStreamLog = () => {}; compileResponseHTML = (_, values) => capture(values); appendMessage = () => {};', context);
  const task = (id, hub, depends_on) => ({ id, hub, depends_on, description: 'Task ' + id });
  const a = task(1, 'local', []), b = task(2, 'local', []), c = task(3, 'cloud', [1]), final = task(4, 'local', [2, 3]);
  context.plan = {
    decomposition: { tasks: [b, a, c, final] },
    execution_plan: { groups: [
      { group: 0, hub: 'local', tasks: [2, 1] },
      { group: 1, hub: 'cloud', tasks: [3] },
      { group: 2, hub: 'local', tasks: [4] }
    ] }
  };
  const running = vm.runInContext('runExecutionSimulation(plan)', context);
  const settle = () => new Promise(resolve => setImmediate(resolve));
  await settle();
  assert.deepEqual(starts.map(x => x.taskId), [1]);
  finish.get(1)();
  await settle();
  assert.deepEqual(starts.map(x => x.taskId).sort(), [1, 2, 3]);
  assert.equal(starts.find(x => x.taskId === 3).partialInput, 'Output 1');
  finish.get(3)();
  await settle();
  assert.equal(starts.length, 3);
  finish.get(2)();
  await settle();
  assert.deepEqual(starts.map(x => x.taskId).sort(), [1, 2, 3, 4]);
  assert.equal(starts.at(-1).partialInput, 'Output 2\n\nOutput 3');
  finish.get(4)();
  await running;
  assert.equal(captured[4], 'Output 4');
});
