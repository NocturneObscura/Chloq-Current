import test from 'node:test';
import assert from 'node:assert/strict';
import {getSystemMetrics} from '../backend/hardwareVector.js';
import {hardwareAdmission} from '../backend/admission.js';
test('explicit tool metrics skip CPU sampling without fabricating zero or bypassing admission',async()=>{
  const set=globalThis.setTimeout;let samples=0;
  globalThis.setTimeout=(fn,ms,...args)=>{if(ms===350)samples++;return set(fn,ms,...args);};
  try{
    const fast=await getSystemMetrics({sampleCpu:false});
    assert.equal(samples,0);assert.equal(fast.cpu_usage_percent,null);
    assert.equal(fast.metric_sources.cpu_usage.status,'not_requested');
    assert.ok(Object.hasOwn(fast,'ram_available_mb'));assert.ok(Object.hasOwn(fast,'cpu_temp_celsius'));
    assert.equal(hardwareAdmission({...fast,cpu_temp_celsius:null}).admitted,false);
    assert.equal(hardwareAdmission({...fast,ram_available_mb:null,ram_free_mb:null}).admitted,false);
    await getSystemMetrics();assert.equal(samples,1);
    await assert.rejects(getSystemMetrics({sampleCpu:'false'}),/Invalid CPU/);
  }finally{globalThis.setTimeout=set;}
});
