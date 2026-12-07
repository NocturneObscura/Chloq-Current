import test from 'node:test';
import assert from 'node:assert/strict';
import {getConfig} from '../backend/config.js';
import {hardwareAdmission} from '../backend/admission.js';

test('production admission stops at85C and rejects unsafe configuration',()=>{
  const config=getConfig(),original=config.hardware;
  const metrics={cpu_temp_celsius:84.9,ram_available_mb:4000};
  try {
    config.hardware={maxLocalTemperatureC:85};
    assert.equal(hardwareAdmission(metrics).admitted,true);
    for(const temp of [85,86,90,NaN,Infinity,null])
      assert.equal(hardwareAdmission({...metrics,cpu_temp_celsius:temp}).admitted,false);
    config.hardware={maxLocalTemperatureC:100};
    assert.equal(hardwareAdmission({...metrics,cpu_temp_celsius:85}).admitted,false);
    config.hardware={maxLocalTemperatureC:80};
    assert.equal(hardwareAdmission({...metrics,cpu_temp_celsius:80}).admitted,false);
    for(const limit of [NaN,Infinity,'85',0,-1]) {
      config.hardware={maxLocalTemperatureC:limit};
      assert.equal(hardwareAdmission(metrics).admitted,false);
    }
    config.hardware={};
    assert.equal(hardwareAdmission(metrics).admitted,true);
    assert.equal(hardwareAdmission({...metrics,cpu_temp_celsius:85}).admitted,false);
  } finally {config.hardware=original;}
});
