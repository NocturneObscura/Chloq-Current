import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {createLocalPlanningSlice} from '../../backend/requestCancellation.js';

test('planner and validator share one slice and cannot renew it',async()=>{
  let remainingMs=45000;
  const clock={status:()=>({remainingMs,error:null})};
  const slice=createLocalPlanningSlice(clock,new AbortController().signal);
  await slice.run(async()=>{remainingMs=35000;});
  await assert.rejects(slice.run(async()=>{remainingMs=33000;}),slice.isSliceExpiry);
});
test('timed-out work must settle before the slice reports fallback eligibility',async()=>{
  const start=performance.now();
  const clock={status:()=>({remainingMs:Math.max(0,150-performance.now()+start),error:null})};
  const slice=createLocalPlanningSlice(clock,new AbortController().signal);
  let settled=false;
  await assert.rejects(slice.run(async signal=>{
    try {await delay(1000,null,{signal});}
    finally {await delay(10);settled=true;}
  }),slice.isSliceExpiry);
  assert.equal(settled,true);
});
test('a parent cancellation cannot turn into a planning fallback',async()=>{
  const controller=new AbortController();
  const clock={status:()=>({remainingMs:45000,error:null})};
  const slice=createLocalPlanningSlice(clock,controller.signal);
  const canceled=Object.assign(new Error('stop'),{code:'INTERACTION_CANCELLED'});
  await assert.rejects(slice.run(async()=>{controller.abort(canceled);}),error=>error===canceled&&!slice.isSliceExpiry(error));
});
test('clock failure is not slice expiry, and immediately expired work never starts',async()=>{
  let remainingMs=45000,error=null;
  const clock={status:()=>({remainingMs,error})};
  const slice=createLocalPlanningSlice(clock,new AbortController().signal);
  await assert.rejects(slice.run(async()=>{error='REQUEST_CLOCK_UNAVAILABLE';remainingMs=0;}),
    e=>e.code==='REQUEST_CLOCK_UNAVAILABLE'&&!slice.isSliceExpiry(e));
  error=null;remainingMs=33000;
  let called=false;
  await assert.rejects(slice.run(async()=>{called=true;}),slice.isSliceExpiry);
  assert.equal(called,false);
});
