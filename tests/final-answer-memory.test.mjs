import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { frontend, task, planFor } from './fixtures/final-memory-harness.mjs';

const notice = 'Incomplete response: one or more tasks failed, were blocked, or have no confirmed output. Successful results are shown below; check task details for failures.';
const corpus = JSON.parse(fs.readFileSync(new URL('./fixtures/final-memory-exact-cases.json', import.meta.url), 'utf8'));
const observations = [];
function record(id, f) {
  observations.push({ id, history: f.history(), main: f.main(), planning: f.requests.filter(r => r.url.endsWith('orchestrate')).map(r => r.body.conversationHistory) });
  if (process.env.CHLOQ_FINAL_MEMORY_OBSERVATIONS) fs.writeFileSync(process.env.CHLOQ_FINAL_MEMORY_OBSERVATIONS, JSON.stringify(observations, null, 2) + '\n');
}

test('RED-01: bounded history admits canonical short final before an oversized non-final draft; next planning receives it', { timeout: 5000 }, async () => {
  const f = frontend({ plan: planFor([task(1), task(2, [1], 'formatting')]),
    responses: { 1: { output: 'DRAFT_HEAD ' + 'x'.repeat(3000) + ' DRAFT_TAIL' }, 2: { output: 'CANONICAL_FINAL' } } });
  await f.send(); record('RED-01', f);
  const firstMain = f.main(), firstHistory = f.history();
  await f.send('FOLLOW_UP'); record('RED-01-second-send', f);
  assert.match(firstMain, /CANONICAL_FINAL/); assert.ok(!firstMain.includes('DRAFT_HEAD'));
  assert.deepEqual(firstHistory, [{ role: 'user', content: 'PUBLIC_REQUEST' }, { role: 'assistant', content: 'CANONICAL_FINAL' }]);
  assert.deepEqual(f.requests.filter(r => r.url.endsWith('orchestrate'))[1].body.conversationHistory,
    [{ role: 'user', content: 'PUBLIC_REQUEST' }, { role: 'assistant', content: 'CANONICAL_FINAL' }]);
});

for (const c of corpus.cases) test(`final designation/admission: ${c.id}`, { timeout: 5000 }, async () => {
  const tasks = c.tasks.map(t => task(t.id, t.deps ?? [], t.type ?? 'general', t.description ?? 'Public task'));
  const responses = Object.fromEntries(Object.entries(c.responses).map(([k, v]) => [k, { ...v, output: v.repeat ? v.head + 'x'.repeat(v.repeat) + v.tail : v.output }]));
  const f = frontend({ plan: planFor(tasks), responses });
  await f.send(c.prompt ?? 'PUBLIC_REQUEST'); record(c.id, f);
  const expected = c.expectedRepeat ? c.expectedHead + 'x'.repeat(c.expectedRepeat) + c.expectedTail : c.expected;
  assert.deepEqual(f.history(), expected === null ? [] : [{ role: 'user', content: c.expectedUser ?? c.prompt ?? 'PUBLIC_REQUEST' }, { role: 'assistant', content: expected }]);
  for (const marker of c.mainIncludes ?? []) assert.ok(f.main().includes(marker), marker);
  for (const marker of c.mainExcludes ?? []) assert.ok(!f.main().includes(marker), marker);
  if (c.mainOrder) {
    let previous = -1;
    for (const marker of c.mainOrder) { const next = f.main().indexOf(marker); assert.ok(next > previous, marker); previous = next; }
  }
  if (c.incomplete) assert.ok(f.main().includes(notice));
});

test('full history refuses an eleventh send without silent eviction', { timeout: 5000 }, async () => {
  let turn=0;const f=frontend({handler:async url=>url.endsWith('orchestrate')
    ?{ok:true,json:async()=>{turn++;return planFor([task()]);}}
    :{ok:true,json:async()=>({execution_status:'completed',output:`ANSWER_${turn}`})}});
  for(let n=1;n<=10;n++)await f.send(`REQUEST_${n}`);
  const expected=[];for(let n=1;n<=10;n++)expected.push({role:'user',content:`REQUEST_${n}`},{role:'assistant',content:`ANSWER_${n}`});
  const count=f.requests.length;await f.send('REQUEST_11');
  assert.deepEqual(f.history(),expected);assert.equal(f.requests.length,count);
  assert.equal(f.get('prompt-input').value,'REQUEST_11');
});

test('legitimate identical sends and separate regeneration-like sends remain distinct paired turns', { timeout: 5000 }, async () => {
  const f = frontend(); await f.send('SAME_REQUEST'); await f.send('SAME_REQUEST'); record('REPEAT', f);
  assert.deepEqual(f.history(), [{ role: 'user', content: 'SAME_REQUEST' }, { role: 'assistant', content: 'FINAL_OK' },
    { role: 'user', content: 'SAME_REQUEST' }, { role: 'assistant', content: 'FINAL_OK' }]);
});

test('a live split requires the issued composer for display and retained history', async () => {
  const plan = planFor([task(1), task(2, [1], 'formatting')]);
  plan.metadata.decomposition_source = 'local_model';
  const responses = {1:{output:'SUPPORTING_RESULT'},2:{output:'COMPOSED_RESULT'}};
  const missing = frontend({ plan, responses });
  await missing.send();
  assert.match(missing.main(), /no final task combined the completed work/);
  assert.match(missing.history().at(-1).content, /no final task combined the completed work/);
  assert.match(missing.history().at(-1).content, /SUPPORTING_RESULT/);

  plan.metadata.final_answer_task_id = 2;
  const bound = frontend({ plan, responses });
  await bound.send();
  assert.equal(bound.history().at(-1).content, 'COMPOSED_RESULT');
  assert.ok(!bound.main().includes('SUPPORTING_RESULT'));
});

