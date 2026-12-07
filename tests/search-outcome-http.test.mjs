import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {spawn} from 'node:child_process';import {fileURLToPath} from 'node:url';
test('actual HTTP exposes only admitted fixed outcomes and preserves no-evidence refusal, privacy and bounds',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-search-outcome-'));
 const child=spawn(process.execPath,['--import','./tests/fixtures/search-outcome-mocks.mjs','backend/server.js'],{cwd:fileURLToPath(new URL('..',import.meta.url)),
  env:{...process.env,CHLOQ_HOST:'127.0.0.1',CHLOQ_PORT:'0',CHLOQ_KEYSTORE_DIR:dir,CHLOQ_HYBRID_FIXTURE:'1',GEMINI_API_KEY:'synthetic-public-only',GOOGLE_API_KEY:'',NVIDIA_API_KEY:''},stdio:['ignore','pipe','pipe']});
 let logs='';const collect=c=>logs=(logs+c).slice(-65536);child.stderr.on('data',collect);
 const events=()=>{const p=path.join(dir,'request-audit.jsonl');return fs.existsSync(p)?fs.readFileSync(p,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse):[];};
 const forbidden=rows=>rows.filter(x=>x.url==='CREDENTIAL_RESOLUTION_ATTEMPT'||x.url==='FINAL_WORKER_GENERATE'||x.url==='FORBIDDEN_NATIVE_HTTPS'||x.url.includes('generativelanguage.googleapis.com'));
 try {
  const base=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('outcome fixture startup timeout')),10000);child.stdout.on('data',c=>{collect(c);const m=logs.match(/localhost:(\d+)/);if(m){clearTimeout(timer);resolve('http://127.0.0.1:'+m[1]);}});child.once('exit',()=>{clearTimeout(timer);reject(Error('outcome fixture early exit'));});});
  const post=async(hub,description,extra={})=>{const response=await fetch(base+'/api/execute-task',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({taskId:7,hub,description,needs_web:true,reasoning_type:'research_lookup',complexity:20,selected_model:hub==='local'?'smollm3-3b':undefined,...extra}),signal:AbortSignal.timeout(10000)});return{status:response.status,data:await response.json()};};
  await t.test('positive evidence proves provider and credential audit controls',async()=>{
   const start=events().length,{status,data}=await post('cloud','PUBLIC positive evidence');assert.equal(status,200);assert.deepEqual(data.web_search,{status:'available'});assert.equal(data.source_inspection.status,'available');
   const rows=events().slice(start);assert.ok(rows.some(x=>x.url==='CREDENTIAL_RESOLUTION_ATTEMPT'));assert.ok(rows.some(x=>x.url.includes('generativelanguage.googleapis.com')));
  });
  for(const [marker,wanted]of [['FAIL','acquisition_unavailable'],['EMPTY','no_supported_evidence'],['MIXED','no_supported_evidence'],['CHALLENGE','no_supported_evidence'],['BAD_SOURCE','no_supported_evidence']])await t.test('cloud '+marker+' gives a fixed500 without credentials or providers',async()=>{
   const start=events().length,{status,data}=await post('cloud','PUBLIC_OUTCOME_'+marker);assert.equal(status,500);assert.equal(data.taskId,7);assert.deepEqual(data.web_search,{status:wanted});
   assert.match(data.error,/No usable search evidence/);assert.ok(!Object.hasOwn(data,'source_inspection'));assert.equal(forbidden(events().slice(start)).length,0);assert.doesNotMatch(JSON.stringify(data),/PUBLIC_OUTCOME_|PUBLIC_RAW_FAILURE/);
  });
  await t.test('local missing evidence refuses before model or credential work',async()=>{
   const start=events().length;const {status,data}=await post('local','PUBLIC_OUTCOME_EMPTY');assert.equal(status,500);assert.equal(forbidden(events().slice(start)).length,0);assert.deepEqual(data.web_search,{status:'no_supported_evidence'});assert.ok(!Object.hasOwn(data,'source_inspection'));
  });
  await t.test('whole evidence overflow retains413 without outcome or credential/provider work',async()=>{
   const start=events().length,{status,data}=await post('cloud','PUBLIC_LARGE_UNICODE');assert.equal(status,413);assert.ok(!Object.hasOwn(data,'web_search'));assert.equal(forbidden(events().slice(start)).length,0);
  });
  await t.test('unrelated pre-search error and private work have no outcome',async()=>{
   const invalid=await post('cloud','PUBLIC unrelated',{selected_model:'PUBLIC_UNKNOWN'});assert.equal(invalid.status,400);assert.ok(!Object.hasOwn(invalid.data,'web_search'));
   const start=events().length,privateResult=await post('cloud','#private PUBLIC_OUTCOME_FAIL',{privateMode:true});assert.equal(privateResult.status,200);assert.ok(!Object.hasOwn(privateResult.data,'web_search'));assert.equal(events().slice(start).length,0);
  });
  await t.test('local failure retains acquisition outcome and refuses evidence-free cloud fallback',async()=>{
   const start=events().length,{status,data}=await post('local','PUBLIC_LOCAL_UNAVAILABLE PUBLIC_OUTCOME_FAIL');assert.equal(status,500);assert.deepEqual(data.web_search,{status:'acquisition_unavailable'});assert.match(data.error,/No usable search evidence/);assert.equal(forbidden(events().slice(start)).length,0);
   assert.ok(!events().slice(start).some(x=>x.url.includes('generativelanguage.googleapis.com')||x.url==='FORBIDDEN_NATIVE_HTTPS'));
  });
  assert.doesNotMatch(logs,/PUBLIC_RAW_FAILURE_MUST_NOT_ESCAPE/);
 }finally{if(child.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('outcome fixture cleanup timeout')),10000);child.once('exit',()=>{clearTimeout(timer);resolve();});});}fs.rmSync(dir,{recursive:true,force:true});}
});
