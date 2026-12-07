import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { requestCancellation, executionRequestCancellation } from '../backend/requestCancellation.js';
import { setTimeout as delay } from 'node:timers/promises';
test('normal body close does not cancel; premature response close does', () => {
  const req = new EventEmitter(), res = new EventEmitter(); res.writableEnded = false;
  const signal = requestCancellation(req,res);
  req.emit('close'); assert.equal(signal.aborted,false);
  res.emit('close'); assert.equal(signal.aborted,true);
  assert.equal(req.listenerCount('aborted'),0);
});
test('whole deadline aborts once and removes listeners', async()=>{
  const req=new EventEmitter(),res=new EventEmitter();let calls=0;
  const signal=requestCancellation(req,res,{timeoutMs:20,onDeadline:()=>calls++});
  await delay(50);
  assert.equal(signal.reason.code,'REQUEST_DEADLINE_EXCEEDED');
  assert.equal(calls,1);assert.equal(req.listenerCount('aborted'),0);
  assert.equal(res.listenerCount('finish'),0);assert.equal(res.listenerCount('close'),0);
});
test('finish or disconnect clears deadline rather than triggering a late response',async()=>{
  for(const finish of [true,false]){
    const req=new EventEmitter(),res=new EventEmitter();let calls=0;
    const signal=requestCancellation(req,res,{timeoutMs:20,onDeadline:()=>calls++});
    res.writableEnded=finish;res.emit(finish?'finish':'close');await delay(40);
    assert.equal(calls,0);assert.equal(signal.aborted,!finish);
  }
});
test('execution deadline responds without prompt content and never overwrites started headers',async()=>{
  for(const headersSent of [false,true]){
    const req=new EventEmitter(),res=new EventEmitter();res.headersSent=headersSent;
    res.destroy=()=>{res.destroyed=true;};res.writeHead=status=>{res.status=status;};
    res.end=body=>{res.body=JSON.parse(body);res.writableEnded=true;res.emit('finish');};
    const signal=executionRequestCancellation(req,res,{timeoutMs:10});await delay(30);
    assert.equal(signal.aborted,true);
    if(headersSent){assert.equal(res.destroyed,true);assert.equal(res.status,undefined);}
    else{assert.equal(res.status,504);assert.deepEqual(res.body,{error:'REQUEST_DEADLINE_EXCEEDED',execution_status:'unavailable',model_used:'none',output:null});}
  }
});
test('request deadline can only shorten the 180 second ceiling',()=>{
  for(const timeoutMs of [0,-1,180001,Infinity,NaN,1.5,'20'])
    assert.throws(()=>requestCancellation(new EventEmitter(),new EventEmitter(),{timeoutMs}));
});
test('finished response releases cancellation listeners without aborting', () => {
  const req = new EventEmitter(), res = new EventEmitter(); res.writableEnded = true;
  const signal = requestCancellation(req,res);
  res.emit('finish');assert.equal(res.listenerCount('close'),0);
  res.emit('close');assert.equal(signal.aborted,false);
});
test('a request already aborted before registration cannot start fresh work', () => {
  const req=new EventEmitter(),res=new EventEmitter();req.aborted=true;
  assert.equal(requestCancellation(req,res).aborted,true);
  assert.equal(req.listenerCount('aborted'),0);
  assert.equal(res.listenerCount('finish'),0);
  assert.equal(res.listenerCount('close'),0);
});
test('an already destroyed unfinished response cancels before work starts',()=>{
  const req=new EventEmitter(),res=new EventEmitter();res.destroyed=true;res.writableEnded=false;
  assert.equal(requestCancellation(req,res).aborted,true);
  assert.equal(req.listenerCount('aborted'),0);
  assert.equal(res.listenerCount('close'),0);
  assert.equal(res.listenerCount('finish'),0);
  const finished=new EventEmitter();finished.destroyed=true;finished.writableEnded=true;
  const signal=requestCancellation(new EventEmitter(),finished);
  assert.equal(signal.aborted,false);
  finished.emit('finish');
});
