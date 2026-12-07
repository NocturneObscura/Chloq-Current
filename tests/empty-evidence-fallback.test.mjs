import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {spawn} from 'node:child_process';import {fileURLToPath} from 'node:url';
test('empty search cannot disappear when local execution falls back to cloud',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-empty-evidence-'));
 const child=spawn(process.execPath,['--import','./tests/fixtures/empty-search-mocks.mjs','backend/server.js'],{
 cwd:fileURLToPath(new URL('..',import.meta.url)),env:{...process.env,CHLOQ_PORT:'0',CHLOQ_HOST:'127.0.0.1',CHLOQ_KEYSTORE_DIR:dir,
 CHLOQ_ARCHITECTURE_V2:'0',GEMINI_API_KEY:'synthetic-only',GOOGLE_API_KEY:'',NVIDIA_API_KEY:'synthetic-only'},stdio:['ignore','pipe','pipe']});
 let logs='';child.stderr.on('data',c=>logs=(logs+c).slice(-65536));
 try{
  const base=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('startup timeout')),10000);
   child.stdout.on('data',c=>{logs=(logs+c).slice(-65536);const m=logs.match(/localhost:(\d+)/);if(m){clearTimeout(timer);resolve('http://127.0.0.1:'+m[1]);}});child.once('exit',()=>{clearTimeout(timer);reject(Error('early exit'));});});
  const inputs=()=>fs.existsSync(dir+'/worker-inputs.jsonl')?fs.readFileSync(dir+'/worker-inputs.jsonl','utf8').trim().split('\n').map(JSON.parse):[];
  const post=async(hub,description)=>{const r=await fetch(base+'/api/execute-task',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({taskId:1,hub,description,needs_web:true,
   reasoning_type:'research_lookup',complexity:20,selected_model:hub==='local'?'smollm3-3b':undefined,
   partialInput:'PUBLIC prior result',conversationHistory:[{role:'user',content:'PUBLIC constraint'}]}),signal:AbortSignal.timeout(10000)});return {status:r.status,data:await r.json()};};
  for(const marker of ['', 'PUBLIC_SEARCH_FAIL', 'PUBLIC_BAD_SOURCE']){
   const before=inputs().length;
   const response=await post('local',marker+' PUBLIC research fixture');assert.equal(response.status,500);assert.match(response.data.error,/No usable search evidence/);assert.equal(inputs().length,before);
  }
  const count=inputs().length,cloud=await post('cloud','PUBLIC research fixture');assert.equal(cloud.status,500);assert.match(cloud.data.error,/No usable search evidence/);assert.equal(inputs().length,count);
 }finally{if(child.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');await new Promise(r=>child.once('exit',r));}fs.rmSync(dir,{recursive:true,force:true});}
});
