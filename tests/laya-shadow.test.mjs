import test from 'node:test';
import assert from 'node:assert/strict';
import {assessWithLaya} from '../backend/laya.js';
const task={description:'Summarize a public synthetic memo',complexity:20,reasoning_type:'summarization'};
const metrics={ram_available_mb:5000,ram_total_mb:8000,cpu_temp_celsius:50,cpu_usage_percent:20};
test('Laya never recommends local inference with invalid or insufficient hardware',()=>{
  for(const state of [{ram_available_mb:0},{ram_available_mb:200},{ram_available_mb:9000},{cpu_temp_celsius:85},{cpu_temp_celsius:NaN}])
    assert.notEqual(assessWithLaya(task,{...metrics,...state}).local_cloud_recommendation,'local');
});
test('Laya explicit privacy fails closed rather than recommending cloud',()=>{
  for(const t of [{...task,privacy_sensitive:true},{...task,privateMode:true},{...task,description:'private synthetic memo'}]) {
    const result=assessWithLaya(t,{...metrics,ram_available_mb:200});
    assert.equal(result.privacy_sensitive,true);assert.equal(result.local_cloud_recommendation,'blocked');
  }
});
test('Laya unknown difficulty is not extreme or an executable recommendation',()=>{
  const result=assessWithLaya({...task,complexity:'bad'},metrics);
  assert.equal(result.complexity_band,'unknown');assert.equal(result.preferred_tier,null);
  assert.equal(result.local_cloud_recommendation,'blocked');assert.equal(result.confidence,null);
});
test('Laya remains uncalibrated shadow and claims no local vision',()=>{
  const result=assessWithLaya(task,metrics,{hasImage:true});
  assert.notEqual(result.local_cloud_recommendation,'local');
  assert.equal(result.controls_routing,false);assert.equal(result.confidence_is_calibrated,false);
});
