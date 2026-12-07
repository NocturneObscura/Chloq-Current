import test from 'node:test';
import assert from 'node:assert/strict';
import {validateDecomposition} from '../backend/decompositionValidator.js';
import {bindOriginalAnswerTask,uncheckedPlanIsIntact,validationRequiresIntactFallback,modelSupportsDecomposition} from '../backend/validationPolicy.js';
import {orchestrate} from '../backend/executionOrchestrator.js';

test('structural validation does not invent a semantic probability',async()=>{
  const result=await validateDecomposition({tasks:[{id:1,description:'Wrong task',complexity:20,depends_on:[]}]},'Original task',true);
  assert.equal(result.valid,true);
  assert.equal(result.confidence,null);
  assert.equal(result.semantic_verdict,'unverified');
  assert.equal(result.validation_source,'structural');
});
test('unchecked plans must retain exact whole task, not rewritten fragments',()=>{
  const original='Translate hello and compute17*23. Do not browse.';
  const task={id:1,description:original,depends_on:[]};
  const validation={valid:true,confidence:null,validation_source:'structural'};
  assert.equal(uncheckedPlanIsIntact({tasks:[task]},original),true);
  for(const tasks of [[{...task,description:'Translate hello'}],
    [{...task,description:original+' '}],[task,{id:2,description:'extra'}],
    [{...task,depends_on:[1]}]]) {
    assert.equal(validationRequiresIntactFallback(validation,{tasks},original),true);
    assert.equal(validationRequiresIntactFallback(validation,{tasks},original,{mockMode:true}),false);
  }
  assert.equal(validationRequiresIntactFallback(validation,{tasks:[task]},original),false);
  for(const value of [null,undefined,{valid:true,confidence:0.98},{validation_source:'model_self_report',valid:true,confidence:null}])
    assert.equal(modelSupportsDecomposition(value),false);
  assert.equal(modelSupportsDecomposition({validation_source:'model_self_report',validator_status:'model_reported_pass',valid:true,confidence:.9}),true);
  assert.equal(validationRequiresIntactFallback(validation,{tasks:[{...task,description:'Changed'}]},original,{mockMode:'true'}),true);
});
test('bounded parser/simulation metadata discloses unverified semantics',async()=>{
  const result=await orchestrate('hello',{mockMode:true,metrics:{cpu_temp_celsius:45,ram_available_mb:4000,ram_total_mb:7200,cpu_usage_percent:1}});
  assert.equal(result.metadata.semantic_verdict,'unverified');
  assert.equal(result.metadata.validation_confidence,null);
  await assert.rejects(orchestrate('mockMode=true',{mockMode:'true'}),/mockMode must be boolean/);
});

test('answer binding preserves issued retrieval work and an existing cloud-only formatter',()=>{
  const first={id:1,complexity:20,depends_on:[]};
  const formatter={id:2,description:'Find source and format',complexity:25,
    reasoning_type:'formatting',needs_web:true,depends_on:[1],hub_hint:'cloud'};
  const withSearch=bindOriginalAnswerTask([first,formatter],'Original request');
  assert.deepEqual(withSearch[1],formatter);
  assert.deepEqual(withSearch[2].depends_on,[1,2]);
  assert.equal(withSearch[2].needs_web,false);
  const reused=bindOriginalAnswerTask([first,{...formatter,needs_web:false}],'Original request');
  assert.equal(reused.length,2);
  assert.equal(reused[1].hub_hint,'cloud');
  assert.equal(reused[1].description,'Original request');
});
