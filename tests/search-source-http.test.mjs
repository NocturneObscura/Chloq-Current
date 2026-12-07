import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {spawn} from 'node:child_process';import {fileURLToPath} from 'node:url';
test('actual HTTP source metadata preserves acquisition and one timestamp across local/cloud/fallback without another retrieval',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-inspection-http-'));
 const child=spawn(process.execPath,['--import','./tests/fixtures/source-inspection-mocks.mjs','backend/server.js'],{cwd:fileURLToPath(new URL('..',import.meta.url)),
  env:{...process.env,CHLOQ_HOST:'127.0.0.1',CHLOQ_PORT:'0',CHLOQ_KEYSTORE_DIR:dir,CHLOQ_HYBRID_FIXTURE:'1',GEMINI_API_KEY:'public-fake-only',GOOGLE_API_KEY:'',NVIDIA_API_KEY:''},stdio:['ignore','pipe','pipe']});
 let logs='';const collect=c=>logs=(logs+c).slice(-32768);child.stderr.on('data',collect);
 const events=()=>{const p=path.join(dir,'inspection-audit.jsonl');return fs.existsSync(p)?fs.readFileSync(p,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse):[];};
 try {
  const base=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('inspection fixture startup timeout')),10000);child.stdout.on('data',c=>{collect(c);const m=logs.match(/localhost:(\d+)/);if(m){clearTimeout(timer);resolve('http://127.0.0.1:'+m[1]);}});child.once('exit',()=>{clearTimeout(timer);reject(Error('inspection fixture early exit'));});});
  const request=async(hub,description)=>{const r=await fetch(base+'/api/execute-task',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({taskId:7,hub,description,needs_web:true,reasoning_type:'research_lookup',complexity:20,selected_model:hub==='local'?'smollm3-3b':undefined}),signal:AbortSignal.timeout(10000)});return{status:r.status,data:await r.json()};};
  for(const[hub,prompt]of [['cloud','PUBLIC_INSPECT normal'],['local','PUBLIC_INSPECT normal'],['cloud','PUBLIC_INSPECT_API'],['local','PUBLIC_INSPECT_LOCAL_FAIL'],['cloud','PUBLIC_INSPECT_CLOUD_FAIL'],['local','PUBLIC_INSPECT_UNAVAILABLE']])await t.test(hub+' '+prompt,async()=>{
   const start=events().length,{status,data}=await request(hub,prompt);assert.equal(status,200);assert.equal(data.source_inspection?.status,'available');
   const packet=data.source_inspection.packet;assert.equal(packet.taskId,7);assert.equal(packet.acquisition,prompt.includes('_API')?'duckduckgo_api':'duckduckgo_html');
   assert.match(packet.results[0].snippet,prompt.includes('_API')?/PUBLIC_API_SNIPPET/:/PUBLIC_EVIDENCE_SENTINEL/);
   assert.equal(data.execution_status,prompt.includes('UNAVAILABLE')?'unavailable':'completed');
   const current=events().slice(start),search=current.filter(x=>x.event==='SEARCH');assert.equal(search.length,prompt.includes('_API')?2:1);
   const generations=current.filter(x=>x.event==='GENERATION');assert.ok(generations.length>0);
   for(const call of generations)assert.ok(call.content.includes(packet.retrievedAt),'same retrieved timestamp in '+call.kind);
  });
  await t.test('inspection-only overflow does not reject otherwise fitting generation',async()=>{
   const{status,data}=await request('cloud','PUBLIC_INSPECT_LONG');assert.equal(status,200);assert.equal(data.execution_status,'completed');assert.deepEqual(data.source_inspection,{status:'unavailable',reason:'SOURCE_INSPECTION_LIMIT'});
  });
 }finally{if(child.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('inspection fixture cleanup timeout')),10000);child.once('exit',()=>{clearTimeout(timer);resolve();});});}fs.rmSync(dir,{recursive:true,force:true});}
});
