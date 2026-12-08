import assert from 'node:assert/strict';
import test from 'node:test';
import {orchestrate} from '../backend/executionOrchestrator.js';
import {installRegularModelStats} from './fixtures/regular-model-stats.mjs';

const original='Explain why a shadow has a softer boundary under diffuse light.';
const metrics={cpu_usage_percent:0,cpu_temp_celsius:45,ram_available_mb:12000,ram_free_mb:12000,ram_total_mb:16000};
const offline={web:false,cloud:false};
test('explicit Local Only A/B arm delivers the unchanged first turn without a planner',async()=>{
  const previous=process.env.CHLOQ_EXPERIMENT_DIRECT_LOCAL_FIRST_TURN;
  const nativeFetch=globalThis.fetch;
  const restore=installRegularModelStats();
  let transportCalls=0;
  globalThis.fetch=()=>{transportCalls++;throw Error('No real transport in this policy fixture');};
  const base={outboundPermissions:offline,explicitLocalOnly:true,metrics,mockMode:false};
  try {
    process.env.CHLOQ_EXPERIMENT_DIRECT_LOCAL_FIRST_TURN='1';
    const plan=await orchestrate(original,base);
    assert.equal(plan.metadata.planning_experiment,'direct_local_first_turn');
    assert.equal(plan.metadata.semantic_verdict,'unverified');
    assert.equal(plan.metadata.validation_scope,'intact_offline_policy');
    assert.equal(plan.decomposition.tasks.length,1);
    assert.equal(plan.decomposition.tasks[0].description,original);
    assert.equal(plan.decomposition.tasks[0].original_complexity,null);
    assert.equal(plan.decomposition.tasks[0].reasoning_type,'unknown');
    assert.equal(plan.decomposition.tasks[0].hub,'local');
    assert.equal(plan.decomposition.tasks[0].selected_model,'smollm3-3b');
    assert.equal(transportCalls,0);
    const unavailable=await orchestrate(original,{...base,metrics:{...metrics,cpu_temp_celsius:null}});
    assert.equal(unavailable.decomposition.tasks[0].hub,'cloud');
    assert.equal(unavailable.decomposition.tasks[0].selected_model,null);

    for(const change of [
      {explicitLocalOnly:false}, {outboundPermissions:{web:false,cloud:true}},
      {conversationHistory:[{role:'user',content:'Earlier public turn'}]},
      {mockMode:true}, {simulatedComplexity:25}, {hasImage:true}
    ]) {
      const normal=await orchestrate(original,{...base,...change});
      assert.equal(normal.metadata.planning_experiment,undefined);
    }
    const greeting=await orchestrate('Hello',base);
    assert.equal(greeting.metadata.decomposition_source,'deterministic_greeting');
    assert.equal(greeting.metadata.planning_experiment,undefined);
    await assert.rejects(orchestrate('Search the web for photons.',base),/OUTBOUND_WEB_DENIED/);
    delete process.env.CHLOQ_EXPERIMENT_DIRECT_LOCAL_FIRST_TURN;
    const control=await orchestrate(original,base);
    assert.equal(control.metadata.planning_experiment,undefined);
  } finally {
    if(previous===undefined)delete process.env.CHLOQ_EXPERIMENT_DIRECT_LOCAL_FIRST_TURN;
    else process.env.CHLOQ_EXPERIMENT_DIRECT_LOCAL_FIRST_TURN=previous;
    globalThis.fetch=nativeFetch;
    restore();
  }
});

test('HTTP A/B marker requires explicit no-web and no-cloud fields, not prompt wording', {skip:process.platform!=='linux',timeout:15000}, async()=>{
  const {spawn}=await import('node:child_process');
  const {once}=await import('node:events');
  const {mkdtemp,rm}=await import('node:fs/promises');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const home=await mkdtemp(join(tmpdir(),'chloq-cold-intact-http-'));
  // Synthetic hardware/asset observations to exercise route selection only.
  // No worker endpoint, model launch, cloud transport or production waiver.
  const driver=`
    const {installHardwareFixture}=await import(${JSON.stringify(new URL('./fixtures/hardware-fixture.mjs',import.meta.url).href)});
    const {installRegularModelStats}=await import(${JSON.stringify(new URL('./fixtures/regular-model-stats.mjs',import.meta.url).href)});
    installHardwareFixture(); installRegularModelStats();
    globalThis.fetch=()=>{throw Error('No outbound transport permitted in this fixture');};
    await import(${JSON.stringify(new URL('../backend/server.js',import.meta.url).href)});
  `;
  const child=spawn(process.execPath,['--input-type=module','-e',driver],{
    env:{...process.env,HOME:home,USERPROFILE:home,CHLOQ_HOST:'127.0.0.1',CHLOQ_PORT:'0',
      CHLOQ_KEYSTORE_DIR:join(home,'keys'),CHLOQ_PROJECT_MEMORY_DIR:join(home,'notes'),
      CHLOQ_EXPERIMENT_DIRECT_LOCAL_FIRST_TURN:'1'},
    stdio:['ignore','pipe','ignore']
  });
  const closed=once(child,'close');
  try {
    const port=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('Fixture startup timeout')),5000);
      child.once('close',()=>{clearTimeout(timer);reject(Error('Fixture exited before startup'));});
      let output='';
      child.stdout.setEncoding('utf8').on('data',value=>{
        output=(output+value).slice(-2000);
        const mode=/running at http:\/\/localhost:(\d+)/.exec(output);
        if(mode){clearTimeout(timer);resolve(mode[1]);}
      });
    });
    const request=async(route,payload)=>{
      const res=await fetch('http://127.0.0.1:'+port+route,{method:'POST',redirect:'error',
        headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(4000)});
      assert.equal(res.status,200,route);
      return res.json();
    };
    for(const [payload,marker] of [
      [{prompt:original,outboundPermissions:offline},'direct_local_first_turn'],
      [{prompt:'Offline only: '+original},undefined]
    ]) {
      const plan=await request('/api/orchestrate',payload);
      assert.equal(plan.metadata.planning_experiment,marker);
      assert.equal(plan.decomposition.tasks[0].description,payload.prompt);
      assert.equal(plan.decomposition.tasks[0].hub,'local');
      assert.equal((await request('/api/cancel-interaction',{interaction:plan.metadata.interaction})).cancelled,true);
    }
  }finally{
    if(child.exitCode===null&&child.signalCode===null)child.kill();
    await closed; await rm(home,{recursive:true,force:true});
  }
});