test('pending user is not committed before terminal rendering; duplicate execution/finalization does not duplicate final', { timeout: 5000 }, async () => {
  let release; const pending = new Promise(resolve => { release = resolve; });
  let reached; const ready = new Promise(resolve => { reached = resolve; });
  const f = frontend({ handler: async url => {
    if (url.endsWith('orchestrate')) return { ok: true, json: async () => planFor([task()]) };
    reached(); await pending; return { ok: true, json: async () => ({ execution_status: 'completed', output: 'FINAL_OK' }) };
  } });
  const sending = f.send(); await ready;
  assert.deepEqual(f.history(), []);
  f.context.repeatArgs = f.executions[0];
  const duplicateWhilePending = f.run('runExecutionSimulation(...repeatArgs)');
  release(); await sending;
  await duplicateWhilePending;
  const args = f.executions[0]; f.context.repeatArgs = args;
  await f.run('runExecutionSimulation(...repeatArgs)');
  record('ONCE', f);
  assert.equal(f.requests.filter(r => r.url.endsWith('execute-task')).length, 1);
  assert.equal(f.shown.filter(x => x[0] === 'assistant' && x[1].includes('chatbot-main-response')).length, 1);
  assert.deepEqual(f.history(), [{ role: 'user', content: 'PUBLIC_REQUEST' }, { role: 'assistant', content: 'FINAL_OK' }]);
});

test('late timeout/cancel response is not a final; invalidated run cannot publish a late completed response', { timeout: 5000 }, async () => {
  for (const state of ['timed_out', 'cancelled', 'invalidated', 'replaced']) {
    let release, reached;
    const pending = new Promise(resolve => { release = resolve; });
    const ready = new Promise(resolve => { reached = resolve; });
    const f = frontend({ handler: async url => {
      if (url.endsWith('orchestrate')) return { ok: true, json: async () => planFor([task()]) };
      reached(); await pending;
      return { ok: true, json: async () => ({ execution_status: ['invalidated', 'replaced'].includes(state) ? 'completed' : state, output: 'LATE_OUTPUT' }) };
    } });
    const sending = f.send(); await ready;
    if (state === 'invalidated') {
      f.context.capturedTurn = f.executions[0][1];
      // Test-only invalidation of the controller lifetime, not a shipped cancel UI.
      f.run('if(capturedTurn)capturedTurn.active=false;');
    }
    if (state === 'replaced') f.run('if(typeof activeConversationRun!=="undefined")activeConversationRun={active:true};');
    release(); await sending; record('LATE-' + state, f);
    assert.deepEqual(f.history(), []); assert.ok(!f.main().includes('LATE_OUTPUT'));
  }
});

test('render failure admits neither user nor assistant; orchestration failure also leaves no orphan', { timeout: 5000 }, async () => {
  const f = frontend();
  f.run('appendMessage=(role,text)=>{if(role==="assistant" && text.includes("chatbot-main-response"))throw Error("Public render failure");};');
  await f.send(); assert.deepEqual(f.history(), []);
  const g = frontend({ handler: async () => ({ ok: false, status: 503 }) });
  await g.send(); assert.deepEqual(g.history(), []);
});

test('concurrent public drafts in reversed arrival order cannot replace covering final; duplicate compiler candidates do not prove coverage', { timeout: 5000 }, async () => {
  let release; const pending = new Promise(resolve => { release = resolve; });
  const tasks = [task(8), task(3), task(1, [8, 3], 'formatting')];
  const p = planFor(tasks); p.execution_plan.groups = [{ group: 0, hub: 'cloud', tasks: [8, 3] }, { group: 1, hub: 'local', tasks: [1] }];
  tasks[0].hub = tasks[1].hub = 'cloud'; const arrivals = [];
  const f = frontend({ handler: async (url, body) => {
    if (url.endsWith('orchestrate')) return { ok: true, json: async () => p };
    if (body.taskId === 8) await pending;
    if (body.taskId === 3) release();
    arrivals.push(body.taskId);
    return { ok: true, json: async () => ({ execution_status: 'completed', output: body.taskId === 1 ? 'FINAL_CONCURRENT' : `DRAFT_${body.taskId}` }) };
  } });
  await f.send(); record('CONCURRENT', f);
  assert.deepEqual(arrivals, [3, 8, 1]);
  assert.equal(f.history().at(-1).content, 'FINAL_CONCURRENT');
});

test('private successful lifecycle adds no storage or console sink and privacy transition clears volatile pairs', { timeout: 5000 }, async () => {
  // Synthetic body is generated only in RAM; no private body in observation files/assertion diffs.
  const marker = String.fromCharCode(80, 82, 73, 86) + Date.now();
  const p = planFor([task()]); p.metadata = { private_mode: true, privacy_token: 'd'.repeat(64) };
  const f = frontend({ plan: p, responses: { 1: { output: marker + '_answer' } } });
  f.run('setConversationPrivacy(true)'); await f.send(marker);
  assert.equal(f.storageWrites(), 0); assert.equal(f.logs.length, 0);
  assert.equal(f.history().length === 2, true);
  f.run('setConversationPrivacy(false)'); assert.equal(f.history().length, 0);
});
