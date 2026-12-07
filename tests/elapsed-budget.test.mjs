import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {EventEmitter} from 'node:events';
import {elapsedBudget} from '../backend/elapsedBudget.js';
import {requestCancellation,assertRequestBudget,executionRequestCancellation} from '../backend/requestCancellation.js';

test('suspend-inclusive elapsed budget expires despite a nearly stationary monotonic clock',()=>{
  let mono=100,boot=10000;
  const budget=elapsedBudget(180000,{monotonic:()=>mono,boot:()=>boot,platform:'linux'});
  mono+=10;boot+=180001;
  assert.equal(budget.status().error,'REQUEST_DEADLINE_EXCEEDED');
});
test('invalid or regressing clocks fail closed and cannot recover into a longer deadline',()=>{
  for(const value of [NaN,Infinity,-1]){
    let boot=100;
    const budget=elapsedBudget(1000,{monotonic:()=>10,boot:()=>boot,platform:'linux'});
    boot=value;assert.equal(budget.status().error,'REQUEST_CLOCK_UNAVAILABLE');
    boot=100;assert.equal(budget.status().error,'REQUEST_CLOCK_UNAVAILABLE');
  }
});
test('deadline checkpoints reject an injected resume before an HTTP success can be accepted',()=>{
  const read=fs.readFileSync;let uptime=100;
  fs.readFileSync=function(file,...args){return String(file)==='/proc/uptime'?`${uptime}.00 0.00`:read.call(this,file,...args);};
  try {
    const req=new EventEmitter(),res=new EventEmitter();res.writableEnded=false;
    let calls=0;
    const signal=requestCancellation(req,res,{timeoutMs:180000,onDeadline:()=>calls++});
    uptime+=181;
    assert.throws(()=>assertRequestBudget(signal),/deadline exceeded/);
    assert.equal(signal.reason.code,'REQUEST_DEADLINE_EXCEEDED');assert.equal(calls,1);
    assert.equal(req.listenerCount('aborted'),0);assert.equal(res.listenerCount('close'),0);
  } finally {fs.readFileSync=read;}
});
test('missing suspend clock returns a content-free unavailable HTTP response',()=>{
  const read=fs.readFileSync;
  fs.readFileSync=function(file,...args){if(String(file)==='/proc/uptime')throw Error('synthetic clock unavailable');return read.call(this,file,...args);};
  try {
    const req=new EventEmitter(),res=new EventEmitter();res.writeHead=status=>res.status=status;
    res.end=body=>{res.body=JSON.parse(body);res.writableEnded=true;res.emit('finish');};
    const signal=executionRequestCancellation(req,res);
    assert.equal(signal.aborted,true);assert.equal(res.status,504);
    assert.deepEqual(res.body,{error:'REQUEST_CLOCK_UNAVAILABLE',execution_status:'unavailable',model_used:'none',output:null});
  } finally {fs.readFileSync=read;}
});
