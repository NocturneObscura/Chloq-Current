import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {spawn} from 'node:child_process';import {fileURLToPath} from 'node:url';
async function fixture(run,{key=true,budget=180000}={}){
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-direct-cloud-')),keys=path.join(temp,'keys'),notes=path.join(temp,'notes');fs.mkdirSync(keys);
 const child=spawn(process.execPath,['--import','./tests/fixtures/outbound-policy-mocks.mjs','backend/server.js'],{cwd:fileURLToPath(new URL('..',import.meta.url)),env:{...process.env,CHLOQ_HOST:'127.0.0.1',CHLOQ_PORT:'0',CHLOQ_KEYSTORE_DIR:keys,CHLOQ_PROJECT_MEMORY_DIR:notes,CHLOQ_ARCHITECTURE_V2:'1',CHLOQ_REQUEST_BUDGET_MS:String(budget),GEMINI_API_KEY:'',GOOGLE_API_KEY:'',NVIDIA_API_KEY:''},stdio:['ignore','pipe','pipe']});
 let logs='';const collect=c=>logs=(logs+c).slice(-32768);child.stderr.on('data',collect);
 try{
  const base=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('direct cloud startup timeout')),10000);child.stdout.on('data',c=>{collect(c);const m=logs.match(/localhost:(\d+)/);if(m){clearTimeout(timer);resolve('http://127.0.0.1:'+m[1]);}});child.once('exit',()=>{clearTimeout(timer);reject(Error('direct cloud early exit'));});});
  const post=async(route,body)=>{const response=await fetch(base+'/api/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});return{status:response.status,data:await response.json()};};
  if(key)assert.equal((await post('keys/add',{provider:'gemini',key:'fixture-direct-cloud-key'})).status,200);
  const rows=name=>{const p=path.join(keys,name);return fs.existsSync(p)?fs.readFileSync(p,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse):[];};
  const events=()=>rows('direct-cloud-events.jsonl'),audit=()=>rows('request-audit.jsonl');
  await run({post,events,audit});
 }finally{if(child.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('direct cloud cleanup timeout')),10000);child.once('exit',()=>{clearTimeout(timer);resolve();});});}fs.rmSync(temp,{recursive:true,force:true});}
}


test('hardware rejection remains cloud in Hybrid and refuses before dispatch under Local Only',()=>fixture(async({post,events,audit})=>{
 const metrics={cpu_usage_percent:99.9,cpu_temp_celsius:45,ram_available_mb:12000,ram_free_mb:12000,ram_total_mb:16000};
 const body={prompt:'PUBLIC hardware routing fixture',mockMode:true,simulatedComplexity:30,metrics};
 const before=events().length,prior=audit().length;
 const hybrid=await post('orchestrate',body);assert.equal(hybrid.status,200);assert.ok(hybrid.data.ratio.after_headroom<0.10);assert.equal(hybrid.data.decomposition.tasks[0].hub,'cloud');assert.equal(hybrid.data.decomposition.tasks[0].selected_model,null);
 assert.equal(hybrid.data.metadata.simulation_only,true);
 assert.equal(Object.hasOwn(hybrid.data.metadata,'interaction'),false);
 const denied=await post('orchestrate',{...body,outboundPermissions:{web:false,cloud:false}});assert.equal(denied.status,403);assert.equal(denied.data.error,'OUTBOUND_CLOUD_DENIED');
 for(const extra of [{mockMode:false},{privateMode:true}]){
  const next=await post('orchestrate',{...body,...extra});assert.equal(next.status,200);
  assert.equal(next.data.metadata.simulation_only,true);
  assert.equal(Object.hasOwn(next.data.metadata,'interaction'),false);
  if(extra.privateMode)assert.equal(next.data.metadata.privacy_token,null);
 }
 for(const simulatedComplexity of [null,'30',-1,101,30.5]){
  const bad=await post('orchestrate',{...body,simulatedComplexity});
  assert.equal(bad.status,400);assert.equal(bad.data.error,'SIMULATED_COMPLEXITY_INVALID');
 }
 assert.equal(events().length,before);assert.equal(audit().length,prior);
}));

test('live HTTP planning uses trusted hardware readings despite caller metrics',()=>fixture(async({post,events})=>{
 const r=await post('orchestrate',{prompt:'PUBLIC live telemetry check',mockMode:false,outboundPermissions:{web:false,cloud:false},
  metrics:{cpu_usage_percent:100,cpu_temp_celsius:95,ram_available_mb:100,ram_free_mb:100,ram_total_mb:8192}});
 assert.equal(r.status,200,JSON.stringify(r.data));
 assert.equal(r.data.hardware_state.cpu_temp_celsius,45);
 assert.ok(r.data.metadata.interaction);
 assert.equal(r.data.decomposition.tasks[0].hub,'local');
 assert.deepEqual(events().map(e=>e.stage),['planner','validator']);
}));
