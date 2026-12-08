import {elapsedBudget} from './elapsedBudget.js';
const budgetChecks=new WeakMap(),controls=new WeakMap();
export function assertRequestBudget(signal) {
  if(signal)budgetChecks.get(signal)?.();
  signal?.throwIfAborted();
}
export function requestBudgetClock(signal) {return controls.get(signal)?.clock;}
export function requestStopStatus(code) {
  return code==='INTERACTION_CANCELLED'||code==='MEMORY_SNAPSHOT_STALE'?409:504;
}
export function bindRequestBudget(signal,authority) {
  try{const control=controls.get(signal);if(!control)throw Error('Unknown request budget');control.bind(authority);}
  catch(error){authority.release();throw error;}
}
export function requestCancellation(req,res,{timeoutMs=180000,onDeadline=null}={}) {
  if(!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>180000)throw Error('Invalid whole-request deadline');
  const controller=new AbortController(),budget=elapsedBudget(timeoutMs);
  let timer,watcher,active=true,shared=null;
  const cleanup=()=>{
    active=false;clearTimeout(timer);clearInterval(watcher);
    shared?.signal.removeEventListener('abort',sharedAbort);shared?.release();
    req.removeListener('aborted',abort);res.removeListener('close',close);
    res.removeListener('finish',cleanup);res.removeListener('close',cleanup);
  };
  const abort=()=>{if(active){shared?.cancel();controller.abort(Error('Client disconnected'));cleanup();}};
  const close=()=>{if(!res.writableEnded)abort();};
  const expire=code=>{
    if(!active)return;
    const message=code==='REQUEST_CLOCK_UNAVAILABLE'?'Request clock unavailable'
      :code==='INTERACTION_CANCELLED'?'Interaction cancelled'
      :code==='MEMORY_SNAPSHOT_STALE'?code:'Request deadline exceeded';
    const error=Object.assign(new Error(message),{code,status:requestStopStatus(code)});
    controller.abort(error);cleanup();onDeadline?.(error);
  };
  const sharedAbort=()=>expire(shared.signal.reason?.code??'INTERACTION_CANCELLED');
  const check=()=>{
    if(!active)return;
    const outer=shared?.status();
    if(outer?.error){expire(outer.error);return;}
    const status=budget.status();if(status.error)expire(status.error);
  };
  controls.set(controller.signal,{clock:budget,bind:authority=>{
    if(!active||shared)throw Error('Request budget already closed or bound');
    shared=authority;shared.signal.addEventListener('abort',sharedAbort,{once:true});check();
    if(shared.signal.aborted)sharedAbort();controller.signal.throwIfAborted();
  }});
  budgetChecks.set(controller.signal,check);
  req.once('aborted',abort);res.once('close',close);res.once('finish',cleanup);res.once('close',cleanup);
  timer=setTimeout(()=>expire('REQUEST_DEADLINE_EXCEEDED'),timeoutMs);timer.unref?.();
  watcher=setInterval(check,Math.min(250,timeoutMs));watcher.unref?.();check();
  if(req.aborted===true||(res.destroyed===true&&!res.writableEnded)){abort();cleanup();}
  return controller.signal;
}
export function executionRequestCancellation(req,res,{timeoutMs=180000}={}) {
  return requestCancellation(req,res,{timeoutMs,onDeadline:error=>{
    if(res.writableEnded||res.destroyed)return;
    if(res.headersSent){res.destroy();return;}
    res.writeHead(error.status,{'Content-Type':'application/json'});
    res.end(JSON.stringify({error:error.code,execution_status:'unavailable',model_used:'none',output:null}));
  }});
}

// Opt-in routing guard: a single planning slice shared by planner and validator.
// Leaving the slice never renews the HTTP or interaction budget.
export function createLocalPlanningSlice(clock, parentSignal) {
  const start=clock.status();
  const limit=Math.min(12000,Math.floor(start.remainingMs/3));
  const cutoff=start.remainingMs-limit;
  const expired=Object.assign(new Error('LOCAL_PLANNING_SLICE_EXCEEDED'),{code:'LOCAL_PLANNING_SLICE_EXCEEDED'});
  const isSliceExpiry=error=>error===expired;
  async function run(work) {
    const controller=new AbortController();
    const signal=AbortSignal.any([parentSignal,controller.signal]);
    const check=()=>{
      if(parentSignal.aborted)return;
      const current=clock.status();
      if(current.error)controller.abort(Object.assign(new Error(current.error),{code:current.error,status:504}));
      else if(!Number.isFinite(current.remainingMs)||current.remainingMs>start.remainingMs)
        controller.abort(Object.assign(new Error('REQUEST_CLOCK_UNAVAILABLE'),{code:'REQUEST_CLOCK_UNAVAILABLE',status:504}));
      else if(limit<1||current.remainingMs<=cutoff)controller.abort(expired);
    };
    check();
    const remaining=Math.max(1,Math.ceil(clock.status().remainingMs-cutoff));
    const timer=setTimeout(()=>{check();if(!signal.aborted)controller.abort(expired);},remaining);
    const poll=setInterval(check,Math.min(100,remaining));
    try {
      signal.throwIfAborted();
      // The provider must settle first. Do not race ahead of its owned
      // runtime cleanup just because a timer fired.
      const result=await work(signal);
      check();
      signal.throwIfAborted();
      return result;
    } catch (error) {
      parentSignal.throwIfAborted();
      check();
      // The outer request can fail before a phase timeout admits a fallback.
      signal.throwIfAborted();
      throw error;
    } finally {
      clearTimeout(timer);
      clearInterval(poll);
    }
  }
  return {run,isSliceExpiry};
}
