import assert from 'node:assert/strict';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import test from 'node:test';
const root=path.resolve(process.argv[2] ?? process.env.CHLOQ_CANDIDATE ?? '');
const from=part=>import(pathToFileURL(path.join(root,part)));
const {hardwareAdmission}=await from('backend/admission.js');
const {getSystemMetrics}=await from('backend/hardwareVector.js');
const {orchestrate}=await from('backend/executionOrchestrator.js');
const {installRegularModelStats}=await from('tests/fixtures/regular-model-stats.mjs');
const source=(status)=>({cpu_temperature:{status},memory:{status:'measured'}});
const input=(temperature,status='measured')=>({cpu_usage_percent:10,cpu_temp_celsius:temperature,
  ram_available_mb:12000,ram_free_mb:12000,ram_total_mb:16000,metric_sources:source(status)});
const matrix=[
  ['cool',input(45),true],['at hard stop',input(85),false],['hot',input(93),false],
  ['absent',input(null,'unavailable'),false],['contradictory cool',input(42,'unavailable'),false],
  ['invalid measured',input(Infinity),false],['recovered fresh cool',input(42),true]
];
test('isolated modeled thermal sequence exercises actual admission and planning',async()=>{
  const restore=installRegularModelStats({size:1024});
  try {
    for(const [name,metrics,allowed] of matrix){
      const decision=hardwareAdmission(metrics);
      const plan=await orchestrate('PUBLIC synthetic thermal gate fixture',{mockMode:true,simulatedComplexity:30,metrics});
      const [task]=plan.decomposition.tasks;
      assert.equal(decision.admitted,allowed,name);
      assert.equal(task.hub,allowed?'local':'cloud',name);
      assert.equal(task.selected_model,allowed?'smollm3-3b':null,name);
      console.log(JSON.stringify({scope:'simulation_only_no_model',name,temperature:Number.isFinite(metrics.cpu_temp_celsius)?metrics.cpu_temp_celsius:null,source:metrics.metric_sources.cpu_temperature.status,admitted:decision.admitted,plannedHub:task.hub,plannedModel:task.selected_model,reason:decision.reason}));
    }
  }finally{restore();}
});
test('unmodified real host telemetry is checked independently of simulations',async()=>{
 const m=await getSystemMetrics({sampleCpu:false});
 const decision=hardwareAdmission(m);
 const cpu=m.metric_sources.cpu_temperature.status;
 console.log(JSON.stringify({scope:'real_telemetry_only_no_model',temperature:m.cpu_temp_celsius,source:cpu,...decision}));
 if(cpu==='unavailable') {
   assert.equal(m.cpu_temp_celsius,null);
   assert.deepEqual(decision,{admitted:false,reason:'CPU temperature is unavailable'});
 } else {
   assert.equal(cpu,'measured');
 }
});
