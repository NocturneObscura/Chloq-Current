import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('..',import.meta.url));
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
test('local-to-Gemini fallback uses the full configured pool under the original request',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-key-rotation-'));
 const child=spawn(process.execPath,['--import','./tests/fixtures/gemini-rotation-mocks.mjs','backend/server.js'],{
  cwd:root,env:{...process.env,CHLOQ_PORT:'0',CHLOQ_HOST:'127.0.0.1',CHLOQ_KEYSTORE_DIR:dir,
   CHLOQ_HYBRID_FIXTURE:'1',GEMINI_API_KEY:'fixture-key-first',GOOGLE_API_KEY:'fixture-key-env',NVIDIA_API_KEY:'fixture-nvidia'},
  stdio:['ignore','pipe','pipe']});
 let logs='';const collect=c=>{logs=(logs+c).slice(-131072);};child.stderr.on('data',collect);
 const events=()=>{const p=path.join(dir,'rotation-audit.jsonl');return fs.existsSync(p)?fs.readFileSync(p,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse):[];};
 try {
  const base=await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('rotation fixture startup timeout')),10000);
   child.stdout.on('data',c=>{collect(c);const m=logs.match(/localhost:(\d+)/);if(m){clearTimeout(timer);resolve('http://127.0.0.1:'+m[1]);}});
   child.once('exit',()=>{clearTimeout(timer);reject(Error('rotation fixture early exit'));});
  });
  const post=(route,body,signal=AbortSignal.timeout(10000))=>fetch(base+'/api/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal});
  for(const key of ['fixture-key-first','fixture-key-second'])assert.equal((await post('keys/add',{provider:'gemini',key})).status,200);
  const task=(marker,hub='local')=>({taskId:1,hub,description:'LOCAL_OUTAGE PUBLIC_ROTATION '+marker,
   reasoning_type:'simple_qa',complexity:20,needs_web:false,selected_model:hub==='local'?'smollm3-3b':undefined,
   apiKey:'fixture-key-first',partialInput:'PUBLIC_DEPENDENCY_SENTINEL',conversationHistory:[{role:'user',content:'PUBLIC_HISTORY_SENTINEL'}]});
  const check=async(marker,hub='local',extra={})=>{
   const start=events().length,response=await post('execute-task',{...task(marker,hub),...extra}),data=await response.json();
   return {response,data,rows:events().slice(start)};
  };
  await t.test('primary-cloud positive control and ordered deduplication',async()=>{
   const r=await check('ORDINARY','cloud');assert.equal(r.data.execution_status,'completed');
   assert.deepEqual(r.rows.filter(e=>e.type==='GEMINI_ATTEMPT').map(e=>e.tag),['first','second']);
   assert.ok(!r.rows.some(e=>e.type==='NVIDIA_ATTEMPT'));
  });
  for(const marker of ['ORDINARY','EMPTY_ROTATION','CAPPED_ROTATION','WEB_ROTATION'])await t.test('failed local worker can use a later healthy key: '+marker,async()=>{
   const r=await check(marker,'local',{needs_web:marker==='WEB_ROTATION'});assert.equal(r.response.status,200);assert.equal(r.data.execution_status,'completed');
   assert.equal(r.data.executed_hub,'cloud');assert.equal(r.data.output,'PUBLIC_CLOUD_second');
   assert.match(r.data.model_used,/smollm3-3b.*fixture-gemini/);
   const attempts=r.rows.filter(e=>e.type==='GEMINI_ATTEMPT');assert.deepEqual(attempts.map(e=>e.tag),['first','second']);
   assert.deepEqual(attempts[0].contents,attempts[1].contents);
   for(const a of attempts){const text=JSON.stringify(a.contents);assert.match(text,/PUBLIC_HISTORY_SENTINEL/);assert.match(text,/PUBLIC_DEPENDENCY_SENTINEL/);}
   if(marker==='WEB_ROTATION')for(const a of attempts){assert.equal(r.data.web_augmented,true);assert.match(JSON.stringify(a.contents),/PUBLIC_EVIDENCE_SENTINEL/);assert.match(JSON.stringify(a.contents),/https:\/\/example\.com\/public-fixture/);}
   assert.ok(!r.rows.some(e=>e.type==='NVIDIA_ATTEMPT'));
  });
  await t.test('a distinct request key precedes the stored pool',async()=>{
   const r=await check('CLIENT_ORDER','local',{apiKey:'fixture-key-client'});
   assert.equal(r.data.execution_status,'completed');assert.equal(r.data.output,'PUBLIC_CLOUD_second');
   assert.deepEqual(r.rows.filter(e=>e.type==='GEMINI_ATTEMPT').map(e=>e.tag),['client','first','second']);
  });
  for(const marker of ['ALL_KEYS_FAIL','ALL_EMPTY_ROTATION','ALL_KEYS_FAIL_WEB'])await t.test('NVIDIA follows all unsuccessful Gemini keys: '+marker,async()=>{
   const r=await check(marker,'local',{needs_web:marker==='ALL_KEYS_FAIL_WEB'});assert.equal(r.response.status,200);assert.equal(r.data.execution_status,'unavailable');
   assert.equal(r.data.executed_hub,null);assert.equal(r.data.model_used,'none');
   const attempts=r.rows.filter(e=>['GEMINI_ATTEMPT','NVIDIA_ATTEMPT'].includes(e.type));
   assert.deepEqual(attempts.map(e=>e.tag??'nvidia'),['first','second','env','nvidia']);
  });
  await t.test('expiry after first provider prevents later keys and NVIDIA',async()=>{
   const r=await check('EXPIRE_ROTATION');assert.equal(r.response.status,504);
   assert.deepEqual(r.rows.filter(e=>['GEMINI_ATTEMPT','NVIDIA_ATTEMPT'].includes(e.type)).map(e=>e.tag??'nvidia'),['first']);
  });
  await t.test('caller abort during first provider prevents later keys and NVIDIA',async()=>{
   const start=events().length,controller=new AbortController();
   const pending=post('execute-task',task('CANCEL_ROTATION'),controller.signal);pending.catch(()=>{});
   const until=Date.now()+5000;
   while(!events().slice(start).some(e=>e.type==='GEMINI_ATTEMPT')&&Date.now()<until)await sleep(10);
   assert.ok(events().slice(start).some(e=>e.type==='GEMINI_ATTEMPT'));
   controller.abort();await assert.rejects(pending);
   while(!events().slice(start).some(e=>e.type==='PROVIDER_ABORTED')&&Date.now()<until)await sleep(10);
   assert.ok(events().slice(start).some(e=>e.type==='PROVIDER_ABORTED'));
   assert.deepEqual(events().slice(start).filter(e=>['GEMINI_ATTEMPT','NVIDIA_ATTEMPT'].includes(e.type)).map(e=>e.tag??'nvidia'),['first']);
  });
  await t.test('unreadable credentials remain503 and private local failure never resolves them',async()=>{
   const file=path.join(dir,'keys.enc'),original=fs.readFileSync(file);
   try {
    fs.writeFileSync(file,'PUBLIC_CORRUPT_ROTATION_STORE');
    const normal=await check('ORDINARY');assert.equal(normal.response.status,503);
    assert.match(normal.data.error,/Credential store is unreadable/);
    assert.ok(normal.rows.some(e=>e.type==='CREDENTIAL'),'audit must actually observe ordinary credential resolution');
    assert.ok(!normal.rows.some(e=>['GEMINI_ATTEMPT','NVIDIA_ATTEMPT'].includes(e.type)));
    const start=events().length,response=await post('execute-task',{...task('PRIVATE'),privateMode:true,description:'#private LOCAL_OUTAGE PUBLIC_PRIVATE_ROTATION'});
    const data=await response.json();assert.equal(response.status,200);assert.equal(data.execution_status,'unavailable');
    assert.equal(data.executed_hub,null);assert.equal(data.model_used,'none');
    assert.ok(!events().slice(start).some(e=>['CREDENTIAL','GEMINI_ATTEMPT','NVIDIA_ATTEMPT'].includes(e.type)));
    assert.equal(fs.readFileSync(file,'utf8'),'PUBLIC_CORRUPT_ROTATION_STORE');
   } finally {fs.writeFileSync(file,original);}
  });
  for(const secret of ['fixture-key-first','fixture-key-second','fixture-key-env','fixture-key-client','fixture-nvidia','PUBLIC_PRIVATE_ROTATION','Synthetic rate limit; should not be logged'])assert.ok(!logs.includes(secret),'credentials/raw provider error excluded from server logs');
 } finally {
  if(child.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('rotation fixture cleanup timeout')),10000);child.once('exit',()=>{clearTimeout(timer);resolve();});});}
  fs.rmSync(dir,{recursive:true,force:true});
 }
});
