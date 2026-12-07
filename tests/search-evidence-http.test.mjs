import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {spawn} from 'node:child_process';import {fileURLToPath} from 'node:url';
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
test('whole search admission rejects overflow before any worker or credentials, with privacy and abort intact',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-evidence-http-'));
 const child=spawn(process.execPath,['--import','./tests/fixtures/large-search-evidence-mocks.mjs','backend/server.js'],{
  cwd:fileURLToPath(new URL('..',import.meta.url)),env:{...process.env,CHLOQ_HOST:'127.0.0.1',CHLOQ_PORT:'0',CHLOQ_KEYSTORE_DIR:dir,
   CHLOQ_HYBRID_FIXTURE:'1',GEMINI_API_KEY:'public-fake-only',GOOGLE_API_KEY:'',NVIDIA_API_KEY:''},stdio:['ignore','pipe','pipe']});
 let logs='';const collect=c=>{logs=(logs+c).slice(-65536);};child.stderr.on('data',collect);
 const events=()=>{const p=path.join(dir,'request-audit.jsonl');return fs.existsSync(p)?fs.readFileSync(p,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse):[];};
 const forbidden=rows=>rows.filter(e=>e.url==='CREDENTIAL_RESOLUTION_ATTEMPT'||e.url==='FINAL_WORKER_GENERATE'||e.url==='FORBIDDEN_NATIVE_HTTPS'||e.url.includes('generativelanguage.googleapis.com'));
 try {
  const base=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('evidence fixture startup timeout')),10000);
   child.stdout.on('data',c=>{collect(c);const m=logs.match(/localhost:(\d+)/);if(m){clearTimeout(timer);resolve('http://127.0.0.1:'+m[1]);}});
   child.once('exit',()=>{clearTimeout(timer);reject(Error('evidence fixture early exit'));});});
  const payload=(hub,description)=>({taskId:1,hub,description,needs_web:true,reasoning_type:'research_lookup',complexity:20,
   selected_model:hub==='local'?'smollm3-3b':undefined});
  const post=(body,signal=AbortSignal.timeout(10000))=>fetch(base+'/api/execute-task',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal});
  await t.test('normal evidence has positive provider and credential audit controls',async()=>{
   const start=events().length,r=await post(payload('cloud','PUBLIC normal research'));const data=await r.json();
   assert.equal(r.status,200);assert.equal(data.execution_status,'completed');
   assert.equal(data.source_inspection?.status,'available');assert.equal(data.source_inspection.packet.taskId,1);
   assert.equal(data.source_inspection.packet.acquisition,'duckduckgo_html');
   assert.equal(data.source_inspection.packet.results[0].snippet,'PUBLIC_EVIDENCE_SENTINEL observed value is seven.');
   const rows=events().slice(start);assert.ok(rows.some(e=>e.url==='CREDENTIAL_RESOLUTION_ATTEMPT'));
   assert.ok(rows.some(e=>e.url.includes('generativelanguage.googleapis.com')));
  });
  for(const hub of ['local','cloud'])for(const suffix of ['ASCII','UNICODE'])await t.test(hub+' rejects complete oversized '+suffix+' evidence',async()=>{
   const start=events().length,r=await post(payload(hub,'PUBLIC_LARGE_'+suffix));assert.equal(r.status,413);
   const data=await r.json();assert.match(data.error,/evidence exceeds/);assert.equal(forbidden(events().slice(start)).length,0);
  });
  await t.test('private mode does not search or inspect credentials even with oversized query marker',async()=>{
   const start=events().length,r=await post({...payload('cloud','#private PUBLIC_LARGE_PRIVATE'),privateMode:true});
   const data=await r.json();assert.equal(r.status,200);assert.equal(data.execution_status,'unavailable');assert.ok(!Object.hasOwn(data,'source_inspection'));
   assert.equal(events().slice(start).length,0);
  });
  await t.test('abort during search body prevents API fallback, workers and credentials',async()=>{
   const start=events().length,controller=new AbortController(),pending=post(payload('cloud','PUBLIC_LARGE_STALL'),controller.signal);pending.catch(()=>{});
   const until=Date.now()+5000;
   while(!events().slice(start).some(e=>e.url==='SEARCH_LARGE_FIXTURE')&&Date.now()<until)await delay(10);
   assert.ok(events().slice(start).some(e=>e.url==='SEARCH_LARGE_FIXTURE'));controller.abort();await assert.rejects(pending);
   while(!events().slice(start).some(e=>e.url==='SEARCH_BODY_ABORTED')&&Date.now()<until)await delay(10);
   const rows=events().slice(start);assert.ok(rows.some(e=>e.url==='SEARCH_BODY_ABORTED'));assert.equal(forbidden(rows).length,0);
   assert.ok(!rows.some(e=>e.url.includes('api.duckduckgo.com')));
  });
 } finally {if(child.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('evidence fixture cleanup timeout')),10000);child.once('exit',()=>{clearTimeout(timer);resolve();});});}fs.rmSync(dir,{recursive:true,force:true});}
});
