import test from 'node:test';
import assert from 'node:assert/strict';
import {runPilot} from '../scripts/run_runtime_recovery_pilot.mjs';
const response=(result={code:0,safety:null},admitted=true)=>({status:0,stdout:
  `${JSON.stringify({phase:'preflight',admitted})}\n${JSON.stringify({phase:'result',...result})}\n`});
test('pilot executes exactly the frozen cases sequentially with bounded closed arguments',()=>{
  const indices=[],rows=[];
  const summary=runPilot({spawn:(exe,args,options)=>{
    assert.equal(exe,process.execPath);assert.equal(options.timeout,190000);
    assert.equal(options.maxBuffer,1024*1024);
    assert.deepEqual(args.slice(0,4),['scripts/isolated_9b_trial.mjs','--run','QWEN17','--cap=1024']);
    assert.equal(args[5],'--runtime=official-b11200-pilot');assert.equal(args.length,6);
    indices.push(Number(args[4].split('=')[1]));return response();
  },emit:row=>rows.push(row)});
  assert.deepEqual(indices,[2,7,15,16,24,28,35,39,42,48]);
  assert.equal(summary.executed,10);assert.equal(summary.halted,false);
  assert.equal(rows[0].verification,'unverified_requires_rubric_review');
});
test('pilot stops immediately on rejection, observation failure, signal or safety without retry',()=>{
  for(const child of [response({},false),response({code:139}),response({code:null}),
    response({code:0,safety:'THERMAL'}),{status:1,stdout:''},
    {...response(),error:Error('timeout')}]){
    let calls=0;const summary=runPilot({spawn:()=>{calls++;return child;},emit:()=>{}});
    assert.equal(calls,1);assert.equal(summary.halted,true);
  }
});
test('safe wrong or capped answers remain unverified quality failures, not runtime crashes',()=>{
  let calls=0;const summary=runPilot({spawn:()=>{
    calls++;return {...response({code:0,safety:null,correct:false}),status:1};
  },emit:()=>{}});
  assert.equal(calls,10);assert.equal(summary.halted,false);
  assert.equal(summary.acceptance,'not_established_requires_rubric_review');
});
