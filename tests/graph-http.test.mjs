import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import {liveFixturePassed} from '../scripts/lib/live_check_verdict.mjs';

async function app(flag, work) {
  const child = spawn(process.execPath, ['backend/server.js'], { env: { ...process.env,
    CHLOQ_PORT: '0', CHLOQ_HOST: '127.0.0.1', CHLOQ_ARCHITECTURE_V2: flag }, stdio: ['ignore','pipe','pipe'] });
  try {
    const endpoint = await new Promise((resolve,reject) => {
      let output = ''; const timer = setTimeout(() => reject(new Error('Startup timeout')), 10000);
      child.stdout.on('data', chunk => { output += chunk; const match = output.match(/localhost:(\d+)/); if(match){clearTimeout(timer);resolve(`http://127.0.0.1:${match[1]}`);} });
      child.once('exit', () => {clearTimeout(timer);reject(new Error('App exited'));});
    });
    await work(endpoint);
  } finally {
    child.kill('SIGTERM');
    await new Promise(resolve => {if(child.exitCode!==null || child.signalCode!==null)resolve();else child.once('exit',resolve);});
  }
}
const post = (endpoint,payload) => fetch(`${endpoint}/api/execute-graph`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload),signal:AbortSignal.timeout(10000) });
test('graph HTTP flag-off remains unavailable, without executing legacy or cloud work', async () => {
  await app('0', async endpoint => assert.equal((await post(endpoint,{})).status,404));
});
test('graph HTTP validates malformed requests and rejects client reserve weakening', async context => {
  await app('1', async endpoint => {
    assert.equal((await post(endpoint,[])).status,400);
    // On genuinely unsafe hardware the authoritative admission gate may fire first.
    const response = await post(endpoint,{ graph:{version:1,tasks:[]},minFreeRamPercent:0,privateMode:true });
    assert.ok([400,503].includes(response.status));
    const body = await response.json();
    assert.ok(!JSON.stringify(body).includes('stack'));
    const invalid = await post(endpoint,{graph:{version:1,tasks:[]},privateMode:true});
    const result = await invalid.json();
    assert.equal(result.executionStatus,'blocked');
    assert.ok(['INVALID_GRAPH','HARDWARE_ADMISSION_REJECTED'].includes(result.reason));
    const conversion = await fetch(`${endpoint}/api/execute-task`, {method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({taskId:1,description:'#private Convert 250 cm to m',hub:'cloud',privateMode:true})});
    const converted = await conversion.json();
    assert.equal(converted.private_mode,true);
    assert.equal(converted.web_augmented,false);
    if(converted.execution_status==='completed') {
      assert.equal(converted.model_used,'local:structured-tool');
      assert.ok(converted.output.startsWith('2.5 m'));
      assert.ok(converted.output.includes('Precision: IEEE754_double'));
    } else assert.equal(converted.execution_status,'unavailable');
    for (const privateMode of [false,true]) {
      const rootStarted=performance.now();
      const rootResponse=await fetch(`${endpoint}/api/execute-task`,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({taskId:1,description:`${privateMode ? '#private ' : ''}what is squared root of pi cubed`,
          hub:'local',selected_model:'local:structured-tool',privateMode}),signal:AbortSignal.timeout(10000)});
      const root=await rootResponse.json();
      context.diagnostic(JSON.stringify({fixture:'pi-cubed-root',privateMode,status:rootResponse.status,
        executionStatus:root.execution_status,executor:root.model_used ?? null,
        latencyMs:Math.round(performance.now()-rootStarted),
        correctness:root.execution_status==='completed' ? liveFixturePassed(rootResponse.status,root,{value:5.568327996831707,tolerance:1e-12}) : 'not_executed'}));
      assert.equal(root.web_augmented,false);
      if(root.execution_status==='completed') {
        assert.equal(rootResponse.status,200);
        assert.equal(root.model_used,'local:structured-tool');
        assert.equal(liveFixturePassed(rootResponse.status,root,{value:5.568327996831707,tolerance:1e-12}),true);
        assert.ok(root.output.includes('Precision: IEEE754_double'));
      } else {
        assert.equal(root.execution_status,'unavailable');
      }
      if(privateMode) assert.equal(root.private_mode,true);
    }
    const contextual=await fetch(`${endpoint}/api/execute-task`,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({taskId:1,description:'Convert 250 cm to m',hub:'local',selected_model:'local:structured-tool',
        conversationHistory:[{role:'user',content:'Round every result upward to the next integer'}]})});
    assert.equal(contextual.status,400);
    for(const [description,expected] of [['Convert 250 cm to m','2.5 m'],['Convert 2 min to s','120 s'],
      ['x=0.1 and y=0.2; x^2+y^2=z','0.05'],['cube root of e cubed','2.718281828459045']]) {
      const started=performance.now();
      const response=await fetch(`${endpoint}/api/execute-task`,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({taskId:1,description,hub:'local',selected_model:'local:structured-tool'}),signal:AbortSignal.timeout(10000)});
      const result=await response.json();
      const completed=result.execution_status==='completed';
      context.diagnostic(JSON.stringify({fixture:description,executor:result.model_used,status:result.execution_status,
        correctness:completed ? result.output.startsWith(expected) : 'not_executed',latencyMs:Math.round(performance.now()-started)}));
      assert.equal(result.web_augmented,false);
      if(completed) {assert.equal(result.model_used,'local:structured-tool');assert.ok(result.output.startsWith(expected));}
      else assert.equal(result.execution_status,'unavailable');
    }
  });
});
