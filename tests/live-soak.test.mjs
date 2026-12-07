import test from 'node:test';
import assert from 'node:assert/strict';
import {runLiveSoak,soakWindow} from '../scripts/lib/live_soak.mjs';
test('soak never gives a nearly-expired round a fresh90second budget',async()=>{
  let timeout;const summary=await runLiveSoak(1,{window:{status:()=>({remainingMs:1,error:null})},
    runRound:async options=>{timeout=options.remainingMs;return {total:1,acceptance:'failed'};},telemetry:()=>({}),emit:()=>{}});
  assert.equal(timeout,1);assert.equal(summary.failures,1);assert.equal(summary.requests,1);
});
test('study window includes suspend and fails closed on unavailable or regressing clocks',()=>{
  let mono=0,boot=0;const window=soakWindow(60000,{monotonic:()=>mono,boot:()=>boot});
  mono=1;boot=60000;assert.equal(window.status().remainingMs,0);
  boot=10;assert.equal(window.status().error,'SOAK_CLOCK_UNAVAILABLE');
  assert.equal(soakWindow(60000,{monotonic:()=>0,boot:()=>NaN}).status().error,'SOAK_CLOCK_UNAVAILABLE');
});
test('normal window expiry after a passed round is success; external cancellation is failure',async()=>{
  for(const cancelled of [false,true]){
    let remaining=100;const c=new AbortController();let calls=0;
    const summary=await runLiveSoak(1,{signal:c.signal,window:{status:()=>({remainingMs:remaining,error:null})},
      runRound:async()=>{calls++;return {total:8,acceptance:'passed'};},
      sleepFn:async()=>{remaining=0;if(cancelled){c.abort();throw c.signal.reason;}},telemetry:()=>({}),emit:()=>{}});
    assert.equal(calls,1);assert.equal(summary.requests,8);assert.equal(summary.failures,cancelled?1:0);
  }
});
