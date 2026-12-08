import test from 'node:test';
import assert from 'node:assert/strict';
import {qualifyLongMode} from './long-mode.mjs';
const spec={modelSha:'a'.repeat(64),runtimeSha:'b'.repeat(64),profile:'long-q8',hostId:'test-host',
  usableInput:50000,reservedOutputAndFraming:2048,thermalCeilingC:85,minimumAvailableMiB:900};
const trial=i=>({...spec,id:'trial-'+i,case:['early','middle','late'][i-1],actualWindow:52048,actualInput:50000,exact:true,
  latencyMs:44000,maxThermalC:75,minAvailableMiB:1100,egress:0,cleanup:true,owned:true,independentThermal:true,cold:true});
const request={spec,trials:[1,2,3].map(trial)};
test('requires exact, independent, in-budget cold trials before claiming support',()=>{
  assert.equal(qualifyLongMode(request).qualified,true);
  assert.equal(qualifyLongMode({...request,trials:[trial(1),trial(2)]}).qualified,false);
});
test('refuses changing pins, short context, stale evidence or inaccurate results',()=>{
  for(const change of [{hostId:'other-host'},{modelSha:'c'.repeat(64)},{actualWindow:52047},{actualInput:49999},{id:'trial-2'},
    {latencyMs:45001},{maxThermalC:85},{minAvailableMiB:899},{egress:1},{cleanup:false},{cold:false},{exact:false},
    {owned:false},{maxThermalC:null},{independentThermal:false}]){
    const r=qualifyLongMode({...request,trials:[{...trial(1),...change},trial(2),trial(3)]});
    assert.equal(r.qualified,false,JSON.stringify(change));
  }
});
test('invalid profile parameters do not silently become lightweight permission',()=>{
  for(const s of [{...spec,usableInput:49999},{...spec,reservedOutputAndFraming:0},{...spec,thermalCeilingC:90},
    {...spec,minimumAvailableMiB:10},{...spec,runtimeSha:'unknown'}])
    assert.equal(qualifyLongMode({...request,spec:s}).qualified,false);
});
