import assert from 'node:assert/strict';
import { test } from 'node:test';
import { orchestrate, isExperimentalIntactDefinition } from '../../backend/executionOrchestrator.js';

const offline = { web:false, cloud:false };
const blockedMetrics = {ram_free_mb:7000, ram_total_mb:8000, cpu_usage_percent:5, cpu_temp_celsius:null};
const marker='experimental_intact_definition';

test('only a narrow, explicit definition request is eligible', () => {
  for(const request of ['Define inertia.', 'Define black hole', 'Define alpha-helix.'])
    assert.equal(isExperimentalIntactDefinition(request),true,request);
  for(const request of ['Define inertia and gravity.', 'Define inertia then compute its force.',
    "Define today's policy.", 'Define inertia? Also explain.', 'Define inertia\nFirst list examples.',
    'Define the latest model.', 'Define collision using my note.', 'Define inertia versus momentum.',
    'Define inertia?',' Define inertia.','Define inertia, friction.'])
    assert.equal(isExperimentalIntactDefinition(request),false,request);
});

test('flag, zero prior turns, and both outbound denials are required', async () => {
  const request='Define inertia.';
  process.env.CHLOQ_EXPERIMENT_OFFLINE_INTACT_DEFINITION='1';
  try {
    const opts={metrics:blockedMetrics,outboundPermissions:offline};
    const plan=await orchestrate(request,opts);
    assert.equal(plan.metadata.decomposition_source,marker);
    assert.equal(plan.metadata.validation_scope,marker);
    assert.equal(plan.metadata.semantic_verdict,'unverified');
    assert.equal(plan.decomposition.tasks.length,1);
    assert.equal(plan.decomposition.tasks[0].description,request);
    assert.equal(plan.decomposition.tasks[0].needs_web,false);
    assert.notEqual(plan.decomposition.tasks[0].hub,'local',
      'unavailable thermal data must still refuse local admission');
    for(const variant of [
      {conversationHistory:[{role:'user',content:'Apply the prior constraint.'}]},
      {outboundPermissions:{web:false,cloud:true}},
      {outboundPermissions:{web:true,cloud:false}},
      {mockMode:true},
      {hasImage:true,outboundPermissions:{web:true,cloud:true}},
      {executionMode:'cloud',outboundPermissions:{web:true,cloud:true}},
    ]) assert.notEqual((await orchestrate(request,{...opts,...variant})).metadata.decomposition_source,marker);
    const previous=new AbortController();
    previous.abort(new Error('Stop requested'));
    await assert.rejects(orchestrate(request,{...opts,signal:previous.signal}),/Stop requested/);
    delete process.env.CHLOQ_EXPERIMENT_OFFLINE_INTACT_DEFINITION;
    assert.notEqual((await orchestrate(request,opts)).metadata.decomposition_source,marker);
  } finally {delete process.env.CHLOQ_EXPERIMENT_OFFLINE_INTACT_DEFINITION;}
});

test('an eligible model produces one intact local task without starting it', async () => {
  const {mkdtemp,writeFile,rm} = await import('node:fs/promises');
  const {default:os} = await import('node:os');
  const {default:path} = await import('node:path');
  const {mkdir} = await import('node:fs/promises');
  const dir=await mkdtemp(path.join(os.tmpdir(),'chloq-route-plan-test-'));
  const old=process.env.CHLOQ_MODEL_DIR;
  try {
    await mkdir(path.join(dir,'3b'));
    // Readiness fixture for plan selection only. It is not a model or a valid GGUF.
    await writeFile(path.join(dir,'3b','smollm3-3b-q4_k_m.gguf'),'not a model');
    process.env.CHLOQ_MODEL_DIR=dir;
    process.env.CHLOQ_EXPERIMENT_OFFLINE_INTACT_DEFINITION='1';
    const exact='Define black hole.';
    const plan=await orchestrate(exact, {outboundPermissions:offline,
      metrics:{ram_available_mb:15000,ram_free_mb:15000,ram_total_mb:16000,cpu_usage_percent:5,cpu_temp_celsius:30}});
    const [task]=plan.decomposition.tasks;
    assert.equal(plan.metadata.decomposition_source,marker);
    assert.equal(plan.decomposition.tasks.length,1);
    assert.equal(task.description,exact);
    assert.equal(task.hub,'local');
    assert.equal(task.selected_model,'smollm3-3b');
    assert.equal(task.needs_web,false);
  } finally {
    if(old===undefined)delete process.env.CHLOQ_MODEL_DIR; else process.env.CHLOQ_MODEL_DIR=old;
    delete process.env.CHLOQ_EXPERIMENT_OFFLINE_INTACT_DEFINITION;
    await rm(dir,{recursive:true,force:true});
  }
});
