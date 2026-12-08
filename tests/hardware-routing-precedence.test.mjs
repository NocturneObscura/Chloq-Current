import {installRegularModelStats} from './fixtures/regular-model-stats.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {orchestrate} from '../backend/executionOrchestrator.js';
const metrics={cpu_usage_percent:10,cpu_temp_celsius:45,ram_available_mb:12000,ram_free_mb:12000,ram_total_mb:16000};
test('model eligibility can demote local work but cannot override the hardware-ratio floor',async()=>{
 const exists=fs.existsSync,stat=fs.statSync;
 const restoreModelStats=installRegularModelStats({size:1024});
 fs.existsSync=function(name){if(String(name).endsWith('.gguf'))return true;return exists.call(this,name);};
 fs.statSync=function(name,...args){if(String(name).endsWith('.gguf'))return{size:1024};return stat.call(this,name,...args);};
 try{
  const plan=cpu=>orchestrate('PUBLIC task',{mockMode:true,simulatedComplexity:30,metrics:{...metrics,cpu_usage_percent:cpu}});
  const ordinary=await plan(10);assert.equal(ordinary.decomposition.tasks[0].hub,'local');assert.equal(ordinary.decomposition.tasks[0].selected_model,'smollm3-3b');
  const saturated=await plan(99.9);assert.ok(saturated.ratio.after_headroom<0.10);assert.equal(saturated.decomposition.tasks[0].hub,'cloud');assert.equal(saturated.decomposition.tasks[0].selected_model,null);
  const limited=await orchestrate('PUBLIC task',{mockMode:true,simulatedComplexity:30,metrics:{...metrics,ram_available_mb:3300,ram_free_mb:3300}});assert.equal(limited.decomposition.tasks[0].hub,'cloud');
 }finally{restoreModelStats();fs.existsSync=exists;fs.statSync=stat;}
});
