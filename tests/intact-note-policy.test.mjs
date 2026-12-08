import assert from 'node:assert/strict';
import test from 'node:test';
import {orchestrate} from '../backend/executionOrchestrator.js';
import {issueProjectMemoryContext,withProjectMemoryContext} from '../backend/projectMemoryContext.js';
import {installRegularModelStats} from './fixtures/regular-model-stats.mjs';

test('opt-in note planning spends no model call and fails closed on unavailable thermals',async()=>{
  const prior=process.env.CHLOQ_EXPERIMENT_INTACT_LOCAL_NOTE;
  const oldFetch=globalThis.fetch,restore=installRegularModelStats();
  let requests=0;
  process.env.CHLOQ_EXPERIMENT_INTACT_LOCAL_NOTE='1';
  globalThis.fetch=()=>{requests++;throw Error('Fixture cannot call a model or network');};
  const note=issueProjectMemoryContext({snapshotId:'a'.repeat(64),reference:'PUBLIC_NOTE',assertCurrent:()=>true});
  const metrics={cpu_usage_percent:0,cpu_temp_celsius:45,ram_available_mb:12000,ram_free_mb:12000,ram_total_mb:16000};
  const prompt='  Which crates qualify?  ';
  const options={explicitLocalOnly:true,outboundPermissions:{web:false,cloud:false},metrics,mockMode:false,
    conversationHistory:[{role:'user',content:'Use strict weight bounds.'}]};
  const plan=(text,opts)=>withProjectMemoryContext(note,()=>orchestrate(text,opts));
  try {
    const value=await plan(prompt,options);
    assert.equal(value.metadata.decomposition_source,'intact_local_note_trial');
    assert.equal(value.metadata.validation_passed,false);
    assert.equal(value.metadata.semantic_verdict,'unverified');
    assert.deepEqual(value.decomposition.tasks.map(t=>[t.description,t.original_complexity,t.hub,t.selected_model]),[[prompt,null,'local','smollm3-3b']]);
    await assert.rejects(plan(prompt,{...options,metrics:{...metrics,cpu_temp_celsius:null}}),
      {code:'MEMORY_LOCAL_EXECUTION_UNAVAILABLE'});
    await assert.rejects(plan('Search the web for crates.',options),{code:'MEMORY_CONTEXT_UNSUPPORTED'});
    assert.equal(requests,0);
  }finally{
    if(prior===undefined)delete process.env.CHLOQ_EXPERIMENT_INTACT_LOCAL_NOTE;
    else process.env.CHLOQ_EXPERIMENT_INTACT_LOCAL_NOTE=prior;
    globalThis.fetch=oldFetch;restore();
  }
});
