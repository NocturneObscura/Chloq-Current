import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import * as nodeModule from 'node:module';
import {test} from 'node:test';
import {setTimeout as delay} from 'node:timers/promises';

const root = new URL('../../', import.meta.url);
const app = new URL('backend/server.js', root).href;
const planner = new URL('backend/taskDecomposer.js', root).href;
const stalledPlanner = `
  import {setTimeout as delay} from 'node:timers/promises';
  export async function decomposeTask(_prompt, _metrics, _mock, {signal}) {
    console.log('PLANNER_ENTERED');
    try {await delay(30000, null, {signal}); throw Error('planner fixture did not abort');}
    catch(error) {
      console.log('PLANNER_SETTLED:'+String(signal.reason?.code));
      throw error;
    }
  }
`;
const testSignal = AbortSignal.timeout;
const workBudgetMs = 3000;
const bootstrap = `
  import {registerHooks} from 'node:module';
  registerHooks({load(url, context, nextLoad) {
    if(url===${JSON.stringify(planner)})return {format:'module',source:${JSON.stringify(stalledPlanner)},shortCircuit:true};
    return nextLoad(url,context);
  }});
  globalThis.fetch=async()=>{
    console.log('UNEXPECTED_SERVER_FETCH');
    throw Error('network disabled in fixture');
  };
  await import(${JSON.stringify(app)});
`;

async function run(t, enabled) {
  const child=spawn(process.execPath,['--input-type=module'],{
    cwd:root,
    stdio:['pipe','pipe','pipe'],
    env:{
      PATH:process.env.PATH,
      CHLOQ_PORT:'0', CHLOQ_HOST:'127.0.0.1',
      CHLOQ_REQUEST_BUDGET_MS:String(workBudgetMs),
      CHLOQ_EXPERIMENT_LOCAL_PLANNING_SLICE:enabled?'1':'0',
      // A synthetic path with no model files. Never start or touch a runtime.
      CHLOQ_MODEL_DIR:'/dev/null/chloq-http-slice-fixture',
    },
  });
  const exit=new Promise((resolve,reject)=>{
    child.once('error',reject);
    child.once('close',resolve);
  });
  // Signal only this fixture's Node process. Do not invoke owned-runtime shutdown.
  t.after(async()=>{if(child.exitCode===null&&child.signalCode===null) child.kill('SIGKILL');await exit;});
  let log='';
  child.stdout.setEncoding('utf8').on('data',data=>{log+=data;});
  child.stderr.setEncoding('utf8').on('data',data=>{log+=data;});
  child.stdin.end(bootstrap);
  async function waitFor(pattern) {
    const until=performance.now()+7000;
    while(performance.now()<until) {
      const match=pattern.exec(log);
      if(match)return match;
      if(child.exitCode!==null||child.signalCode!==null)break;
      await delay(10);
    }
    assert.fail(`Missing child receipt ${pattern}: ${log}`);
  }
  const [,port]=await waitFor(/http:\/\/localhost:(\d+)/);
  const response=await fetch(`http://127.0.0.1:${port}/api/orchestrate`,{
    method:'POST',
    headers:{'content-type':'application/json'},
    body:JSON.stringify({prompt:'Define parallax.',conversationHistory:[],outboundPermissions:{web:false,cloud:false}}),
    signal:testSignal(6500),
    redirect:'error',
  });
  const body=await response.json();
  await waitFor(/PLANNER_SETTLED:/);
  assert.equal(log.match(/PLANNER_ENTERED/g)?.length,1);
  assert.doesNotMatch(log,/UNEXPECTED_SERVER_FETCH/);
  assert.equal(body.metadata,undefined);
  assert.equal(body.decomposition,undefined);
  return {status:response.status,body,log};
}

const supported=process.platform==='linux'&&typeof nodeModule.registerHooks==='function';
test('real localhost request falls back after the experimental slice but cannot publish a task on this fixture',
  {skip:!supported},async t=>{
    const result=await run(t,true);
    assert.equal(result.status,403,JSON.stringify(result.body));
    assert.equal(result.body.error,'OUTBOUND_CLOUD_DENIED');
    assert.match(result.log,/PLANNER_SETTLED:LOCAL_PLANNING_SLICE_EXCEEDED/);
  });
test('flag-off localhost control exhausts the original HTTP deadline rather than using the slice',
  {skip:!supported},async t=>{
    const result=await run(t,false);
    assert.equal(result.status,504,JSON.stringify(result.body));
    assert.match(result.log,/PLANNER_SETTLED:REQUEST_DEADLINE_EXCEEDED/);
    assert.doesNotMatch(result.log,/PLANNER_SETTLED:LOCAL_PLANNING_SLICE_EXCEEDED/);
  });
