import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {orchestrate} from '../backend/executionOrchestrator.js';

test('planner cloud requirement survives orchestrator projection, real frontend payload and provider outage',async context=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-plan-handoff-'));
  const child=spawn(process.execPath,['--import','./tests/fixtures/provider-mocks.mjs','backend/server.js'],{
    cwd:fileURLToPath(new URL('..',import.meta.url)),env:{...process.env,CHLOQ_PORT:'0',CHLOQ_HOST:'127.0.0.1',
      CHLOQ_KEYSTORE_DIR:directory,CHLOQ_PLANNER_HINT_FIXTURE:'1',GEMINI_API_KEY:'synthetic-only',GOOGLE_API_KEY:'',NVIDIA_API_KEY:''},
    stdio:['ignore','pipe','pipe']});
  let logs='';const collect=chunk=>{logs=(logs+chunk).slice(-65536);};child.stderr.on('data',collect);
  try{
    const base=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('plan fixture startup timeout')),10000);
      child.stdout.on('data',chunk=>{collect(chunk);const match=logs.match(/localhost:(\d+)/);
        if(match){clearTimeout(timer);resolve(`http://127.0.0.1:${match[1]}`);}});
      child.once('exit',()=>{clearTimeout(timer);reject(Error('plan fixture exited'));});
    });
    const response=await fetch(`${base}/api/orchestrate`,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({prompt:'PROVIDER_OUTAGE public planning hint fixture',mockMode:false}),signal:AbortSignal.timeout(10000)});
    assert.equal(response.status,200);const plan=await response.json();
    assert.equal(plan.metadata.semantic_verdict,'unverified');
    assert.equal(plan.decomposition.tasks.length,1);assert.equal(plan.decomposition.tasks[0].hub,'cloud');
    const audit=()=>fs.readFileSync(path.join(directory,'request-audit.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
    const localCalls=()=>audit().filter(row=>/^http:\/\/(127\.0\.0\.1|localhost):8080\//.test(row.url)).length;
    const before=localCalls(),plannerCalls=audit().filter(row=>row.url.endsWith('/v1/chat/completions')).length;
    assert.equal(plannerCalls,2);let payload,result,states;
    const element=()=>({value:'',style:{},classList:{add(){},remove(){}},querySelector:()=>element(),appendChild(){},addEventListener(){}});
    const browser=vm.createContext({document:{getElementById:()=>element(),createElement:element,querySelector:()=>element()},
      window:{addEventListener(){}},console,setTimeout:callback=>{queueMicrotask(callback);return 0;},clearTimeout(){},
      fetch:async(url,request)=>{payload=JSON.parse(request.body);const r=await fetch(base+url,request);result=await r.clone().json();return r;}});
    vm.runInContext(fs.readFileSync(new URL('../frontend/app.js',import.meta.url),'utf8'),browser);
    browser.plan=plan;browser.captureStates=value=>{states=value;return '';};
    vm.runInContext('writeStreamLog=()=>{};compileResponseHTML=(_,outputs,models,statuses)=>captureStates(statuses);appendMessage=()=>{};',browser);
    await vm.runInContext('runExecutionSimulation(plan)',browser);
    const additionalLocalCalls=localCalls()-before;
    context.diagnostic(JSON.stringify({scope:'synthetic planner/validator and providers; real HTTP + frontend control flow',
      plannerCalls,planHint:plan.decomposition.tasks[0].hub_hint??null,payloadHint:payload.hub_hint??null,
      execution:result.execution_status,executor:result.executed_hub,additionalLocalCalls}));
    assert.equal(additionalLocalCalls,0,'the cloud-only planned task must not become local after projection');
    assert.equal(plan.decomposition.tasks[0].hub_hint,'cloud');assert.equal(payload.hub_hint,'cloud');
    assert.equal(result.execution_status,'unavailable');assert.equal(result.executed_hub,null);assert.equal(states[1],'failed');
    const inventory=await (await fetch(`${base}/api/models`)).json();assert.equal(inventory.capacity.reservedRamMb,0);
  }finally{
    if(child.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('owned planner fixture cleanup timeout')),10000);
      child.once('exit',()=>{clearTimeout(timer);resolve();});});}
    fs.rmSync(directory,{recursive:true,force:true});
  }
});

test('simulation metadata keeps missing web and hub requirements explicit',async()=>{
  const plan=await orchestrate('PUBLIC simulation metadata fixture',{simulatedComplexity:20,
    metrics:{cpu_temp_celsius:45,ram_total_mb:16000,ram_available_mb:12000,cpu_usage_percent:0}});
  assert.equal(plan.decomposition.tasks[0].needs_web,null);
  assert.equal(plan.decomposition.tasks[0].hub_hint,null);
});
